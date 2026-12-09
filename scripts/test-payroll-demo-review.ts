import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import {IndexedDbHrRepository} from '../src/infrastructure/db/indexedDb'
import {DB_NAME,STORES} from '../src/infrastructure/db/config'
import {requestToPromise,transactionDone} from '../src/infrastructure/db/idbUtils'
const repo=new IndexedDbHrRepository();await repo.initialize();const employees=(await repo.listEmployees()).filter(e=>e.hireDate<'2026-01-01'&&!e.terminationDate).slice(0,20);repo.listEmployees=async()=>employees
const c=await repo.getCompany(),db=await requestToPromise(indexedDB.open(DB_NAME)),tx=db.transaction(STORES.company,'readwrite'),done=transactionDone(tx);tx.objectStore(STORES.company).put({...c,demoHistoryVersion:1,demoPayrollVersion:1,demoScenarioVersion:4});await done
const run=await repo.createPayrollRun({period:'2026-01',payDate:'2026-01-25',note:'가상 월별 실습 급여'},true)
await repo.ensureDemoHistory();const saved=await repo.getPayrollRun(run.id);assert.equal(saved!.status,'CALCULATED');assert((await repo.listPayrollResults(run.id)).some(r=>r.errors.some(e=>e.includes('일별 근태'))));await assert.rejects(repo.setPayrollRunStatus(run.id,'CONFIRMED'))
const before=(await repo.exportDatabase()).data;await repo.ensureDemoHistory();assert.deepEqual((await repo.exportDatabase()).data,before)
console.log('PASS incomplete generated payroll does not crash startup, cannot be marked paid, and repeated startup preserves all stores')
db.close()
