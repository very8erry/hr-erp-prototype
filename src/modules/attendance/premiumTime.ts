import type {AttendanceDailyRecord,AttendanceSetting,WorkSchedule,EmployeeView} from '../../domain/types'
import type {CalendarEvent,PolicyDocument} from '../operations/operations'
import {dayPolicy} from '../operations/operations'
import {resolveContract,contractHours,weekDays} from './workContract'
export type WorkDayKind='PRESCRIBED'|'UNPAID_OFF'|'WEEKLY_REST'|'STATUTORY'|'CONTRACTUAL'|'COMPANY_OFF'|'UNKNOWN'
const plus=(date:string,days:number)=>{const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
/** The monthly result needs its complete boundary weeks, not every year of attendance. */
export function premiumRecordWindow(records:AttendanceDailyRecord[],period:string){
 const from=period+'-01',to=new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5)),0)).toISOString().slice(0,10)
 const lower=plus(from,-6),upper=plus(to,6)
 return records.filter(r=>r.workDate>=lower&&r.workDate<=upper)
}
export function weekOf(date:string,start='MON'){const offset=(new Date(date+'T00:00:00Z').getUTCDay()-weekDays.indexOf(start as typeof weekDays[number])+7)%7;return Array.from({length:7},(_,i)=>plus(date,i-offset))}
/** Derive premiums from actual work, not paid absence or calendar weekend flags. */
export function derivePremiumTime(records:AttendanceDailyRecord[],employee:Pick<EmployeeView,'employmentId'|'organizationId'|'hireDate'|'terminationDate'>,setting:AttendanceSetting|undefined,schedule:WorkSchedule|undefined,events:CalendarEvent[],documents:PolicyDocument[]=[]):AttendanceDailyRecord[]{
 const rows=records.filter(r=>r.employmentId===employee.employmentId),byDate=new Map(rows.map(r=>[r.workDate,r]))
 const ctx=(date:string)=>{const c=resolveContract(setting,schedule,date),day=weekDays[new Date(date+'T00:00:00Z').getUTCDay()],p=dayPolicy(date,events,employee)
  const review:string[]=[]
  const doc=c?.holidayPolicyId?documents.find(d=>d.id===c.holidayPolicyId&&d.status==='적용'&&!d.reviewRequired&&d.effectiveDate<=date&&(!d.effectiveTo||d.effectiveTo>=date)):undefined
  const contractual=!!c?.contractHolidayWeekDays?.includes(day)&&(!c.holidayPolicyId||!!doc)
  if(c?.holidayPolicyId&&c.contractHolidayWeekDays?.includes(day)&&!doc)review.push('약정휴일 규정의 승인·시행기간 확인 필요')
  const kind:WorkDayKind=!c?'UNKNOWN':p.statutory?'STATUTORY':contractual?'CONTRACTUAL':day===c.weeklyRestDay&&(contractHours(c).weeklyHours>=15||c.weeklyPaidRestHours>0)?'WEEKLY_REST':p.companyOff?'COMPANY_OFF':c.workDays.includes(day)?'PRESCRIBED':'UNPAID_OFF'
  return {c,kind,review,scheduled:c?.workDays.includes(day)?contractHours(c).dailyHours:0}
 }
 return rows.map(r=>{
  const {c,kind,review,scheduled}=ctx(r.workDate),hours=r.workedHours,holiday=['STATUTORY','CONTRACTUAL','WEEKLY_REST'].includes(kind)
  if(!c)return {...r,dayKind:kind,premiumReview:['유효한 근로계약·근무일정 확인 필요']}
  if(kind==='COMPANY_OFF'&&hours>0)review.push('회사 지정 휴무일의 약정휴일 여부 확인 필요')
  if(r.holiday&&!holiday&&!r.dayKind&&hours>0)review.push('기존 휴일 표시와 계약·휴일 지정이 다릅니다. 원천 근태를 검토하세요.')
  const week=weekOf(r.workDate,c.weekStartDay??'MON'),inEmployment=(d:string)=>d>=employee.hireDate&&(!employee.terminationDate||d<=employee.terminationDate)
  const required=week.filter(d=>inEmployment(d)&&ctx(d).kind==='PRESCRIBED')
  if(hours>0&&required.some(d=>!byDate.has(d)))review.push('주간 실근로 자료 미완료: '+required.filter(d=>!byDate.has(d)).join(', '))
  const actual=(d:string)=>byDate.get(d)?.workedHours??0
  // Daily excess is excluded from the weekly 40-hour bucket, preventing duplicate premiums.
  const previousBase=week.filter(d=>d<r.workDate).reduce((n,d)=>n+Math.min(8,actual(d)),0)
  const weeklyExtra=Math.max(0,previousBase+Math.min(8,hours)-40)-Math.max(0,previousBase-40)
  const statutoryExtra=Math.max(0,hours-8)+weeklyExtra
  const partTime=c.kind==='PART_TIME',childcare=c.kind==='CHILDCARE_REDUCTION'
  const contractualExtra=Math.max(0,hours-scheduled)
  const weekExtra=week.reduce((n,d)=>n+Math.max(0,actual(d)-ctx(d).scheduled),0)
  if(childcare&&contractualExtra>0&&c.partTimeCompared!==true)review.push('육아기 단축: 동종 통상근로자와 소정시간 비교 확인 필요')
  let overtime=holiday?0:partTime||childcare?Math.max(statutoryExtra,contractualExtra):statutoryExtra
  if((partTime||childcare)&&contractualExtra>0){
   if(c.extraWorkConsent!==true)review.push(childcare?'육아기 단축 초과근로의 명시적 청구 확인 필요':'단시간 초과근로 동의 확인 필요')
   if(weekExtra>12)review.push('주 초과근로 12시간 제한 초과')
   if(holiday)review.push('단시간·육아기 단축 휴일근로의 가산 중복 여부 검토 필요')
  }
  if(c.kind==='PREGNANCY_REDUCTION'&&hours>scheduled)review.push('임신기 단축 계약시간 초과: 시간외근로 금지 및 단축 보장 확인 필요')
  if(week.reduce((n,d)=>n+actual(d),0)>52)review.push('주 실근로 52시간 초과 검토 필요')
  if(new Set(week.filter(d=>byDate.has(d)).map(d=>ctx(d).c?.id)).size>1)review.push('주중 계약 변경: 초과근로 기준 대조 필요')
  const additional=!holiday&&c.kind!=='PREGNANCY_REDUCTION'?Math.max(0,hours-(kind==='PRESCRIBED'?scheduled:0)-overtime):0
  return {...r,dayKind:kind,holiday,overtimeHours:overtime,holidayHours:holiday?hours:0,holidayOvertimeHours:holiday?Math.max(0,hours-8):0,regularAdditionalHours:additional,premiumReview:[...new Set(review)]}
 })
}
export function premiumSourceSignature(records:AttendanceDailyRecord[],employee:Pick<EmployeeView,'employmentId'|'organizationId'|'hireDate'|'terminationDate'>,setting:AttendanceSetting|undefined,schedule:WorkSchedule|undefined,events:CalendarEvent[],documents:PolicyDocument[],period:string){
 const from=period+'-01',to=new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5)),0)).toISOString().slice(0,10),lower=plus(from,-6),upper=plus(to,6)
 return JSON.stringify({employee,setting,schedule,rows:records.filter(r=>r.employmentId===employee.employmentId&&r.workDate>=lower&&r.workDate<=upper).sort((a,b)=>a.workDate.localeCompare(b.workDate)).map(r=>[r.workDate,r.workedHours,r.nightHours,r.holiday,r.activity,r.payTreatment]),events:events.filter(e=>e.startDate<=upper&&e.endDate>=lower&&e.affectsAttendance),documents:documents.filter(d=>setting?.contracts?.some(c=>c.holidayPolicyId===d.id)).map(d=>[d.id,d.version,d.status,d.reviewRequired,d.effectiveDate,d.effectiveTo])})
}
