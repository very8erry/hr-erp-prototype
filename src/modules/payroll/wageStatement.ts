import {wageStatementAudit} from './wageStatementAudit'
import type {PayrollRow} from './payrollColumns'
const names:Record<string,string>={P123:'가산 없는 추가근로수당',P101:'기본급',P104:'식대',P105:'자가운전보조비',P108:'직책수당',P109:'자격수당',P110:'직무수당',P111:'해외근무수당',P120:'연장수당',P121:'야간수당',P122:'휴일수당',P130:'정기상여',P131:'성과상여',P132:'소급지급',P133:'기타지급',P134:'연차수당',P135:'보육수당',P136:'출산지원금',P137:'실비정산',P138:'과세수당',P139:'비과세수당',P140:'무급차감',P141:'연구활동비',T101:'소득세',T102:'지방소득세',T103:'국민연금',T104:'건강보험',T105:'장기요양',T106:'고용보험',T107:'기타공제'}
const deductionNames:Record<string,string>={nationalPension:'국민연금',healthInsurance:'건강보험',longTermCareInsurance:'장기요양',employmentInsurance:'고용보험',localIncomeTax:'지방소득세',incomeTax:'소득세'}
export function wageStatementFields({entry,result,run}:PayrollRow):[string,string|number][]{
 if(!result)return [['명세서 확인','급여 계산 전']]
 const fields:[string,string|number][]=wageStatementAudit({entry,result,run}).map(c=>['명세서 필수 확인 · '+c.label,(c.ok?'확인':'검토 필요')+' · '+c.detail]),name=(code:string)=>run.itemSnapshot?.find(i=>i.code===code)?.name??names[code]??code
 fields.push(['산출 기본급',result.basePay])
 if(result.appliedItemAmounts){
  const amounts=Object.entries(result.appliedItemAmounts).filter(([code])=>code.startsWith('P'))
  for(const [code,amount] of amounts)if(amount!==0)fields.push([`지급내역 · ${name(code)}${code==='P140'?' (총지급 차감)':''}`,code==='P140'?-amount:amount])
  const sum=amounts.reduce((s,[c,a])=>s+(c==='P140'?-a:a),0)
  fields.push(['지급항목 합계 대조',sum===result.grossPay?'일치':`확인 필요: 항목 합계 ${sum.toLocaleString()} / 총지급 ${result.grossPay.toLocaleString()}`])
 }else fields.push(['지급항목 원천 확인','이전 계산에는 항목별 산출 스냅샷이 없습니다. 기존 결과를 유지하고 당시 원장을 확인하세요.'])
 fields.push(['공제내역 · 소득세',result.incomeTax],['공제내역 · 지방소득세',result.localIncomeTax],['공제내역 · 국민연금',result.nationalPension],['공제내역 · 건강보험',result.healthInsurance],['공제내역 · 장기요양',result.longTermCareInsurance],['공제내역 · 고용보험',result.employmentInsurance],['공제내역 · 기타공제',result.otherDeductions])
 for(const [key,amount] of Object.entries(entry.insuranceOverrides??{}))if(amount!==undefined)fields.push([`공제 수기 적용 · ${deductionNames[key]??key}`,amount])
 for(const [key,amount] of Object.entries(result.appliedSettlements??{}))if(amount)fields.push([`공제 정산 포함액 · ${deductionNames[key]??key}`,amount])
 if(result.calculationEvidence){for(const [i,e] of result.calculationEvidence.entries())if(e.amount!==0)fields.push([`계산 근거 ${i+1} · ${name(e.code)}`,`${e.formula} = ${e.amount.toLocaleString()}원 · ${Object.entries(e.variables).map(([k,v])=>`${k} ${v}`).join(', ')} · ${e.source}${e.code.startsWith('T')?' (수기·정산 가감 전)':''}`])}
 else fields.push(['계산 근거 원천 확인','이전 계산의 산출식·대입값 스냅샷 없음. 현재 설정으로 소급 추정하지 않습니다.'])
 if(!entry.attendanceBasisSnapshot)fields.push(['근로시간 원천 확인','계산 당시 근태 기준 스냅샷 없음. 당시 근태 원장 확인 필요'])
 fields.push(['명세서 산술 검토',result.grossPay-result.totalDeductions===result.netPay?'총지급 − 총공제 = 실지급 일치':'확인 필요'],['계산 기준일시',result.calculatedAt],['계산 규칙 버전',result.ruleVersion])
 return fields
}
