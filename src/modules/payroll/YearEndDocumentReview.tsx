import {useEffect,useMemo,useState} from 'react'
import {Paperclip} from 'lucide-react'
import {Button} from '../../components/ui/button'
import {Input} from '../../components/ui/input'
import {Textarea} from '../../components/ui/textarea'
import {NativeSelect} from '../../components/ui/native-select'
import {ScrollTable} from '../../components/ScrollTable'
import {storeFile} from '../../domain/attachments'
import type {EmployeeView,YearEndTaxCase} from '../../domain/types'
import type {PayrollService} from './payrollService'
import {defaultYearEndRequirements,validateDocumentReview,type YearEndRequirement,type YearEndDocumentCheck} from './yearEndDocuments'
export function YearEndDocumentReview({service,employees,rows,onSaved}:{service:PayrollService;employees:EmployeeView[];rows:YearEndTaxCase[];onSaved:()=>Promise<void>}){
 const [yearText,setYear]=useState(String(new Date().getFullYear())),[employee,setEmployee]=useState(employees[0]?.employmentId??''),[query,setQuery]=useState(''),[organization,setOrganization]=useState(''),[searching,setSearching]=useState(false)
 const [requirements,setRequirements]=useState<YearEndRequirement[]>(defaultYearEndRequirements),[checks,setChecks]=useState<YearEndDocumentCheck[]>([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[dirty,setDirty]=useState(false)
 const year=Number(yearText)
 const row=rows.find(r=>r.taxYear===year&&r.employmentId===employee),locked=row?.status==='CONFIRMED'||!employees.some(e=>e.employmentId===employee)||!Number.isInteger(year)||year<1900||year>2100
 const people=useMemo(()=>employees.filter(e=>(!organization||e.organizationId===organization)&&(!query||`${e.name} ${e.employeeNumber}`.toLowerCase().includes(query.toLowerCase()))),[employees,organization,query])
 const organizations=[...new Map(employees.map(e=>[e.organizationId,e.organizationName])).entries()]
 const selected=employees.find(e=>e.employmentId===employee)
 useEffect(()=>{void service.companyInfo().then(c=>setRequirements(c.yearEndRequirements??defaultYearEndRequirements)).catch(e=>setMessage(e.message))},[service])
 useEffect(()=>{setChecks(structuredClone(row?.documentReview??[]));setDirty(false)},[row,employee,year])
 const changeTarget=(fn:()=>void)=>{if(busy||dirty&&!window.confirm('저장하지 않은 검토 내용을 버리고 조회 대상을 변경하시겠습니까?'))return;fn();setMessage('');setDirty(false)}
 const choose=(person:EmployeeView)=>{
  const select=()=>{setEmployee(person.employmentId);setQuery(person.name);setSearching(false)}
  if(person.employmentId===employee)select()
  else changeTarget(select)
 }
 const search=(value:string)=>{
  const clear=()=>{setEmployee('');setQuery(value);setSearching(true)}
  if(employee)changeTarget(clear)
  else clear()
 }
 const get=(id:string):YearEndDocumentCheck=>checks.find(c=>c.requirementId===id)??{requirementId:id,status:'미제출',note:'',reviewer:'',reviewedAt:'',files:[]}
 const update=(id:string,p:Partial<YearEndDocumentCheck>)=>{setDirty(true);setChecks(v=>[...v.filter(c=>c.requirementId!==id),{...get(id),...p}])}
 const save=async()=>{if(busy||locked)return;setBusy(true);try{validateDocumentReview(checks);const r:YearEndTaxCase=row??{id:`YET-${employee}-${year}`,employmentId:employee,taxYear:year,grossPay:0,incomeTaxWithheld:0,localTaxWithheld:0,basicDeductionCount:1,childCount:0,status:'DRAFT',estimatedFinalTax:null,settlementAmount:null,ruleVersion:'MANUAL-REVIEW'};await service.saveYearEnd([{...r,documentReview:checks}],'연말정산 검토서류 확인');await onSaved();setDirty(false);setMessage('검토서류를 저장했습니다.')}catch(e){setMessage((e as Error).message)}finally{setBusy(false)}}
 return <section className="panel yearEndReview"><h3>연말정산 서류 검토</h3><div className="yearEndReviewToolbar">
 <label>귀속연도<Input aria-label="검토서류 귀속연도" type="number" min="1900" max="2100" disabled={busy} value={yearText} onChange={e=>changeTarget(()=>setYear(e.target.value))}/></label>
 <label>조직<NativeSelect aria-label="검토서류 조직" disabled={busy} value={organization} onChange={e=>changeTarget(()=>{setOrganization(e.target.value);setQuery('');setEmployee('');setSearching(false)})}><option value="">전체 조직</option>{organizations.map(([id,name])=><option key={id} value={id}>{name}</option>)}</NativeSelect></label>
 <div className="reviewEmployeeSearch" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setSearching(false)}} onKeyDown={e=>{if(e.key==='Escape')setSearching(false)}}>
  <label>직원 검색<Input aria-label="검토서류 직원 검색" role="combobox" aria-expanded={searching} aria-controls="year-end-employee-results" autoComplete="off" disabled={busy} placeholder="이름 / 사번 검색" value={query}
   onFocus={()=>setSearching(true)} onClick={()=>setSearching(true)}
   onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&people.length===1){e.preventDefault();choose(people[0])}}}
   onChange={e=>search(e.target.value)}/></label>
  {searching&&<div id="year-end-employee-results" className="reviewSearchResults" role="listbox" aria-label="검색된 직원">
    {people.length?people.slice(0,20).map(e=><Button variant="ghost" role="option" aria-selected={employee===e.employmentId} key={e.employmentId} onMouseDown={event=>event.preventDefault()} onClick={()=>choose(e)}>
      {e.name} · {e.employeeNumber}<small>{e.organizationName}</small>
    </Button>):<p>검색된 직원이 없습니다.</p>}
  </div>}
 </div>
 <Button disabled={busy||locked} onClick={()=>void save()}>검토 저장</Button></div>
 <div className="reviewSummary"><strong>{selected?`${selected.name} · ${selected.employeeNumber} · ${selected.organizationName}`:'직원을 검색해 선택하세요.'}</strong><span>검토완료 {checks.filter(c=>c.status==='검토완료').length} · 보완 {checks.filter(c=>c.status==='보완요청').length} · 미제출 {requirements.filter(r=>get(r.id).status==='미제출').length}</span></div>
 {message&&<p role="status">{message}</p>}<ScrollTable><table className="yearEndReviewTable"><thead><tr><th>서류·검토 항목</th><th>적용 대상·확인사항</th><th>상태</th><th>검토자·일자</th><th>보완·검토 메모</th><th>첨부</th></tr></thead><tbody>{requirements.map(r=>{const c=get(r.id);return <tr key={r.id}><td>{r.title}{r.required?' · 공통':''}</td><td>{r.condition}</td><td><NativeSelect aria-label={r.title+' 상태'} disabled={locked||busy} value={c.status} onChange={e=>update(r.id,{status:e.target.value as YearEndDocumentCheck['status']})}>{['미제출','수령','보완요청','검토완료','해당없음'].map(s=><option key={s}>{s}</option>)}</NativeSelect></td><td><div className="reviewerFields"><Input disabled={locked||busy} placeholder="검토자" aria-label={r.title+' 검토자'} value={c.reviewer} onChange={e=>update(r.id,{reviewer:e.target.value})}/><Input disabled={locked||busy} aria-label={r.title+' 검토일'} type="date" value={c.reviewedAt} onChange={e=>update(r.id,{reviewedAt:e.target.value})}/></div></td><td><Textarea rows={2} aria-label={r.title+' 메모'} disabled={locked||busy} value={c.note} onChange={e=>update(r.id,{note:e.target.value})}/></td><td><label className="reviewAttachment"><Paperclip size={14}/>파일 첨부<input hidden disabled={locked||busy} type="file" aria-label={r.title+' 첨부'} onChange={e=>{const f=e.target.files?.[0];e.currentTarget.value='';if(f){setBusy(true);void storeFile(f).then(file=>update(r.id,{files:[...c.files,file]})).catch(e=>setMessage(e.message)).finally(()=>setBusy(false))}}}/></label>{c.files.map(f=><div className="reviewFile" key={f.id}><a href={f.dataUrl} download={f.name}>{f.name}</a>{!locked&&<Button variant="outline" disabled={busy} onClick={()=>{if(window.confirm(`${f.name} 첨부를 삭제하시겠습니까?`))update(r.id,{files:c.files.filter(x=>x.id!==f.id)})}}>제거</Button>}</div>)}</td></tr>})}</tbody></table></ScrollTable>
 <details className="yearEndRequirements"><summary>추가 요청 서류 설정</summary>{requirements.map((r,i)=><div className="formGrid" key={r.id}><Input aria-label="요구 서류명" value={r.title} onChange={e=>setRequirements(requirements.map((x,j)=>j===i?{...x,title:e.target.value}:x))}/><Input aria-label="요구 조건" value={r.condition} onChange={e=>setRequirements(requirements.map((x,j)=>j===i?{...x,condition:e.target.value}:x))}/></div>)}<div className="toolbar"><Button variant="outline" onClick={()=>setRequirements([...requirements,{id:crypto.randomUUID(),title:'추가 요청서류',condition:'',required:false}])}>요청 항목 추가</Button><Button onClick={()=>void service.companyInfo().then(c=>service.saveCompanyInfo({...c,yearEndRequirements:requirements})).then(()=>setMessage('요구사항을 저장했습니다.')).catch(e=>setMessage(e.message))}>요구사항 저장</Button><a href="https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7706&mi=2305" target="_blank" rel="noreferrer">국세청 제출자료 안내</a></div></details></section>
}
