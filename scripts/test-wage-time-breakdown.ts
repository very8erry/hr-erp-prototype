import assert from 'node:assert/strict'
import {attendanceBasis,monthDates} from '../src/modules/attendance/attendanceBasis'
import type {AttendanceDailyRecord,AttendanceSetting,WorkSchedule} from '../src/domain/types'
const schedule:WorkSchedule={id:'W',name:'통상',timezone:'Asia/Seoul',workDays:['MON','TUE','WED','THU','FRI'],startTime:'09:00',endTime:'18:00',breakMinutes:60}
const setting:AttendanceSetting={id:'S',employmentId:'E',workScheduleId:'W',timezone:'Asia/Seoul',attendancePin:'',badgeId:'',rfidId:'',ordinaryMonthlyHours:209}
const employee={employmentId:'E',organizationId:'O',hireDate:'2025-01-01',terminationDate:null}
const rows:AttendanceDailyRecord[]=monthDates('2026-02').map(date=>{const off=[0,6].includes(new Date(date+'T00:00:00Z').getUTCDay()),leave=date==='2026-02-02';return {id:date,employmentId:'E',workDate:date,startTime:'09:00',endTime:'18:00',endNextDay:false,breakStart:'12:00',breakMinutes:60,holiday:off,absence:false,activity:leave?'ANNUAL_LEAVE':off?'OFF':'WORK',workedHours:off||leave?0:8,overtimeHours:0,nightHours:0,holidayHours:0,holidayOvertimeHours:0,leaveHours:leave?8:0,paidCreditHours:leave?8:0,payTreatment:'PAID',updatedAt:'',updatedBy:'TEST',editReason:''}})
const basis=attendanceBasis('2026-02',employee,setting,schedule,rows,[])
assert.equal(basis.plannedBreakHours,20)
assert.equal(basis.recordedBreakHours,19,'leave/off defaults must not be counted as actual breaks')
assert.equal(basis.breakSourceState,'COMPLETE')
assert.equal(basis.actualHours,152)
assert.equal(basis.paidLeaveHours,8)
assert.equal(basis.ordinaryMonthlyHours,209)
console.log('PASS actual monthly breaks exclude days off and leave, without changing the 209 denominator')

import {contractTimeBreakdown,recordedBreakHours,timeBreakdownFields} from '../src/modules/attendance/timeBreakdown'
const normal=contractTimeBreakdown(basis.contracts[0]);assert.equal(normal.daily,8);assert.equal(normal.weekly,40);assert.equal(normal.weeklyRest,8);assert.equal(normal.rounded,209);assert(Math.abs(normal.monthlyWork-173.8095238095)<1e-8);assert(Math.abs(normal.monthlyRest-34.7619047619)<1e-8);assert(Math.abs(normal.monthlyBreak-21.7261904762)<1e-8);assert(Math.abs(normal.unrounded+normal.rounding-209)<1e-10)
const reduced=contractTimeBreakdown({...basis.contracts[0],endTime:'16:00',weeklyPaidRestHours:6,ordinaryMonthlyHours:157,kind:'CHILDCARE_REDUCTION'});assert.equal(reduced.weekly,30);assert.equal(reduced.rounded,156);assert.equal(reduced.applied,157);assert.equal(reduced.difference,1)
assert.equal(recordedBreakHours({...rows[0],activity:'WORK',workedHours:5,nonWorkKind:'ANNUAL_LEAVE',nonWorkStartTime:'09:00',nonWorkEndTime:'13:00'}),0,'lunch inside a leave interval is not actual break')
assert.equal(recordedBreakHours({...rows[0],activity:'WORK',startTime:'22:00',endTime:'06:00',endNextDay:true,breakStart:'02:00',workedHours:7}),1)
assert.equal(recordedBreakHours({...rows[2],workedHours:2}),null,'mismatched manual/clock hours cannot produce purportedly verified breaks')
assert.equal(attendanceBasis('2026-02',employee,setting,schedule,[],[]).breakSourceState,'MISSING')
assert.equal(attendanceBasis('2026-02',employee,setting,schedule,rows.slice(3),[]).breakSourceState,'PARTIAL')
assert.equal(attendanceBasis('2026-02',employee,setting,schedule,rows.map(r=>r.workDate==='2026-02-03'?{...r,workedHours:2}:r),[]).breakSourceState,'INCONSISTENT')
assert.equal(timeBreakdownFields(undefined).find(([k])=>k==='월 기록된 휴게시간')?.[1],'원천 확인 필요')
console.log('PASS 209 derivation, break exclusion, 157-contract preservation, partial/unknown/conflicting and overnight time records')

