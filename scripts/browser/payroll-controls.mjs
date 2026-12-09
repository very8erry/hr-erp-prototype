import fs from 'node:fs'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
const {chromium}=await import(pathToFileURL(process.env.HRIS_PLAYWRIGHT_PATH).href)
const {createServer}=await import('vite'),server=await createServer({server:{host:'127.0.0.1',port:5199,strictPort:true,hmr:false,watch:{ignored:['**/test-output/**']}}})
await server.listen()
const out='test-output/payroll-controls';fs.mkdirSync(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.HRIS_CHROME_PATH??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true}),context=await browser.newContext({viewport:{width:1600,height:1050}}),page=await context.newPage(),results=[],errors=[]
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(30000)
const test=async(name,fn)=>{try{const detail=await fn();results.push({name,status:'PASS',detail});console.log('PASS',name)}catch(e){results.push({name,status:'FAIL',error:String(e)});await page.screenshot({path:out+'/failure-'+results.length+'.png'});console.log('FAIL',name,String(e));throw e}finally{fs.writeFileSync(out+'/results.json',JSON.stringify({browser:browser.version(),engine:'Google Chrome / native IndexedDB / isolated context',results,errors},null,2))}}
const attach=()=>page.evaluate(async()=>{const {IndexedDbHrRepository}=await import('/src/infrastructure/db/indexedDb.ts'),{PayrollService}=await import('/src/modules/payroll/payrollService.ts');window.repo=new IndexedDbHrRepository();await repo.initialize();window.svc=new PayrollService(repo)})
let fixture
try{
 await context.addInitScript(()=>localStorage.setItem('dismissedBuild','0.7.9'))
 fs.writeFileSync(out+'/blank.html','<!doctype html><title>Isolated payroll controls test</title>')
 await page.goto('http://127.0.0.1:5199/'+out+'/blank.html');await attach()
 await page.evaluate(async()=>{await repo.importDatabase(await repo.exportDatabase())})
 await test('native registration contract attendance and missing qualification block',async()=>{
  fixture=await page.evaluate(async()=>{
   const org=(await repo.listOrganizations())[0],id=await repo.registerEmployee({fullName:'브라우저검증',englishName:'Browser Test',hanjaName:'',birthDate:'1995-01-01',employeeNumber:'CHROME-GHIJ',hireDate:'2026-11-01',annualSalary:36000000,organizationId:org.id,grade:'사원',job:'개발',gender:'F',mobile:'',nameReviewed:true})
   const {resolveContract}=await import('/src/modules/attendance/workContract.ts'),master=await repo.getEmployeeMaster(id)
   await repo.saveWorkContract(id,{...resolveContract(master.attendanceSetting,master.workSchedule,'2026-11-01'),id:'CHROME-CONTRACT',from:'2026-11-01',to:'2026-12-31',reason:'가상 브라우저 시험 계약'},0)
   const {attendanceFixture}=await import('/scripts/helpers/payroll-qualification-fixture.ts');await attendanceFixture(repo,id,'2026-11','2026-11-14')
   const run=await svc.createRun({period:'2026-11',payDate:'2026-11-25',note:'Native Chrome controls'})
   for(const e of await svc.entries(run.id))if(e.employmentId!==id)await svc.deleteEntry(run.id,e.employmentId)
   await svc.calculate(run.id);let blocked=false;try{await svc.status(run.id,'CONFIRMED')}catch{blocked=true}
   return {id,runId:run.id,org:org.id,blocked,errors:(await svc.results(run.id))[0].errors}
  });assert(fixture.blocked);assert(fixture.errors.some(x=>x.includes('자격 미확인')));return fixture
 })
 await page.goto('http://127.0.0.1:5199/');await page.getByRole('button',{name:'직원 관리',exact:true}).waitFor({timeout:90000});await attach()
 await test('insurance qualification edited through real employee UI',async()=>{
  await page.getByRole('button',{name:'직원 관리',exact:true}).click();await page.getByPlaceholder('이름 / 영문명 / 사번 검색').fill('CHROME-GHIJ')
  await page.locator('tbody tr').filter({hasText:'CHROME-GHIJ'}).click();await page.getByRole('button',{name:'직원정보 수정',exact:true}).click()
  const dialog=page.getByRole('dialog',{name:'직원 원천정보 수정'});await dialog.getByRole('button',{name:'보험자격',exact:true}).click()
  for(const name of ['국민연금','건강보험','고용보험','산재보험']){const group=dialog.getByRole('group',{name,exact:true});assert.equal(await group.getByLabel('자격 상태',{exact:true}).inputValue(),'UNKNOWN');await group.getByLabel('자격 상태',{exact:true}).selectOption('ELIGIBLE');await group.getByLabel('확인·제외 사유',{exact:true}).fill('가상 브라우저 시험 가입요건 확인')}
  await page.screenshot({path:out+'/insurance-ui.png'});await dialog.getByLabel('수정 사유',{exact:true}).fill('Chrome에서 보험자격 확인');await dialog.getByRole('button',{name:'수정 저장',exact:true}).click();await dialog.waitFor({state:'hidden'})
  const state=await page.evaluate(async id=>({run:await repo.getPayrollRun(id),results:await svc.results(id)}),fixture.runId);assert.equal(state.run.status,'DRAFT');assert.equal(state.results.length,0);return {fourQualifications:'ELIGIBLE',runStatus:state.run.status}
 })
 await test('native recalculation and rendered payslip agree',async()=>{
  const result=await page.evaluate(async id=>{await svc.calculate(id);return (await svc.results(id))[0]},fixture.runId);assert.equal(result.errors.length,0);assert.equal(result.employmentInsurance,27000);assert.equal(result.netPay,result.grossPay-result.totalDeductions)
  await page.getByRole('button',{name:'급여',exact:true}).click();await page.getByRole('button',{name:'급여 입력',exact:true}).click();await page.locator('.payrollRunViewport tbody tr').filter({hasText:'2026-11'}).click()
  await page.locator('tbody tr').filter({hasText:'CHROME-GHIJ'}).click();const dialog=page.getByRole('dialog').filter({has:page.getByText('산출 기본급',{exact:true})});await dialog.waitFor();assert((await dialog.innerText()).includes('27,000'));assert((await dialog.innerText()).includes('10시간'))
  const [statement]=await Promise.all([context.waitForEvent('page'),dialog.getByRole('button',{name:'급여명세서 보기',exact:true}).click()]);await statement.getByRole('heading',{name:'급여명세서',exact:true}).waitFor();const body=await statement.locator('body').innerText();assert(body.includes('27,000'));assert(body.includes(result.netPay.toLocaleString('ko-KR')));await statement.screenshot({path:out+'/wage-statement.png',fullPage:true});await statement.close();await dialog.getByRole('button',{name:'닫기',exact:true}).click();return {gross:result.grossPay,employment:result.employmentInsurance,total:result.totalDeductions,net:result.netPay}
 })
 await test('native daily insured amount and unknown confirmation control',async()=>{
  const data=await page.evaluate(async org=>{const {calculateDailyWorkRecord}=await import('/src/modules/payroll/dailyWorkerRules.ts'),w=await repo.createDailyWorker({name:'일용브라우저',organizationId:org,job:'IT 행사',status:'ACTIVE',startDate:'2026-11-01',endDate:null,dailyRate:200000,bankName:'가상은행',accountNumberMasked:'DEMO',mobile:'',employmentInsuranceQualification:{status:'ELIGIBLE',from:'2026-11-01',to:null,reason:'가상 시험 자격 확인'}});const d=calculateDailyWorkRecord(w,'2026-11-09',8,'Chrome',{},await svc.itemMasters());await svc.saveDailyWorkRecord(d);await repo.confirmRecords('daily',[d.id]);const u=await repo.createDailyWorker({...w,id:undefined,workerNumber:undefined,name:'일용미확인',personId:undefined,employmentInsuranceQualification:undefined});const ud=calculateDailyWorkRecord(u,'2026-11-09',8);await svc.saveDailyWorkRecord(ud);let blocked=false;try{await repo.confirmRecords('daily',[ud.id])}catch{blocked=true}return {row:(await svc.dailyWorkRecords()).find(r=>r.id===d.id),blocked}},fixture.org)
  assert(data.blocked);assert.deepEqual([data.row.incomeTax,data.row.localIncomeTax,data.row.employmentInsurance,data.row.totalDeductions,data.row.netPay],[1350,130,1800,3280,196720]);return data
 })
 await test('native confirm close paid, refresh, backup restore and immutability',async()=>{
  const locked=await page.evaluate(async id=>{await svc.status(id,'CONFIRMED');await repo.closeAttendance('2026-11');await svc.status(id,'CLOSED');await svc.status(id,'PAID');return {run:await repo.getPayrollRun(id),entries:await svc.entries(id),results:await svc.results(id)}},fixture.runId)
  await page.reload();await page.getByRole('button',{name:'직원 관리',exact:true}).waitFor();await attach()
  const after=await page.evaluate(async id=>{let blocked=false;try{await svc.calculate(id)}catch{blocked=true}const backup=await repo.exportDatabase();await repo.importDatabase(backup);return {blocked,run:await repo.getPayrollRun(id),entries:await svc.entries(id),results:await svc.results(id)}},fixture.runId)
  assert(after.blocked);assert.deepEqual({run:after.run,entries:after.entries,results:after.results},locked);return {status:after.run.status,lockedSnapshotEqual:true}
 })
 await test('no browser runtime errors',async()=>{assert.deepEqual(errors,[]);return errors})
}catch(e){console.error(String(e));process.exitCode=1}finally{await context.close();await browser.close();await server.close()}
