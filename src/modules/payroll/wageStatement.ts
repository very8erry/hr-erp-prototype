import {paymentNames,statementPresentation} from './statementPresentation'
import type {PayrollRow} from './payrollColumns'
const names:Record<string,string>={...paymentNames,T101:'소득세',T102:'지방소득세',T103:'국민연금',T104:'건강보험',T105:'장기요양',T106:'고용보험',T107:'기타공제'}
const deductionNames:Record<string,string>={nationalPension:'국민연금',healthInsurance:'건강보험',longTermCareInsurance:'장기요양',employmentInsurance:'고용보험',localIncomeTax:'지방소득세',incomeTax:'소득세'}
export function wageStatementFields({entry,result,run}:PayrollRow):[string,string|number][]{
 if(!result)return [['명세서 확인','급여 계산 전']]
 const fields:[string,string|number][]=[],name=(code:string)=>run.itemSnapshot?.find(i=>i.code===code)?.name??names[code]??code
 fields.push(['산출 기본급',result.basePay])
 if(result.appliedItemAmounts){
  const amounts=Object.entries(result.appliedItemAmounts).filter(([code])=>code.startsWith('P'))
  for(const [code,amount] of amounts)if(amount!==0)fields.push([`지급내역 · ${name(code)}${code==='P140'?' (총지급 차감)':''}`,code==='P140'?-amount:amount])
  const sum=amounts.reduce((s,[c,a])=>s+(c==='P140'?-a:a),0)
  fields.push(['지급항목 합계 대조',sum===result.grossPay?'일치':`확인 필요: 항목 합계 ${sum.toLocaleString()} / 총지급 ${result.grossPay.toLocaleString()}`])
 }else for(const p of statementPresentation({entry,result,run}).payments)fields.push(['지급내역 · '+p.name,p.amount])
 fields.push(['공제내역 · 소득세',result.incomeTax],['공제내역 · 지방소득세',result.localIncomeTax],['공제내역 · 국민연금',result.nationalPension],['공제내역 · 건강보험',result.healthInsurance],['공제내역 · 장기요양',result.longTermCareInsurance],['공제내역 · 고용보험',result.employmentInsurance],['공제내역 · 기타공제',result.otherDeductions])
 for(const [key,amount] of Object.entries(entry.insuranceOverrides??{}))if(amount!==undefined)fields.push([`공제 수기 적용 · ${deductionNames[key]??key}`,amount])
 for(const [key,amount] of Object.entries(result.appliedSettlements??{}))if(amount)fields.push([`공제 정산 포함액 · ${deductionNames[key]??key}`,amount])
 if(result.calculationEvidence){for(const [i,e] of result.calculationEvidence.entries())if(e.amount!==0)fields.push([`계산 근거 ${i+1} · ${name(e.code)}`,`${e.formula} = ${e.amount.toLocaleString()}원 · ${Object.entries(e.variables).map(([k,v])=>`${k} ${v}`).join(', ')} · ${e.source}${e.code.startsWith('T')?' (수기·정산 가감 전)':''}`])}
 fields.push(['계산 기준일시',result.calculatedAt],['계산 규칙 버전',result.ruleVersion])
 return fields
}
