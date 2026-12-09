import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import {IndexedDbHrRepository} from '../src/infrastructure/db/indexedDb'
import {PayrollService} from '../src/modules/payroll/payrollService'
import {calculatePayrollEntry} from '../src/modules/payroll/payrollRules'
import {evaluateFormula} from '../src/modules/payroll/itemCalculation'
const repo=new IndexedDbHrRepository();await repo.initialize();const service=new PayrollService(repo),items=await service.itemMasters(),run=await service.createRun({period:'2026-11',payDate:'2026-11-25',note:'A/G/H/I/J 격리 검증'}),original=(await service.entries(run.id))[0]
const normal={...original,monthlyBasePay:3000000,prorationRate:1,taxableAllowance:0,nonTaxableAllowance:0,overtimePay:0,bonus:0,retroPay:0,otherEarnings:0,unpaidDeduction:0,otherDeductions:0,itemAmounts:{},insuranceOverrides:{},pensionBaseMonthly:3000000,healthBaseMonthly:3000000,employmentInsuranceBaseMonthly:3000000,nationalPensionEligible:true,healthInsuranceEligible:true,employmentInsuranceEligible:true,basicDeductionCount:1,childDeductionCount:0,calculationInputs:null}
const result=calculatePayrollEntry(normal,run.period,items)
console.log('A actual',JSON.stringify({pension:result.nationalPension,health:result.healthInsurance,care:result.longTermCareInsurance,income:result.incomeTax,local:result.localIncomeTax,employment:result.employmentInsurance,deductions:result.totalDeductions,net:result.netPay}))
assert.equal(evaluateFormula('floor10(3000000 * 0.009)',{}),27000)
assert.equal(result.employmentInsurance,27000);assert.equal(result.totalDeductions,373300);assert.equal(result.netPay,2626700)
console.log('PASS A: 3,000,000 remuneration, 27,000 employment insurance, 373,300 total deductions, 2,626,700 net')
// Exact decimal boundaries retain statutory floor stages; they are not replaced with rounding.
for(const [formula,expected] of [['floor10(2999999 * 0.009)',26990],['floor10(3000001 * 0.009)',27000],['floor10(100000 * 0.009)',900],['floor10(floor10(3000000 * 0.0719) * 0.1314) / 2',14170],['round(0.1 + 0.2 - 0.3)',0],['floor(2.999999999)',2],['ceil(2.000000001)',3],['round(2.5)',3]] as const)assert.equal(evaluateFormula(formula,{}),expected,formula)
assert.throws(()=>evaluateFormula('1 / 0',{}));assert.throws(()=>evaluateFormula('globalThis.alert(1)',{}))
console.log('PASS A decimal boundary values and separate health/care truncation stages; unsafe expression and zero division rejected')
