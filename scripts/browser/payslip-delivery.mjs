// Run against an isolated Chrome profile with HRIS_PLAYWRIGHT_PATH and optionally HRIS_CHROME_PATH.
import {pathToFileURL} from 'node:url'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
const {chromium}=await import(process.env.HRIS_PLAYWRIGHT_PATH?pathToFileURL(process.env.HRIS_PLAYWRIGHT_PATH).href:'playwright-core')
const out='test-output/payslip-delivery'
fs.mkdirSync(out,{recursive:true})
fs.writeFileSync(out+'/blank.html','<!doctype html><title>Isolated statement test</title>')
const server=await createServer({server:{host:'127.0.0.1',port:5204,strictPort:true,hmr:false,watch:{ignored:['**/test-output/**']}}})
await server.listen()
const base='http://127.0.0.1:5204/'
const browser=await chromium.launch({executablePath:process.env.HRIS_CHROME_PATH??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true})
const context=await browser.newContext({viewport:{width:1440,height:960},locale:'ko-KR'})
const external=[],errors=[]
await context.route('**/*',route=>{
 const url=route.request().url()
 if(!/^https?:/.test(url)||url.startsWith(base))return route.continue()
 external.push(new URL(url).host)
 return route.abort()
})
await context.addInitScript(()=>localStorage.setItem('dismissedBuild','0.7.9'))
const page=await context.newPage()
page.on('pageerror',e=>errors.push(e.message))
page.setDefaultTimeout(12000)
const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true})
const aligned=async selector=>{
 const controls=await page.locator(selector).evaluateAll(els=>els.map(e=>{
  const r=e.getBoundingClientRect()
  return [Math.round(r.top),Math.round(r.height)]
 }))
 assert(controls.length>=2)
 for(const [y,h] of controls)assert(Math.abs(y-controls[0][0])<=1&&Math.abs(h-controls[0][1])<=1,JSON.stringify(controls))
}
const shot=name=>page.screenshot({path:out+'/'+name+'.png'})
try{
 await page.goto(base+out+'/blank.html')
 const fixture=await page.evaluate(async()=>{
  const {IndexedDbHrRepository}=await import('/src/infrastructure/db/indexedDb.ts')
  const {PayrollService}=await import('/src/modules/payroll/payrollService.ts')
  const repo=new IndexedDbHrRepository()
  await repo.initialize()
  const svc=new PayrollService(repo)
  const run=await svc.createRun({period:'2026-09',payDate:'2026-09-25',note:'legacy ledger fixture'})
  const person=(await svc.entries(run.id)).find(e=>e.employeeNumberSnapshot==='E00001')
  const id=person.employmentId
  await svc.saveEntry({...person,calculationInputs:null,overtimePay:0,itemAmounts:{},bonus:0,taxableAllowance:0,nonTaxableAllowance:0,otherEarnings:0,retroPay:0,unpaidDeduction:0})
  await svc.calculate(run.id)
  const backup=await repo.exportDatabase(),d=backup.data
  const target=r=>r.runId===run.id&&r.employmentId===id
  const row=d.payrollEntries.find(target),result=d.payrollResults.find(target)
  const storedRun=d.payrollRuns.find(r=>r.id===run.id)
  // Simulate the historical backup format, without touching a user's DB.
  delete result.appliedItemAmounts
  delete result.calculationEvidence
  delete row.attendanceBasisSnapshot
  Object.assign(storedRun,{status:'PAID',confirmedAt:storedRun.calculatedAt,closedAt:storedRun.calculatedAt,paidAt:storedRun.calculatedAt})
  const month={id:'SEP-'+id,period:run.period,employmentId:id,scheduledHours:160,workedHours:152,paidCreditHours:8,overtimeHours:0,nightHours:0,holidayHours:0,leaveDays:1,absenceHours:0,lateMinutes:0,earlyLeaveMinutes:0,confirmedAt:storedRun.calculatedAt,organizationNameSnapshot:row.organizationNameSnapshot,gradeSnapshot:row.gradeSnapshot,jobSnapshot:row.jobSnapshot}
  const existing=d.attendanceMonthlySummaries.find(r=>r.period===run.period&&r.employmentId===id)
  if(existing)Object.assign(existing,{...month,id:existing.id})
  else d.attendanceMonthlySummaries.push(month)
  for(const [index,key] of ['WS-FLEX-0800','WS-FLEX-1000'].entries())d.attendanceSettings[index+1].workScheduleId=key
  await repo.importDatabase(backup)
  const stored=await svc.payrollTimeRecords(id,run.period)
  if(stored.monthly?.workedHours!==152)throw new Error('monthly index did not return the selected employee')
  const employees=await repo.listEmployees()
  const employee=employees.find(e=>e.employeeNumber==='E00002')
  return {id,runId:run.id,entry:(await svc.entries(run.id)).find(target),result:(await svc.results(run.id)).find(target),employee}
 })
 await page.goto(base)
 await button('급여').click({timeout:45000})
 await page.locator('.payrollRunViewport tr').filter({hasText:'2026-09'}).click()
 await page.getByText('E00001',{exact:true}).first().click()
 const dialog=page.getByRole('dialog',{name:/급여 상세/})
 await dialog.getByText('152시간',{exact:true}).waitFor()
 const detail=await dialog.innerText()
 assert.match(detail,/지급 완료.*합계 일치/)
 assert.match(detail,/160시간/)
 assert.doesNotMatch(detail,/명세서 필수 확인|원천 확인 필요|—시간/)
 await shot('detail')
 const [copy]=await Promise.all([context.waitForEvent('page'),button('급여명세서 보기',dialog).click()])
 await copy.locator('main').waitFor()
 const body=await copy.locator('main').innerText()
 assert.match(body,/2026-09-25/)
 assert.match(body,/E00001/)
 assert.match(body,/총지급액/)
 assert.match(body,/실지급액/)
 assert.doesNotMatch(body,/원천|검토|필수 확인|스냅샷|미리보기|미확정|휴게시간/)
 await copy.screenshot({path:out+'/statement.png',fullPage:true})
 const [file]=await Promise.all([page.waitForEvent('download'),button('명세서 다운로드',dialog).click()])
 await file.saveAs(out+'/statement.html')
 assert.equal(await copy.locator('main').evaluate(el=>el.outerHTML),await page.evaluate(html=>new DOMParser().parseFromString(html,'text/html').querySelector('main').outerHTML,fs.readFileSync(out+'/statement.html','utf8')))
 await copy.close()
 await button('×',dialog).click()
 console.log('PASS paid September indexed ledger, same employee statement preview/download')
 await button('연말정산').click()
 const search=page.getByLabel('검토서류 직원 검색'),save=button('검토 저장')
 await search.fill('does-not-exist')
 await page.getByText('검색된 직원이 없습니다.').waitFor()
 assert(await save.isDisabled())
 await search.press('Escape')
 await page.getByLabel('검토서류 조직').selectOption(fixture.employee.organizationId)
 assert(await save.isDisabled())
 await search.fill(fixture.employee.name)
 await page.getByRole('option',{name:/E00002/}).click()
 await page.getByLabel('소득·세액공제신고서 메모').fill('회귀검토')
 await save.click()
 await page.getByText('검토서류를 저장했습니다.').waitFor()
 await aligned('.yearEndReviewToolbar input,.yearEndReviewToolbar select,.yearEndReviewToolbar>button')
 await shot('yearend')
 await page.evaluate(async()=>{
  const {IndexedDbHrRepository}=await import('/src/infrastructure/db/indexedDb.ts')
  window.repo=new IndexedDbHrRepository()
  await window.repo.initialize()
 })
 const check=await page.evaluate(async({id,runId})=>({
  result:(await window.repo.listPayrollResults(runId)).find(r=>r.employmentId===id),
  entry:(await window.repo.listPayrollEntries(runId)).find(r=>r.employmentId===id),
  targets:(await window.repo.listYearEndTaxCases()).filter(r=>r.documentReview?.some(c=>c.note==='회귀검토')).map(r=>r.employmentId)
 }),{id:fixture.id,runId:fixture.runId})
 assert.deepEqual(check.result,fixture.result)
 assert.deepEqual(check.entry,fixture.entry)
 assert.deepEqual(check.targets,[fixture.employee.employmentId])
 console.log('PASS year-end org/name selection, missing target lock, correct save, unchanged paid results')
 await button('근로소득간이지급명세서').click()
 await button('지급자료 불러오기').waitFor()
 await shot('simplified')
 await aligned('.simplifiedEarnedPanel .compactFormToolbar :is(input,select,button,a)')
 await button('4대보험 신고').click()
 for(const tab of ['자격취득','자격상실']){
  await button(tab).click()
  const home=page.getByRole('link',{name:'건강보험 EDI 홈페이지'})
  assert.equal(await home.getAttribute('href'),'https://edi.nhis.or.kr/')
  assert.equal(await home.evaluate(el=>el.previousElementSibling.textContent.trim()),'저장')
 }
 await shot('insurance')
 await button('급여 설정').click()
 await button('취업규칙').click()
 await page.locator('.policyDocumentCard').first().waitFor()
 assert.equal(await page.getByRole('dialog',{name:'규정 기준 불일치'}).count(),0)
 await shot('rules')
 assert(await page.locator('.ruleValues').first().evaluate(el=>el.scrollWidth<=el.parentElement.clientWidth+2))
 await aligned('.policyRegistryHeader .compactFormToolbar :is(input,button)')
 const [rules]=await Promise.all([page.waitForEvent('download'),button('기준표 Markdown 다운로드').click()])
 await rules.saveAs(out+'/rules.md')
 const md=fs.readFileSync(out+'/rules.md','utf8')
 assert(md.includes('별도 시차근무')&&md.includes('09:00|09:00')&&md.includes('18:00|18:00'))
 assert.deepEqual(external,[])
 assert.deepEqual(errors,[])
 console.log('PASS payroll layout, policy comparison, insurance link order, zero automatic external requests')
} catch(e){
 console.error(errors,external)
 await shot('failure')
 throw e
} finally{
 await browser.close()
 await server.close()
}
