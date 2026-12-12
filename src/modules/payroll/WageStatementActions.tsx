import {useEffect,useState} from 'react'
import {Button} from '../../components/ui/button'
import type {PayrollRow} from './payrollColumns'
import type {PayrollService} from './payrollService'
import {linkedStatement,payrollConclusion,statementPresentation} from './statementPresentation'
import {wageStatementHtml} from './wageStatementHtml'
import {downloadBlob} from '../attendance/attendanceFiles'
export function WageStatementActions({row,service}:{row:PayrollRow;service:PayrollService}){
 const [name,setName]=useState(''),[error,setError]=useState('')
 useEffect(()=>{let active=true;void service.companyInfo().then(c=>{if(active)setName(c.name)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[service])
 const statement=statementPresentation(row)
 const disabled=!name||!linkedStatement(row)
 const preview=statement.issues.length>0||!['CONFIRMED','CLOSED','PAID'].includes(row.run.status)
 return <section className="statementActions" aria-label="급여명세서 확인"><strong>{payrollConclusion(row,statement)}</strong><div className="toolbar"><Button disabled={disabled} onClick={()=>{const w=window.open('','_blank');if(!w){setError('팝업을 허용하거나 명세서 파일을 다운로드하세요.');return}w.opener=null;w.document.write(wageStatementHtml(row,name));w.document.close()}}>급여명세서 보기</Button><Button disabled={disabled} onClick={()=>downloadBlob(new Blob([wageStatementHtml(row,name)],{type:'text/html;charset=utf-8'}),`급여명세서_${preview?'미리보기_':''}${row.run.period}_${row.entry.employeeNumberSnapshot}.html`)}>{preview?'미리보기 다운로드':'명세서 다운로드'}</Button></div>{error&&<p role="alert">{error}</p>}</section>
}
