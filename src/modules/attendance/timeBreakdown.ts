import type {AttendanceBasis} from './attendanceBasis'
import type {AttendanceDailyRecord} from '../../domain/types'
import {contractHours,type WorkContract} from './workContract'
import {calculateAttendanceDay} from './timeRules'
import {evaluateFormula} from '../payroll/itemCalculation'

// These are the same expressions shown in payroll settings, not a second payroll denominator.
export const timeBreakdownRules={
 daily:'시업종업구간 - 일휴게시간',weekly:'일소정시간 * 주근무일수',
 work:'주소정시간 * 365 / 7 / 12',rest:'주유급주휴시간 * 365 / 7 / 12',
 break:'일휴게시간 * 주근무일수 * 365 / 7 / 12',
 total:'(주소정시간 + 주유급주휴시간) * 365 / 7 / 12',
 rounded:'round((주소정시간 + 주유급주휴시간) * 365 / 7 / 12)',
} as const
export const displayHours=(n:number)=>Number(n.toFixed(4))
export function contractTimeBreakdown(c:WorkContract){
 const h=contractHours(c),v={시업종업구간:h.spanHours,일휴게시간:c.breakMinutes/60,일소정시간:h.dailyHours,주근무일수:c.workDays.length,주소정시간:h.weeklyHours,주유급주휴시간:c.weeklyPaidRestHours}
 const calc=(key:keyof typeof timeBreakdownRules)=>evaluateFormula(timeBreakdownRules[key],v,false)
 return {span:h.spanHours,dailyBreak:c.breakMinutes/60,daily:calc('daily'),weeklyDays:c.workDays.length,weekly:calc('weekly'),weeklyRest:c.weeklyPaidRestHours,monthlyWork:calc('work'),monthlyRest:calc('rest'),monthlyBreak:calc('break'),unrounded:calc('total'),rounded:calc('rounded'),applied:c.ordinaryMonthlyHours,rounding:calc('rounded')-calc('total'),difference:c.ordinaryMonthlyHours-calc('rounded')}
}
/** Only observed work intervals count. A leave/off record's template lunch is not actual rest. */
export function recordedBreakHours(r:AttendanceDailyRecord):number|null{
 if(r.workedHours===0)return 0
 try{
  if(Math.abs(calculateAttendanceDay(r).workedHours-r.workedHours)>1/60)return null
  const minute=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3)),start=minute(r.startTime)
  const pause=minute(r.breakStart)+(r.endNextDay&&minute(r.breakStart)<start?1440:0)
  let from=-1,to=-1
  if(r.nonWorkKind){from=minute(r.nonWorkStartTime!);if(r.endNextDay&&from<start)from+=1440;to=minute(r.nonWorkEndTime!)+(r.nonWorkNextDay?1440:0)}
  return (r.breakMinutes-Math.max(0,Math.min(pause+r.breakMinutes,to)-Math.max(pause,from)))/60
 }catch{return null}
}
export const timeBreakdownLabels=['계약 시업·종업','일 시업~종업 구간','일 계약 휴게시간','일 소정근로시간','주 근무일수','주 유급 주휴시간','월평균 소정근로시간','월평균 유급 주휴시간','월평균 휴게시간 (환산 제외)','월 환산시간 (반올림 전)','월 환산 반올림 차이','월 환산시간 (참고 계산)','계약 환산시간과 차이','월 통상임금 환산 산출식','월 예정 휴게시간','월 기록된 휴게시간','월 휴게 원천 상태'] as const
export function timeBreakdownFields(b?:AttendanceBasis):[string,string|number][]{
 const contracts=b?.contracts??[],all=contracts.map(contractTimeBreakdown)
 const each=(read:(v:ReturnType<typeof contractTimeBreakdown>,i:number)=>number|string):number|string=>{const values=all.map(read);return values.length===1?values[0]:values.length?values.map((v,i)=>`${contracts[i].from}: ${v}`).join(' / '):'원천 확인 필요'}
 const field=(key:keyof ReturnType<typeof contractTimeBreakdown>)=>each(v=>displayHours(v[key]))
 const values=[each((_,i)=>`${contracts[i].startTime}~${contracts[i].endTime}`),field('span'),field('dailyBreak'),field('daily'),field('weeklyDays'),field('weeklyRest'),field('monthlyWork'),field('monthlyRest'),field('monthlyBreak'),field('unrounded'),field('rounding'),field('rounded'),field('difference'),each(v=>`(${v.weekly} + ${v.weeklyRest}) × 365 ÷ 7 ÷ 12 = ${displayHours(v.unrounded)} → ${v.rounded}시간 · 적용 ${v.applied}시간`),b?.plannedBreakHours===undefined?'원천 확인 필요':displayHours(b.plannedBreakHours),b?.recordedBreakHours===undefined||!b.breakSourceState||b.breakSourceState==='MISSING'?'원천 확인 필요':displayHours(b.recordedBreakHours),({COMPLETE:'기록 대조 완료',PARTIAL:'일부 날짜 미입력 · 기록분만 집계',MISSING:'일별 원천 없음',INCONSISTENT:'시각·실근로 불일치 · 대조 가능한 기록분만 집계'} as const)[b?.breakSourceState??'MISSING']]
 return timeBreakdownLabels.map((label,i)=>[label,values[i]])
}
