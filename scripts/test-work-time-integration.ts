import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import {IndexedDbHrRepository} from '../src/infrastructure/db/indexedDb'
import {PayrollService} from '../src/modules/payroll/payrollService'
import {policyRegistry,documentStandards} from '../src/modules/payroll/policyRegistry'
import {registrationRules} from '../src/modules/core-hr/registrationPolicy'
import {calculatePayrollEntry} from '../src/modules/payroll/payrollRules'
import {payrollConclusion} from '../src/modules/payroll/statementPresentation'
import {payrollDetail} from '../src/modules/payroll/payrollColumns'
import {attendanceView} from '../src/modules/attendance/attendanceView'
import {qualifyFixture,attendanceFixture} from './helpers/payroll-qualification-fixture'
import {evaluateFormula} from '../src/modules/payroll/itemCalculation'
const repo=new IndexedDbHrRepository();await repo.initialize();const service=new PayrollService(repo),ctx=await repo.policyContext(),employees=await repo.listEmployees(),before=await repo.exportDatabase(),monthly=await service.attendance(),daily=await service.dailyAttendance()
const rules=ctx.documents.find(d=>d.purpose==='WORK_RULES')!,standards=documentStandards(rules)
assert.equal(standards.find(s=>s.key==='weeklyHours')?.value,'40');assert.equal(standards.find(s=>s.key==='ordinaryMonthlyHours')?.sourceKind,'DERIVED');assert.equal(standards.find(s=>s.key==='ordinaryMonthlyHours')?.value,'209')
const registry=policyRegistry({...ctx,documents:[rules]},'2026-11-30');console.log('BASELINE COMPARISON',JSON.stringify({sourceState:rules.status,effectiveDate:rules.effectiveDate||'미정',compared:registry.length,differences:registry.filter(r=>r.valueDifferent).map(r=>({key:r.key,rule:r.ruleValue,existing:r.actualValue})),unlinked:registry.filter(r=>r.state==='미연결').map(r=>r.key)}))
const other={...rules,standards:[{...standards.find(s=>s.key==='weeklyHours')!,value:'35',from:'2026-01-01'}],effectiveDate:'2026-01-01'}
assert.equal(registrationRules([other],'2026-11-30').values.weeklyHours,40,'draft never applies silently')
assert.equal(registrationRules([{...other,status:'적용',reviewRequired:false}],'2026-11-30').values.weeklyHours,35)
assert.equal(policyRegistry({...ctx,documents:[other]},'2026-11-30').filter(r=>r.valueDifferent).length,1,'draft numeric differences must remain visible')
const e=employees.find(e=>monthly.some(m=>m.employmentId===e.employmentId))!,raw=monthly.find(m=>m.employmentId===e.employmentId)!,setting=ctx.settings.find(s=>s.employmentId===e.employmentId),schedule=ctx.schedules.find(s=>s.id===setting?.workScheduleId),events=(await service.operations()).calendarEvents
const copy=structuredClone(raw),projection=attendanceView(raw,e,setting,schedule,daily,events);assert.deepEqual(raw,copy);assert(projection.basis);const missing=attendanceView({...raw,basis:undefined},e,setting,schedule,[],events);assert.equal(missing.basis?.paidLeaveHoursKnown,false)
assert.deepEqual((await repo.exportDatabase()).data,before.data,'inspection/projection/registry has no database writes')
console.log('PASS real source extraction and draft/approved separation; read-only old monthly projection preserves all stores')
const run=await service.createRun({period:'2026-11',payDate:'2026-11-25',note:'work-time evidence'}),entry=(await service.entries(run.id))[0],items=await service.itemMasters()
const input={...entry,calculationInputs:{ordinaryMonthlyHours:209,overtimeHours:10,nightHours:2,holidayHours:8,holidayOvertimeHours:0},itemAmounts:{P104:300000},nonTaxEligibility:{mealNoProvision:true}}
const result=calculatePayrollEntry(input,run.period,items);assert.equal(result.errors.length,0)
for(const evidence of result.calculationEvidence!)assert.equal(evaluateFormula(evidence.formula,evidence.variables),evidence.amount,'executed evidence reproduces '+evidence.code)
const detail=payrollDetail({run:{...run,itemSnapshot:items},entry:input,result});assert.equal(detail['산출 기본급'],result.basePay);assert.equal(detail['지급항목 합계 대조'],'일치');assert.equal(detail['공제내역 · 소득세'],result.incomeTax);assert(String(detail['산출 연장수당']).includes('10시간'));assert(Object.values(detail).some(v=>String(v).includes('연장가산율 1.5')))
const fixed=items.map(i=>i.code==='P108'?{...i,calculationMode:'MANUAL' as const,manualAmount:150000,fixedEligibility:{employmentIds:[input.employmentId],condition:'직책 임명'}}:i)
const manual=calculatePayrollEntry({...input,itemAmounts:{P108:80000}},run.period,fixed);assert.equal(manual.calculationEvidence?.find(e=>e.code==='P108')?.formula,'직원별입력금액');assert.equal(manual.appliedItemAmounts?.P108,80000)
const legacy={...result,calculationEvidence:undefined,appliedItemAmounts:undefined};const legacyBefore=JSON.stringify(legacy);assert.match(payrollConclusion({run,entry,result:legacy}),/명세서 발급 보류.*지급항목별 과거 산출내역 미보관/)
assert(!Object.keys(payrollDetail({run,entry,result:legacy})).some(k=>k.startsWith('명세서 필수 확인')));assert.equal(JSON.stringify(legacy),legacyBefore)
for(const other of await service.entries(run.id))if(other.id!==entry.id)await service.deleteEntry(run.id,other.employmentId)
await qualifyFixture(repo,entry.employmentId);await attendanceFixture(repo,entry.employmentId,run.period,'2026-11-14')
await service.calculate(run.id);await service.status(run.id,'CONFIRMED');await service.closeAttendance(run.period);await service.status(run.id,'CLOSED');await service.status(run.id,'PAID')
const locked=await service.results(run.id),savedEntries=await service.entries(run.id);const outputBefore=JSON.stringify(locked);locked.forEach(result=>payrollDetail({run,entry:savedEntries.find(e=>e.employmentId===result.employmentId)!,result}));assert.equal(JSON.stringify(await service.results(run.id)),outputBefore)
await assert.rejects(service.calculate(run.id));const backup=await repo.exportDatabase();await repo.importDatabase(backup);assert.deepEqual(await service.results(run.id),locked)
console.log('PASS actual wage components, time/rate evidence, manual override, legacy unknowns, paid locks and backup restoration')
