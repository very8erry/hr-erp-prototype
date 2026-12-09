import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import {IndexedDbHrRepository} from '../src/infrastructure/db/indexedDb'
import {derivePremiumTime,premiumRecordWindow,premiumSourceSignature} from '../src/modules/attendance/premiumTime'
import {resolveContract,type WorkContract} from '../src/modules/attendance/workContract'
import {attendanceBasis} from '../src/modules/attendance/attendanceBasis'
import {calculatePayrollEntry} from '../src/modules/payroll/payrollRules'
import type {AttendanceDailyRecord,AttendanceSetting,WorkSchedule} from '../src/domain/types'
import type {PolicyDocument} from '../src/modules/operations/operations'
const repo=new IndexedDbHrRepository();await repo.initialize();const run=await repo.createPayrollRun({period:'2026-11',payDate:'2026-11-25',note:'G H'}),entry=(await repo.listPayrollEntries(run.id))[0],items=await repo.listPayrollItemMasters()
const schedule:WorkSchedule={id:'WS',name:'통상',timezone:'Asia/Seoul',workDays:['MON','TUE','WED','THU','FRI'],startTime:'09:00',endTime:'18:00',breakMinutes:60},setting:AttendanceSetting={id:'AS',employmentId:entry.employmentId,workScheduleId:'WS',timezone:'Asia/Seoul',attendancePin:'',badgeId:'',rfidId:'',ordinaryMonthlyHours:209},employee={employmentId:entry.employmentId,organizationId:'O',hireDate:'2025-01-01',terminationDate:null},contract=resolveContract(setting,schedule,'2026-11-01')!
const row=(date:string,hours:number):AttendanceDailyRecord=>({id:date,employmentId:entry.employmentId,workDate:date,startTime:'09:00',endTime:'18:00',endNextDay:false,breakStart:'12:00',breakMinutes:60,holiday:false,absence:false,activity:'WORK',workedHours:hours,overtimeHours:0,nightHours:0,holidayHours:0,holidayOvertimeHours:0,updatedAt:'',updatedBy:'TEST',editReason:'시험'})
const week=(hours=[8,8,8,8,8,10])=>hours.map((h,i)=>row('2026-11-'+String(i+2).padStart(2,'0'),h))
const project=(rows:AttendanceDailyRecord[],c=contract,docs:PolicyDocument[]=[])=>derivePremiumTime(rows,employee,{...setting,contracts:[c]},schedule,[],docs)
const calc=(rows:AttendanceDailyRecord[],c=contract)=>{const basis=attendanceBasis('2026-11',employee,{...setting,contracts:[c]},schedule,rows,[]);return calculatePayrollEntry({...entry,monthlyBasePay:c.ordinaryMonthlyHours*15000,taxableAllowance:0,nonTaxableAllowance:0,bonus:0,otherEarnings:0,retroPay:0,unpaidDeduction:0,overtimePay:0,itemAmounts:{},insuranceQualificationSnapshot:undefined,attendanceBasisSnapshot:basis,calculationInputs:{ordinaryMonthlyHours:c.ordinaryMonthlyHours,overtimeHours:rows.reduce((n,r)=>n+r.overtimeHours,0),nightHours:rows.reduce((n,r)=>n+r.nightHours,0),holidayHours:rows.reduce((n,r)=>n+r.holidayHours,0),holidayOvertimeHours:rows.reduce((n,r)=>n+r.holidayOvertimeHours,0)}},'2026-11',items)}
let r=project(week()),pay=calc(r);assert.equal(r[5].dayKind,'UNPAID_OFF');assert.equal(r[5].overtimeHours,10);assert.equal(pay.appliedItemAmounts?.P120,225000);assert.equal(pay.appliedItemAmounts?.P122,0);assert.equal(pay.errors.length,0)
console.log('PASS G1: 40h + unpaid day off 10h => overtime 225,000; holiday 0')
const holidayContract={...contract,contractHolidayWeekDays:['SAT'],holidayPolicyId:'POL'},doc:PolicyDocument={id:'POL',title:'약정휴일',category:'BYLAW',version:1,effectiveDate:'2026-01-01',status:'적용',reviewRequired:false,contents:'토요일 약정휴일',source:'시험 규정',history:[]}
r=project(week(),holidayContract,[doc]);pay=calc(r,holidayContract);assert.equal(pay.appliedItemAmounts?.P122,240000);assert.equal(pay.appliedItemAmounts?.P120,0)
for(const d of [{...doc,status:'Draft' as const},{...doc,effectiveDate:'2027-01-01'},{...doc,reviewRequired:true}]){const rows=project(week(),holidayContract,[d]);assert.equal(rows[5].holidayHours,0);assert(rows[5].premiumReview?.length)}
console.log('PASS G2: effective contractual holiday => 240,000; draft/future/unapproved policies excluded')
r=project(week([8,8,8,8,0,8]));pay=calc(r);assert.equal(r[5].overtimeHours,0);assert.equal(pay.appliedItemAmounts?.P123,120000);assert.equal(pay.appliedItemAmounts?.P120,0)
r=project(week([8,8,8,8,4,6]));pay=calc(r);assert.equal(pay.appliedItemAmounts?.P120,45000);assert.equal(pay.appliedItemAmounts?.P123,60000)
r=project(week([10,10,10,10,8,0]));assert.equal(r.reduce((n,d)=>n+d.overtimeHours,0),8)
const leave=week([8,8,8,8,0,8]);leave[4]={...leave[4],activity:'ANNUAL_LEAVE',leaveHours:8,paidCreditHours:8};assert.equal(project(leave)[5].overtimeHours,0)
const nights=week();nights[5].nightHours=2;pay=calc(project(nights));assert.equal(pay.appliedItemAmounts?.P121,15000)
assert(project(week().slice(1))[4].premiumReview?.some(x=>x.includes('미완료')))
const cross=week().map((d,i)=>({...d,workDate:['2026-06-29','2026-06-30','2026-07-01','2026-07-02','2026-07-03','2026-07-04'][i]}));assert.equal(project(cross)[5].overtimeHours,10)
const distant=[...week(),...cross],window=premiumRecordWindow(distant,'2026-07')
assert.deepEqual(project(window).filter(d=>d.workDate.startsWith('2026-07')),project(distant).filter(d=>d.workDate.startsWith('2026-07')))
assert.equal(premiumSourceSignature(window,employee,setting,schedule,[],[],'2026-07'),premiumSourceSignature(distant,employee,setting,schedule,[],[],'2026-07'))
assert.deepEqual(window.map(d=>d.workDate),cross.map(d=>d.workDate))
console.log('PASS G3: under-40 base pay retained, daily/weekly premium union, paid leave excluded, night overlap, cross-month week and missing-data review')
const part:WorkContract={...contract,kind:'PART_TIME',endTime:'16:00',ordinaryMonthlyHours:157,weeklyPaidRestHours:6,extraWorkConsent:true}
for(const [actual,expected] of [[6,0],[8,45000],[9,67500]]){const rows=project(week([6,6,6,6,actual,0]),part),result=calc(rows,part);assert.equal(result.appliedItemAmounts?.P120,expected);assert.equal(result.errors.length,0);console.log('PASS H: 6h/day 30h/week, actual',actual,'=>',expected)}
assert(project(week([6,6,6,6,8,0]),{...part,extraWorkConsent:false})[4].premiumReview?.some(x=>x.includes('동의')))
assert(project(week([9,9,9,9,9,0]),part)[0].premiumReview?.some(x=>x.includes('12시간')))
assert(project(week([6,6,6,6,8,0]),{...part,kind:'PREGNANCY_REDUCTION'})[4].premiumReview?.some(x=>x.includes('임신기')))
assert.equal(project(week([6,6,6,6,8,0]),{...part,kind:'STANDARD'})[4].overtimeHours,0)
console.log('PASS H controls: missing consent, weekly limit, pregnancy prohibition, shorter STANDARD contract not automatically PART_TIME')
// Real IndexedDB cross-month dependency: changing June must not rewrite a confirmed July week.
const {attendanceFixture}=await import('./helpers/payroll-qualification-fixture')
const org=(await repo.listOrganizations())[0],crossId=await repo.registerEmployee({fullName:'경계시험',englishName:'Boundary Test',hanjaName:'',birthDate:'1995-01-01',employeeNumber:'GH-CROSS',hireDate:'2026-06-29',annualSalary:36000000,organizationId:org.id,grade:'사원',job:'개발',gender:'F',mobile:'',nameReviewed:true})
await attendanceFixture(repo,crossId,'2026-06','2026-07-04')
const july=(await repo.listAttendanceMonthlySummaries()).find(r=>r.employmentId===crossId&&r.period==='2026-07')!;assert.equal(july.overtimeHours,10)
await repo.confirmRecords('attendance',[july.id]);const original=(await repo.exportDatabase()).data,june=(await repo.listAttendanceDailyRecords()).find(r=>r.employmentId===crossId&&r.workDate==='2026-06-30')!
await assert.rejects(repo.saveAttendanceBatch([],[{...june,endTime:'14:00'}],'경계 주 수정'),/경계 주/)
assert.deepEqual((await repo.exportDatabase()).data,original)
console.log('PASS G cross-month integration: modifying June that changes confirmed July premiums rolls back every store')
