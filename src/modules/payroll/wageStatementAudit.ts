import type {PayrollRow} from './payrollColumns'
import {evaluateFormula} from './itemCalculation'
export const wageStatementLaw='https://www.moel.go.kr/wageCal.do'
export interface StatementCheck {label:string;ok:boolean;detail:string}
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)
const same=(a:number,b:number)=>finite(a)&&finite(b)&&Math.abs(a-b)<.01
export function wageStatementAudit({run,entry,result}:PayrollRow):StatementCheck[]{
 const checks:StatementCheck[]=[],check=(label:string,ok:boolean,detail:string)=>checks.push({label,ok,detail})
 check('직원 식별',!!entry.employeeNumberSnapshot?.trim()&&!!entry.employeeNameSnapshot?.trim(),'성명·사번')
 check('임금 지급일',/^\d{4}-\d{2}-\d{2}$/.test(run.payDate)&&Number.isFinite(Date.parse(run.payDate))&&new Date(run.payDate).toISOString().slice(0,10)===run.payDate,run.payDate||'지급일 없음')
 if(!result){check('급여 계산 결과',false,'급여 계산 전');return checks}
 const linked=result.runId===run.id&&entry.runId===run.id&&result.employmentId===entry.employmentId
 check('계산 결과 연결',linked&&!run.attendanceStale&&!result.errors.length,'동일 급여월·고용관계, 근태 변경 여부 및 계산 오류')
 check('총지급·총공제·실지급',same(result.grossPay-result.totalDeductions,result.netPay),'총지급 − 총공제 = 실지급')
 const amounts=Object.entries(result.appliedItemAmounts??{}).filter(([code])=>code.startsWith('P'))
 check('지급항목별 금액',amounts.length>0&&amounts.every(([,v])=>finite(v))&&same(amounts.reduce((s,[c,a])=>s+(c==='P140'?-a:a),0),result.grossPay),'기본급·수당·상여·소급·차감의 합계와 총지급 대조')
 const deductions=[result.incomeTax,result.localIncomeTax,result.nationalPension,result.healthInsurance,result.longTermCareInsurance,result.employmentInsurance,result.otherDeductions]
 check('공제항목별 금액',deductions.every(finite)&&same(deductions.reduce((a,b)=>a+b,0),result.totalDeductions),'세금·사회보험·기타공제의 합계와 총공제 대조')
 const paid=amounts.filter(([,v])=>v!==0),evidence=result.calculationEvidence??[]
 const formulasOk=amounts.length>0&&paid.every(([code,amount])=>{const matches=evidence.filter(e=>e.code===code);return matches.length>0&&matches.every(e=>{try{return same(evaluateFormula(e.formula,e.variables),e.amount)}catch{return false}})&&same(matches.reduce((s,e)=>s+e.amount,0),amount)})
 check('항목별 계산 방법',formulasOk,'계산 당시 산출식·대입값·금액 대조 (현재 설정으로 소급 추정하지 않음)')
 const inputs=entry.calculationInputs,basis=entry.attendanceBasisSnapshot
 const timeKeys=['overtimeHours','nightHours','holidayHours','holidayOvertimeHours'] as const
 const timeMatch=!inputs||!!basis?.premiumTimes&&timeKeys.every(key=>same(inputs[key],basis.premiumTimes!.reduce((sum,d)=>sum+d[key],0)))
 check('근태 원천·계산 시간 대조',timeMatch&&(!inputs||!!basis&&!basis.missingDates.length&&basis.actualHoursKnown!==false&&basis.paidLeaveHoursKnown!==false),'일별 원천 누락 및 계산 입력과 당시 근태 스냅샷의 수당시간 대조')
 const hours=[['P120',inputs?.overtimeHours],['P121',inputs?.nightHours],['P122',inputs?.holidayHours]] as const
 check('연장·야간·휴일 시간',hours.every(([c,h])=>!result.appliedItemAmounts?.[c]||(finite(h)&&h>0))&&(!result.appliedItemAmounts?.P122||(finite(inputs?.holidayOvertimeHours)&&inputs.holidayOvertimeHours>=0)),'해당 수당이 있으면 각각의 시간 및 휴일 8시간 초과시간 표시')
 return checks
}
