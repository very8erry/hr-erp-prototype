import {useEffect,useState} from 'react'
import {Button} from '../../components/ui/button'
import type {PayrollRow} from './payrollColumns'
import type {PayrollService} from './payrollService'
import {wageStatementAudit} from './wageStatementAudit'
import {wageStatementHtml} from './wageStatementHtml'
import {downloadBlob} from '../attendance/attendanceFiles'
export function WageStatementActions({row,service}:{row:PayrollRow;service:PayrollService}){
 const [name,setName]=useState(''),[error,setError]=useState('')
 useEffect(()=>{let active=true;void service.companyInfo().then(c=>{if(active)setName(c.name)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[service])
 const checks=wageStatementAudit(row),missing=checks.filter(c=>!c.ok)
 return <section className="statementActions" aria-label="급여명세서 확인"><div className="toolbar"><strong>{missing.length?`명세서 ${missing.length}개 항목 검토 필요`:'명세서 필수 기재항목 대조 완료'}</strong><Button disabled={!name} onClick={()=>{const w=window.open('','_blank');if(!w){setError('팝업을 허용하거나 명세서 파일을 다운로드하세요.');return}w.opener=null;w.document.write(wageStatementHtml(row,name));w.document.close()}}>급여명세서 보기</Button><Button disabled={!name} onClick={()=>downloadBlob(new Blob([wageStatementHtml(row,name)],{type:'text/html;charset=utf-8'}),`급여명세서_${row.run.period}_${row.entry.employeeNumberSnapshot}.html`)}>명세서 다운로드</Button></div>{missing.length>0&&<p className="attendanceWarning">{missing.map(c=>c.label).join(' · ')}</p>}{error&&<p role="alert">{error}</p>}</section>
}
