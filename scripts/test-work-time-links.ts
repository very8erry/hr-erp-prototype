import assert from 'node:assert/strict'
import {attendanceBasis,monthDates} from '../src/modules/attendance/attendanceBasis'
import {timeRuleDefinitions,calculateTimeRule} from '../src/modules/payroll/workTimeRules'
import {basisLabels} from '../src/modules/attendance/attendanceFiles'
import {dayPolicy} from '../src/modules/operations/operations'
import type {AttendanceDailyRecord,AttendanceSetting,WorkSchedule} from '../src/domain/types'
const schedule:WorkSchedule={id:'W',name:'통상',timezone:'Asia/Seoul',workDays:['MON','TUE','WED','THU','FRI'],startTime:'09:00',endTime:'18:00',breakMinutes:60},setting:AttendanceSetting={id:'A',employmentId:'E',workScheduleId:'W',timezone:'Asia/Seoul',attendancePin:'',badgeId:'',rfidId:'',ordinaryMonthlyHours:209},person={employmentId:'E',organizationId:'O',hireDate:'2025-01-01',terminationDate:null}
const records=(period:string,leaveDate?:string):AttendanceDailyRecord[]=>monthDates(period).map(workDate=>{const off=dayPolicy(workDate,[]).off,leave=workDate===leaveDate;return {id:workDate,employmentId:'E',workDate,startTime:'09:00',endTime:'18:00',endNextDay:false,breakStart:'12:00',breakMinutes:60,holiday:off,absence:false,activity:leave?'ANNUAL_LEAVE':off?'OFF':'WORK',workedHours:off||leave?0:8,overtimeHours:0,nightHours:0,holidayHours:0,holidayOvertimeHours:0,leaveHours:leave?8:0,paidCreditHours:leave?8:0,payTreatment:'PAID',updatedAt:'',updatedBy:'DEMO',editReason:''}})
for(const [period,days,leave] of [['2026-04',22,false],['2026-02',20,false],['2026-11',21,true]] as const){const b=attendanceBasis(period,person,setting,schedule,records(period,leave?'2026-11-02':undefined),[]);assert.equal(b.weeklyHours,40);assert.equal(b.ordinaryMonthlyHours,209);assert.equal(b.plannedDays,days);assert.equal(b.plannedHours,days*8);assert.equal(b.actualHours,days*8-(leave?8:0));assert.equal(b.paidLeaveHours,leave?8:0);assert.equal(b.timeRuleVersion,'WT-2026-11-30')}
assert.equal(calculateTimeRule('actualHours',{실근로시간합계:7.5}),7.5)
assert.equal(timeRuleDefinitions.length,6)
assert.deepEqual(Object.values(basisLabels).slice(0,6),['주 소정근로시간','월 통상임금 산정 기준시간','월 근무예정일수','월 근무예정시간','월 실근로시간','월 유급휴가시간'])
console.log('PASS six attendance metrics use shared settings formulas; calendar months, paid leave and fractional hours remain distinct from 209')
const closed=['2026-11-03','2026-11-04'].map(date=>({id:date,scope:'COMPANY' as const,title:'회사 휴무',eventType:'COMPANY_OFF' as const,startDate:date,endDate:date,appliesTo:'ALL' as const,affectsAttendance:true,affectsPayroll:false,note:'',source:'TEST',createdAt:'',updatedAt:''}))
const a=attendanceBasis('2026-02',person,setting,schedule,records('2026-02','2026-02-02'),[]),b=attendanceBasis('2026-04',person,setting,schedule,records('2026-04'),[]),c=attendanceBasis('2026-11',person,setting,schedule,records('2026-11').map(r=>closed.some(e=>e.startDate===r.workDate)?{...r,workedHours:0,activity:'OFF' as const}:r),closed)
assert.deepEqual([a,b,c].map(v=>[v.weeklyHours,v.ordinaryMonthlyHours,v.plannedDays,v.plannedHours,v.actualHours,v.paidLeaveHours]),[[40,209,20,160,152,8],[40,209,22,176,176,0],[40,209,19,152,152,0]])
for(const treatment of ['PAID','UNPAID','BENEFIT'] as const){const r=records('2026-11').map(r=>r.workDate==='2026-11-02'?{...r,activity:'SICK' as const,workedHours:0,paidCreditHours:8,payTreatment:treatment}:r),v=attendanceBasis('2026-11',person,setting,schedule,r,[]);assert.equal(v.paidLeaveHours,treatment==='PAID'?8:0);assert.equal(v.paidOtherHours,0)}
console.log('PASS exact requested A/B/C examples and paid/unpaid/benefit sick leave separation')
