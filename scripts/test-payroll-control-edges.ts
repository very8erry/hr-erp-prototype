import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import {PayrollService} from '../src/modules/payroll/payrollService'
import {IndexedDbHrRepository} from '../src/infrastructure/db/indexedDb'
import {insuranceCollection,qualificationErrors,insuranceKinds,type InsuranceQualifications} from '../src/modules/payroll/insuranceQualification'
import {calculateDailyWorkRecord} from '../src/modules/payroll/dailyWorkerRules'
import {approveParameter} from '../src/modules/payroll/payrollParameters'
import {parameterCandidates} from '../src/modules/payroll/parameterSources'
import {qualifyFixture,attendanceFixture} from './helpers/payroll-qualification-fixture'
import {resolveContract} from '../src/modules/attendance/workContract'
import {DB_NAME,STORES} from '../src/infrastructure/db/config'
import {requestToPromise,transactionDone} from '../src/infrastructure/db/idbUtils'
const repo=new IndexedDbHrRepository();await repo.initialize();const org=(await repo.listOrganizations())[0],id=await repo.registerEmployee({fullName:'경계검증',englishName:'Edge Test',hanjaName:'',birthDate:'1995-01-01',employeeNumber:'EDGE-GHIJ',hireDate:'2026-11-01',annualSalary:36000000,organizationId:org.id,grade:'사원',job:'개발',gender:'F',mobile:'',nameReviewed:true})
await qualifyFixture(repo,id);await attendanceFixture(repo,id,'2026-11','2026-11-14')
const run=await repo.createPayrollRun({period:'2026-11',payDate:'2026-11-25',note:'edge controls'})
for(const e of await repo.listPayrollEntries(run.id))if(e.employmentId!==id)await repo.deletePayrollEntry(run.id,e.employmentId)
await repo.calculatePayrollRun(run.id)
const before=(await repo.exportDatabase()).data,master=(await repo.getEmployeeMaster(id))!,put=IDBObjectStore.prototype.put
IDBObjectStore.prototype.put=function(value,key){if(this.name===STORES.auditLogs)throw new Error('audit write failure');return key===undefined?put.call(this,value):put.call(this,value,key)}
try{await assert.rejects(repo.editMaster({employmentId:id,section:'insurance',values:{qualifications:Object.fromEntries(insuranceKinds.map(k=>[k,{status:'EXCLUDED',from:'2026-11-01',to:null,reason:'가상 제외 확인'}]))},reason:'atomic test'}),/audit/)}finally{IDBObjectStore.prototype.put=put}
assert.deepEqual((await repo.exportDatabase()).data,before)
await assert.rejects(repo.editMaster({employmentId:id,section:'insurance',values:{qualifications:{}},reason:'stale test',expectedInsuranceProfile:null}),/다른 화면/)
assert.deepEqual((await repo.exportDatabase()).data,before)
console.log('PASS I failed audit and stale qualification update leave every store unchanged')
const q={status:'ELIGIBLE' as const,from:'2026-11-15',to:null,reason:'취득 확인',acquiredOn:'2026-11-15'}
assert(qualificationErrors(q,'nationalPension','2026-11-15','2026-11-30').some(x=>x.includes('취득월')))
for(const kind of ['nationalPension','healthInsurance'] as const){const snapshot={qualifications:{[kind]:{...q,acquisitionMonthPayment:'NEXT_MONTH' as const}},errors:[],source:'test'};assert.equal(insuranceCollection(snapshot,kind,'2026-11','2026-11-15','2026-11-30'),false);assert.equal(insuranceCollection(snapshot,kind,'2026-12'),true)}
assert(qualificationErrors({...q,lostOn:'2026-11-20'},'employmentInsurance','2026-11-15','2026-11-30').length)
assert.deepEqual(qualificationErrors({...q,status:'EXCLUDED',lostOn:'2026-11-15',reason:'자격 상실 확인'},'healthInsurance','2026-11-15','2026-11-30'),[])
assert(qualificationErrors({...q,acquiredOn:undefined},'healthInsurance','2026-11-15','2026-11-30').length)
const future={...master.socialInsuranceProfile!.qualifications!.healthInsurance!,payment:'DEFERRED' as const,paymentFrom:'2026-12-01',paymentTo:'2026-12-31',paymentReason:'12월 승인'}
assert.equal(insuranceCollection({qualifications:{healthInsurance:future},errors:[],source:''},'healthInsurance','2026-11'),true)
assert(qualificationErrors({...q,payment:'EXEMPT'},'employmentInsurance','2026-11-15').length)
console.log('PASS I acquisition month decision, loss date, unsupported exceptions and future defer period controls')
const contract={...resolveContract(master.attendanceSetting!,master.workSchedule!,'2026-11-01')!,id:'PART-EDGE',from:'2026-11-01',to:'2026-12-31',kind:'PART_TIME' as const,endTime:'16:00',weeklyPaidRestHours:6,ordinaryMonthlyHours:157,extraWorkConsent:true,reason:'계약 변경 연계 검증',recordedAt:''}
await repo.saveWorkContract(id,contract,0)
const day=(await repo.listAttendanceDailyRecords()).find(r=>r.employmentId===id&&r.workDate==='2026-11-09')!;assert.equal(day.overtimeHours,2)
assert.equal((await repo.getPayrollRun(run.id))!.status,'DRAFT');assert.equal((await repo.listPayrollResults(run.id)).length,0)
assert((await repo.listAttendanceMonthlySummaries()).find(r=>r.employmentId===id&&r.period==='2026-11')!.basis!.premiumReview!.some(x=>x.includes('12시간')))
console.log('PASS H contract edit recalculates stored daily premiums and invalidates unlocked payroll without editing raw worked hours')
// New basic additional-work item must be included even when an editable run has a pre-fix item snapshot.
const id2=await repo.registerEmployee({fullName:'스냅시험',englishName:'Snapshot Test',hanjaName:'',birthDate:'1995-01-01',employeeNumber:'EDGE-SNAPSHOT',hireDate:'2026-11-01',annualSalary:37620000,organizationId:org.id,grade:'사원',job:'개발',gender:'F',mobile:'',nameReviewed:true})
await qualifyFixture(repo,id2);await attendanceFixture(repo,id2,'2026-11','2026-11-14')
let days=(await repo.listAttendanceDailyRecords()).filter(r=>r.employmentId===id2)
await repo.saveAttendanceBatch([],days.filter(r=>r.workDate==='2026-11-13'||r.workDate==='2026-11-14').map(r=>r.workDate==='2026-11-13'?{...r,activity:'ANNUAL_LEAVE',leaveHours:8,paidCreditHours:8}:{...r,startTime:'09:00',endTime:'18:00',endNextDay:false,breakStart:'12:00',breakMinutes:60}),'주32시간 후 휴무일8시간')
await repo.addPayrollEntry(run.id,id2);await repo.deletePayrollEntry(run.id,id);await new PayrollService(repo).syncAttendance(run.id)
const oldSnapshot=(await repo.listPayrollItemMasters()).filter(i=>i.code!=='P123');const db=await requestToPromise(indexedDB.open(DB_NAME)),tx=db.transaction(STORES.payrollRuns,'readwrite'),done=transactionDone(tx),current=await requestToPromise<any>(tx.objectStore(STORES.payrollRuns).get(run.id));tx.objectStore(STORES.payrollRuns).put({...current,itemSnapshot:oldSnapshot});await done
const result=(await repo.calculatePayrollRun(run.id))[0];assert.equal(result.appliedItemAmounts!.P123,120000);assert.equal(result.errors.length,0,JSON.stringify(result.errors))
console.log('PASS G legacy editable item snapshot retains 120,000 non-premium additional work; existing item values preserved')
const w=await repo.createDailyWorker({name:'요율경계',organizationId:org.id,job:'행사',status:'ACTIVE',startDate:'2026-11-01',endDate:null,dailyRate:200000,bankName:'가상은행',accountNumberMasked:'DEMO',mobile:'',employmentInsuranceQualification:{status:'ELIGIBLE',from:'2026-11-01',to:null,reason:'가상 확인'}}),items=await repo.listPayrollItemMasters(),candidate={...parameterCandidates.find(p=>p.key==='employment')!,value:.01,from:'2026-12-01',to:'2026-12-31'},approved=approveParameter(items,candidate,'2026-11-30T00:00:00Z')
assert.equal(calculateDailyWorkRecord(w,'2026-11-30',8,'',{},approved).employmentInsurance,1800);assert.equal(calculateDailyWorkRecord(w,'2026-12-01',8,'',{},approved).employmentInsurance,2000)
const unapproved=approved.map(i=>({...i,parameters:i.parameters?.map(p=>({...p,approvedAt:''}))}));assert.equal(calculateDailyWorkRecord(w,'2026-12-01',8,'',{},unapproved).employmentInsurance,1800)
console.log('PASS J approved effective rates apply by month; draft/unapproved/future values do not apply')
db.close()
