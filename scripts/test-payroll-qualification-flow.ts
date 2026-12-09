import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import {IndexedDbHrRepository} from '../src/infrastructure/db/indexedDb'
import {PayrollService} from '../src/modules/payroll/payrollService'
import {insuranceKinds,type InsuranceQualifications,resolveInsurance} from '../src/modules/payroll/insuranceQualification'
import {resolveContract} from '../src/modules/attendance/workContract'
import {dayPolicy} from '../src/modules/operations/operations'
import {calculateDailyWorkRecord} from '../src/modules/payroll/dailyWorkerRules'
import {dailyValues,dailyHeaders} from '../src/modules/payroll/dailyFiles'
import {payrollDetail} from '../src/modules/payroll/payrollColumns'
import type {AttendanceDailyRecord} from '../src/domain/types'
const repo=new IndexedDbHrRepository();await repo.initialize();const service=new PayrollService(repo),org=(await repo.listOrganizations())[0]
const id=await repo.registerEmployee({fullName:'검증직원',englishName:'Validation User',hanjaName:'',birthDate:'1995-01-01',employeeNumber:'AUDIT-I',hireDate:'2026-11-01',annualSalary:36000000,organizationId:org.id,grade:'사원',job:'개발',gender:'F',mobile:'',nameReviewed:true})
const master=(await repo.getEmployeeMaster(id))!,contract={...resolveContract(master.attendanceSetting!,master.workSchedule!,'2026-11-01')!,id:'AUDIT-CONTRACT',from:'2026-11-01',to:'9999-12-31',reason:'직원별 계약 검증',recordedAt:''}
await repo.saveWorkContract(id,contract,0)
const events=(await repo.operations()).calendarEvents,rows:AttendanceDailyRecord[]=[]
for(let date=new Date('2026-11-02T00:00:00Z');date<=new Date('2026-12-04T00:00:00Z');date.setUTCDate(date.getUTCDate()+1)){
 const d=date.toISOString().slice(0,10),off=dayPolicy(d,events,{employmentId:id,organizationId:org.id}).off,sat=d==='2026-11-14'
 rows.push({id:'ATTD-'+id+'-'+d,employmentId:id,workDate:d,startTime:'09:00',endTime:sat?'20:00':'18:00',endNextDay:false,breakStart:'12:00',breakMinutes:60,holiday:false,absence:false,activity:sat||!off?'WORK':'OFF',workedHours:0,overtimeHours:0,nightHours:0,holidayHours:0,holidayOvertimeHours:0,updatedAt:'',updatedBy:'TEST',editReason:'실제 입력',payTreatment:'PAID'})
}
await repo.saveAttendanceBatch([],rows,'계약·주간 근로 통합 검증')
const sat=(await repo.listAttendanceDailyRecords()).find(r=>r.employmentId===id&&r.workDate==='2026-11-14')!;assert.equal(sat.overtimeHours,10);assert.equal(sat.holidayHours,0)
const run=await service.createRun({period:'2026-11',payDate:'2026-11-25',note:'A G H I J 통합 시험'})
for(const other of await service.entries(run.id))if(other.employmentId!==id)await service.deleteEntry(run.id,other.employmentId)
await service.calculate(run.id);let result=(await service.results(run.id)).find(r=>r.employmentId===id)!;assert(result.errors.some(e=>e.includes('자격 미확인')))
await assert.rejects(repo.setPayrollRunStatus(run.id,'CONFIRMED'))
console.log('PASS I missing profile: registration → contract → daily attendance → provisional calculation → confirmation blocked')
const qualifications:InsuranceQualifications=Object.fromEntries(insuranceKinds.map(k=>[k,{status:'ELIGIBLE',from:'2026-11-01',to:null,reason:'가상 시험 가입요건 확인',payment:'NORMAL'}]))
await repo.editMaster({employmentId:id,section:'insurance',values:{qualifications},reason:'가입요건 확인',expectedInsuranceProfile:null})
assert.equal((await repo.getPayrollRun(run.id))?.status,'DRAFT');assert.equal((await service.results(run.id)).length,0)
await service.calculate(run.id);result=(await service.results(run.id)).find(r=>r.employmentId===id)!;assert.equal(result.errors.length,0,JSON.stringify(result.errors));assert(result.employmentInsurance>0)
let e=(await service.entries(run.id)).find(e=>e.employmentId===id)!;assert.equal(e.calculationInputs?.overtimeHours,10)
const detail=payrollDetail({run:(await repo.getPayrollRun(run.id))!,entry:e,result});assert.equal(detail['공제내역 · 고용보험'],result.employmentInsurance);assert.equal(result.grossPay-result.totalDeductions,result.netPay)
console.log('PASS I eligible: recalculated attendance premium',result.appliedItemAmounts?.P120,'employment insurance',result.employmentInsurance,'net',result.netPay)
const excluded:InsuranceQualifications=Object.fromEntries(insuranceKinds.map(k=>[k,{...qualifications[k]!,status:'EXCLUDED',reason:'가상 시험에서 확인한 가입 제외 사유'}]))
await repo.editMaster({employmentId:id,section:'insurance',values:{qualifications:excluded},reason:'제외 사례 검증'});await service.calculate(run.id);result=(await service.results(run.id)).find(r=>r.employmentId===id)!;assert.equal(result.errors.length,0);assert.equal(result.nationalPension+result.healthInsurance+result.longTermCareInsurance+result.employmentInsurance,0)
const exceptions={...qualifications,nationalPension:{...qualifications.nationalPension!,payment:'EXEMPT' as const,paymentFrom:'2026-11-01',paymentTo:'2026-11-30',paymentReason:'시험 공단 납부예외 승인'},healthInsurance:{...qualifications.healthInsurance!,payment:'DEFERRED' as const,paymentFrom:'2026-11-01',paymentTo:'2026-11-30',paymentReason:'시험 공단 납입고지 유예 승인'}}
await repo.editMaster({employmentId:id,section:'insurance',values:{qualifications:exceptions},reason:'예외·유예 검증'});await service.calculate(run.id);result=(await service.results(run.id)).find(r=>r.employmentId===id)!;assert.equal(result.nationalPension+result.healthInsurance+result.longTermCareInsurance,0);assert(result.employmentInsurance>0)
await repo.editMaster({employmentId:id,section:'insurance',values:{qualifications:excluded},reason:'확인된 제외 상태 확정'});await service.calculate(run.id)
const errors=(await service.results(run.id)).filter(r=>r.errors.length);assert.equal(errors.length,0,JSON.stringify(errors.slice(0,2).map(r=>r.errors)))
await repo.setPayrollRunStatus(run.id,'CONFIRMED');await repo.closeAttendance('2026-11');await repo.setPayrollRunStatus(run.id,'CLOSED');await repo.setPayrollRunStatus(run.id,'PAID')
const before=(await repo.exportDatabase()).data,locked=structuredClone({run:await repo.getPayrollRun(run.id),entries:await service.entries(run.id),results:await service.results(run.id)})
await repo.editMaster({employmentId:id,section:'insurance',values:{qualifications},reason:'다음 정정 검토를 위한 자격 변경'})
assert.deepEqual({run:await repo.getPayrollRun(run.id),entries:await service.entries(run.id),results:await service.results(run.id)},locked)
await assert.rejects(service.calculate(run.id));await assert.rejects(repo.saveAttendanceBatch([],[rows[0]],'확정 보호'))
console.log('PASS I confirmed exclusion zero; exemption/defer by period; confirmation → attendance close → payroll close → paid; locked originals preserved after source change')
const q={status:'ELIGIBLE' as const,from:'2026-11-01',to:null,reason:'가상 일용직 가입 확인',payment:'NORMAL' as const},w=await repo.createDailyWorker({name:'보험시험',organizationId:org.id,job:'IT 행사',status:'ACTIVE',startDate:'2026-11-01',endDate:null,dailyRate:200000,bankName:'가상은행',accountNumberMasked:'DEMO',mobile:'',employmentInsuranceQualification:q})
let d=calculateDailyWorkRecord(w,'2026-11-09',8);assert.deepEqual([d.grossPay,d.incomeTax,d.localIncomeTax,d.employmentInsurance,d.totalDeductions,d.netPay],[200000,1350,130,1800,3280,196720]);await service.saveDailyWorkRecord(d);d=(await service.dailyWorkRecords()).find(r=>r.id===d.id)!
const exported=Object.fromEntries(dailyHeaders.map((h,i)=>[h,dailyValues(w,d)[i]]));assert.equal(exported['고용보험'],1800);assert.equal(exported['총공제'],3280);assert.equal(exported['실지급'],196720);await repo.confirmRecords('daily',[d.id])
const no=calculateDailyWorkRecord({...w,employmentInsuranceQualification:{...q,status:'EXCLUDED',reason:'시험 제외 사유'}},'2026-11-10',8);assert.equal(no.employmentInsurance,0);assert.equal(no.netPay,198520)
const unknown=await repo.createDailyWorker({name:'미확인시험',organizationId:org.id,job:'IT 행사',status:'ACTIVE',startDate:'2026-11-01',endDate:null,dailyRate:200000,bankName:'가상은행',accountNumberMasked:'DEMO',mobile:''});const u=calculateDailyWorkRecord(unknown,'2026-11-09',8);await service.saveDailyWorkRecord(u);await assert.rejects(repo.confirmRecords('daily',[u.id]),/미확인/)
const backup=await repo.exportDatabase();await repo.importDatabase(backup);const after=(await repo.exportDatabase()).data;assert.deepEqual(after.dailyWorkers,backup.data.dailyWorkers);assert.deepEqual(after.payrollResults,backup.data.payrollResults)
console.log('PASS J: eligible 1,800 / total 3,280 / net 196,720; excluded net 198,520; unknown blocks confirmation; export and backup preserve source/snapshots')
assert(before.employments.some(e=>e.id===id));assert(resolveInsurance([],id,'2026-11-01').errors.length===4)
const changed={...unknown,employmentInsuranceQualification:q};await repo.upsertDailyWorker(changed);let updated=(await repo.listDailyWorkRecords()).find(r=>r.id===u.id)!;assert.equal(updated.employmentInsurance,1800)
await repo.upsertDailyWorker({...changed,employmentInsuranceQualification:{...q,status:'EXCLUDED',reason:'제외 검증'}});updated=(await repo.listDailyWorkRecords()).find(r=>r.id===u.id)!;assert.equal(updated.employmentInsurance,0);assert.equal(updated.netPay,198520)
await repo.upsertDailyWorker(changed);await repo.confirmRecords('daily',[u.id]);const protectedDaily=(await repo.listDailyWorkRecords()).filter(r=>r.dailyWorkerId===unknown.id)
await repo.upsertDailyWorker({...changed,employmentInsuranceQualification:{...q,from:'2026-12-01',status:'EXCLUDED',reason:'12월부터 제외 확인'}})
assert.deepEqual((await repo.listDailyWorkRecords()).filter(r=>r.dailyWorkerId===unknown.id),protectedDaily)
const versioned=(await repo.listDailyWorkers()).find(v=>v.id===unknown.id)!;assert.equal(calculateDailyWorkRecord(versioned,'2026-11-10',8).employmentInsurance,1800);assert.equal(calculateDailyWorkRecord(versioned,'2026-12-01',8).employmentInsurance,0)
console.log('PASS J qualification edits recalculate unlocked daily records, preserve confirmed originals and retain date-effective previous qualification')
