import type {IndexedDbHrRepository} from '../../src/infrastructure/db/indexedDb'
import {insuranceKinds,type InsuranceQualifications} from '../../src/modules/payroll/insuranceQualification'
import {dayPolicy} from '../../src/modules/operations/operations'
import type {AttendanceDailyRecord} from '../../src/domain/types'
// Explicit test input through the same repository APIs as the UI; never patches validation results.
export async function qualifyFixture(repo:IndexedDbHrRepository,id:string){const e=(await repo.getEmployee(id))!;const qualifications:InsuranceQualifications=Object.fromEntries(insuranceKinds.map(k=>[k,{status:'ELIGIBLE',from:e.hireDate,to:e.terminationDate,reason:'회귀시험 가상 근로자 가입요건 확인',payment:'NORMAL',acquiredOn:e.hireDate,acquisitionMonthPayment:e.hireDate.endsWith('-01')?'CHARGE':'NEXT_MONTH'}]));await repo.editMaster({employmentId:id,section:'insurance',values:{qualifications},reason:'정상 급여 시험의 보험자격 선행조건'})}
export async function attendanceFixture(repo:IndexedDbHrRepository,id:string,period:string,extraDate:string){
 const e=(await repo.getEmployee(id))!,events=(await repo.operations()).calendarEvents,rows:AttendanceDailyRecord[]=[],first=new Date(period+'-01T00:00:00Z'),last=new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5)),0));first.setUTCDate(first.getUTCDate()-(first.getUTCDay()+6)%7);last.setUTCDate(last.getUTCDate()+(7-last.getUTCDay())%7)
 for(const d=new Date(first);d<=last;d.setUTCDate(d.getUTCDate()+1)){const date=d.toISOString().slice(0,10);if(date<e.hireDate||e.terminationDate&&date>e.terminationDate)continue;const extra=date===extraDate,off=dayPolicy(date,events,e).off;rows.push({id:'ATTD-'+id+'-'+date,employmentId:id,workDate:date,startTime:extra?'13:00':'09:00',endTime:extra?'00:00':'18:00',endNextDay:extra,breakStart:extra?'19:00':'12:00',breakMinutes:60,holiday:false,absence:false,activity:extra||!off?'WORK':'OFF',workedHours:0,overtimeHours:0,nightHours:0,holidayHours:0,holidayOvertimeHours:0,updatedAt:'',updatedBy:'TEST',editReason:'명시적 정상 근태 시험',payTreatment:'PAID'})}
 await repo.saveAttendanceBatch([],rows,'일·주간 실제 근로자료를 통한 검증')
}
