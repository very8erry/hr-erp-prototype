import type {AttendanceDailyRecord,AttendanceMonthlySummary,AttendanceSetting,EmployeeView,WorkSchedule} from '../../domain/types'
import type {CalendarEvent} from '../operations/operations'
import {attendanceBasis} from './attendanceBasis'
import {contractHours} from './workContract'
// Projection only: never persists reconstructed facts or overwrites a payroll snapshot.
export function attendanceView(row:AttendanceMonthlySummary,e:EmployeeView,setting:AttendanceSetting|undefined,schedule:WorkSchedule|undefined,daily:AttendanceDailyRecord[],events:CalendarEvent[]):AttendanceMonthlySummary{
 if(row.basis)return {...row,basis:{...row.basis,weeklyHours:row.basis.weeklyHours??(row.basis.contracts?.length?contractHours(row.basis.contracts.at(-1)!).weeklyHours:undefined)}}
 const basis=attendanceBasis(row.period,e,setting,schedule,daily,events)
 if(daily.some(d=>d.employmentId===row.employmentId&&d.workDate.startsWith(row.period))&&Math.abs(basis.actualHours-row.workedHours)>1/60){basis.warnings.push(`일별 실근로 합계 ${basis.actualHours} / 저장 월 합계 ${row.workedHours}: 대조 필요`);basis.breakSourceState='INCONSISTENT'}
 basis.actualHours=row.workedHours
 if(basis.plannedHours!==row.scheduledHours)basis.warnings.push(`조회 산출 예정시간 ${basis.plannedHours} / 기존 저장 소정시간 ${row.scheduledHours}: 재검토 필요`)
 if(!daily.some(d=>d.employmentId===row.employmentId&&d.workDate.startsWith(row.period))){basis.warnings.push('일별 원천 없음: 월 실근로는 기존 월 합계, 유급휴가 상세 확인 필요');return {...row,basis:{...basis,paidLeaveHoursKnown:false}}}
 return {...row,basis}
}