import 'fake-indexeddb/auto'
import {IndexedDbHrRepository} from '../src/infrastructure/db/indexedDb'
import {PayrollService} from '../src/modules/payroll/payrollService'
import {calculatePayrollEntry} from '../src/modules/payroll/payrollRules'
import {wageStatementAudit} from '../src/modules/payroll/wageStatementAudit'
import {wageStatementHtml} from '../src/modules/payroll/wageStatementHtml'
import {payrollDetail} from '../src/modules/payroll/payrollColumns'
const repo=new IndexedDbHrRepository();await repo.initialize();const svc=new PayrollService(repo),run=await svc.createRun({period:'2026-02',payDate:'2026-02-25',note:'statement audit'}),items=await svc.itemMasters(),entry={...(await svc.entries(run.id))[0],attendanceBasisSnapshot:attendanceBasis('2026-02',employee,setting,schedule,rows.map(r=>r.workDate==='2026-02-03'?{...r,endTime:'20:00',workedHours:10,overtimeHours:2}:r),[]),calculationInputs:{ordinaryMonthlyHours:209,overtimeHours:2,nightHours:0,holidayHours:0,holidayOvertimeHours:0}}
const result=calculatePayrollEntry(entry,run.period,items),row={run:{...run,itemSnapshot:items},entry,result},saved=JSON.stringify(row)
assert.equal(result.errors.length,0);assert(wageStatementAudit(row).every(c=>c.ok),JSON.stringify(wageStatementAudit(row).filter(c=>!c.ok)))
for(const [key,change,label] of [['employeeNumberSnapshot','','직원 식별'],['employeeNameSnapshot','','직원 식별'],['calculationInputs',null,'연장·야간·휴일 시간']] as const){assert(wageStatementAudit({...row,entry:{...entry,[key]:change}}).some(c=>c.label===label&&!c.ok))}
assert(wageStatementAudit({...row,run:{...row.run,payDate:'2026-02-30'}}).some(c=>!c.ok&&c.label==='임금 지급일'))
assert(wageStatementAudit({...row,run:{...row.run,attendanceStale:true}}).some(c=>!c.ok&&c.label==='계산 결과 연결'))
assert(wageStatementAudit({...row,result:{...result,incomeTax:result.incomeTax+100}}).some(c=>!c.ok&&c.label==='공제항목별 금액'))
assert(wageStatementAudit({...row,result:{...result,grossPay:result.grossPay+100}}).some(c=>!c.ok&&c.label==='지급항목별 금액'))
assert(wageStatementAudit({...row,result:{...result,calculationEvidence:undefined}}).some(c=>!c.ok&&c.label==='항목별 계산 방법'))
const html=wageStatementHtml({...row,entry:{...entry,employeeNameSnapshot:'<img src=x onerror=alert(1)>'}},'<script>bad()</script>');assert(!html.includes('<script>'));assert(!html.includes('<img'));assert(html.includes('&lt;img'));assert(!html.includes('월 기록된 휴게시간'));assert(html.includes('연장근로수당 (2시간)'));assert(html.includes('급여 미확정'))
const issued=wageStatementHtml({...row,run:{...row.run,status:'PAID'}},'가상회사')
for(const field of ['급여명세서','성명 / 사번','2026-02-25','지급 내역','공제 내역','총지급액','총공제액','실지급액','통상시급','× 2시간 × 1.5',result.netPay.toLocaleString('ko-KR')])assert(issued.includes(field),field)
for(const field of ['급여 미확정','미리보기','원천','기재항목 대조','월 기록된 휴게시간','round('])assert(!issued.includes(field),field)
assert(!wageStatementHtml({...row,result:{...result,calculationEvidence:undefined}},'가상회사').includes('필수 항목 확인 필요'))
const detail=payrollDetail(row);assert.equal(detail['월 기록된 휴게시간'],19);assert.equal(detail['근태 기준 · 월 통상임금 산정 기준시간'],209)
assert.equal(JSON.stringify(row),saved,'statement audit/export cannot mutate immutable payroll data')
const backup=await repo.exportDatabase();await repo.importDatabase(backup);assert.deepEqual((await repo.exportDatabase()).data.payrollResults,backup.data.payrollResults)
console.log('PASS wage statement mandatory groups, totals, formula replay, premium hours, missing history, escaping and snapshot preservation')

assert(wageStatementAudit({...row,entry:{...entry,calculationInputs:{...entry.calculationInputs,overtimeHours:10}}}).some(c=>!c.ok&&c.label==='근태 원천·계산 시간 대조'))
console.log('PASS statement cannot mark stale 2-hour vs 10-hour snapshots as fully reviewed')

const mixedEntry={...entry,calculationInputs:{...entry.calculationInputs,nightHours:1,holidayHours:10,holidayOvertimeHours:2},
 attendanceBasisSnapshot:{...entry.attendanceBasisSnapshot,premiumTimes:entry.attendanceBasisSnapshot.premiumTimes!.map((d,i)=>i?d:{...d,nightHours:1,holidayHours:10,holidayOvertimeHours:2})}}
const mixedResult=calculatePayrollEntry(mixedEntry,run.period,items)
const mixed={...row,run:{...row.run,status:'PAID' as const},entry:mixedEntry,result:mixedResult}
assert.deepEqual(wageStatementAudit(mixed).filter(c=>!c.ok),[])
const mixedHtml=wageStatementHtml(mixed,'가상회사')
for(const s of ['× 1시간 × 0.5','10시간 × 1.5','8시간 초과 2시간 × 0.5'])assert(mixedHtml.includes(s),s)
assert(!mixedHtml.includes('미리보기'))
const conflict={...mixed,entry:{...mixed.entry,calculationInputs:{...mixedEntry.calculationInputs,holidayOvertimeHours:1}}}
assert(wageStatementHtml(conflict,'가상회사').includes('미리보기'))
console.log('PASS stored overtime, overlapping night pay, holiday and over-eight-hour calculation methods')
