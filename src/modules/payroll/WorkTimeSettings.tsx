import {TimeBreakdown} from '../attendance/TimeBreakdownPanel'
import {useEffect,useState} from 'react'
import {contractWeeklyDisplay} from '../attendance/attendanceFiles'
import {contractHours} from '../attendance/workContract'
import {timeRuleDefinitions,TIME_RULE_VERSION} from './workTimeRules'
import {registrationRules} from '../core-hr/registrationPolicy'
import type {PayrollService} from './payrollService'
import type {EmployeeView} from '../../domain/types'
import type {PolicyContext} from './policyRegistry'
import {attendanceBasis,type AttendanceBasis} from '../attendance/attendanceBasis'
import {attendanceView} from '../attendance/attendanceView'
import {WorkContractEditor} from '../core-hr/WorkContractEditor'
import {Input} from '../../components/ui/input'
import {Button} from '../../components/ui/button'
import {NativeSelect} from '../../components/ui/native-select'
import {Modal} from '../../components/ui/modal'
import {ScrollTable} from '../../components/ScrollTable'
import {seoulDate} from './companyInfo'
export function WorkTimeSettings({service,employees}:{service:PayrollService;employees:EmployeeView[]}){
 const [ctx,setCtx]=useState<PolicyContext|null>(null),[id,setId]=useState(employees[0]?.employmentId??''),[month,setMonth]=useState(seoulDate().slice(0,7)),[basis,setBasis]=useState<AttendanceBasis|null>(null),[editing,setEditing]=useState(false),[error,setError]=useState('')
 const read=async()=>{
  const [c,rows,daily,ops]=await Promise.all([service.policyContext(),service.attendance(),service.dailyAttendance(),service.operations()]),employee=employees.find(e=>e.employmentId===id)
  if(!employee)return {c,b:null}
  const setting=c.settings.find(s=>s.employmentId===id),schedule=c.schedules.find(s=>s.id===setting?.workScheduleId),row=rows.find(r=>r.employmentId===id&&r.period===month),known=daily.some(r=>r.employmentId===id&&r.workDate.startsWith(month))
  const b=row?attendanceView(row,employee,setting,schedule,daily,ops.calendarEvents).basis!:attendanceBasis(month,employee,setting,schedule,daily,ops.calendarEvents)
  if(!row&&!known){b.actualHoursKnown=false;b.paidLeaveHoursKnown=false}
  return {c,b}
 }
 const load=async()=>{const {c,b}=await read();setCtx(c);setBasis(b);setError('')};useEffect(()=>{let active=true;setBasis(null);void read().then(({c,b})=>{if(active){setCtx(c);setBasis(b);setError('')}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[service,id,month,employees])
 const rules=ctx?registrationRules(ctx.documents,month+'-01'):null,setting=ctx?.settings.find(s=>s.employmentId===id),schedule=ctx?.schedules.find(s=>s.id===setting?.workScheduleId)
 return <section className="panel workTimeSettings"><div className="toolbar"><h3>근로시간 산출기준</h3><label>직원<NativeSelect value={id} onChange={e=>setId(e.target.value)}>{employees.map(e=><option key={e.employmentId} value={e.employmentId}>{e.name} · {e.employeeNumber}</option>)}</NativeSelect></label><label>귀속월<Input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label><Button onClick={()=>setEditing(true)}>근로계약 원천 수정</Button></div>{error&&<p role="alert">{error}</p>}{rules&&<div className="timeRuleBaseline"><span>통상 등록 기준 · 주 소정근로시간 <strong>{rules.values.weeklyHours}시간</strong></span><span>월 통상임금 산정 기준시간 <strong>{rules.values.ordinaryMonthlyHours}시간</strong></span><small>{rules.sources.join(' / ')}</small></div>}<TimeBreakdown basis={basis??undefined} formulas/><ScrollTable><table><thead><tr>{['항목','실행 산출식','원천·적용 기준','선택 월 계산값'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{timeRuleDefinitions.map(r=><tr key={r.key}><td>{r.label}</td><td><code>{r.formula}</code></td><td>{r.key==='actualHours'&&basis?.paidLeaveHoursKnown===false&&basis?.actualHoursKnown!==false?'기존 월 근태의 실근로 합계 · 일별 원천 확인 필요':r.source}</td><td>{(r.key==='paidLeaveHours'&&basis?.paidLeaveHoursKnown===false||r.key==='actualHours'&&basis?.actualHoursKnown===false)?'원천 확인 필요':r.key==='weeklyHours'&&basis?.contracts.length?contractWeeklyDisplay(basis.contracts):basis?.[r.key]??'—'} {r.unit}</td></tr>)}</tbody></table></ScrollTable>{basis?.contracts.map(c=>{const h=contractHours(c),reference=Math.round((h.weeklyHours+c.weeklyPaidRestHours)*365/7/12);return <p key={c.id} className={reference===c.ordinaryMonthlyHours?'timeRuleReference':'attendanceWarning'}>{c.from==='1900-01-01'?'기존 근무일정':c.from+' ~ '+c.to} · 환산 참고식 round(({h.weeklyHours} + {c.weeklyPaidRestHours}) × 365 ÷ 7 ÷ 12) = {reference}시간 · 계약 적용 {c.ordinaryMonthlyHours}시간{reference!==c.ordinaryMonthlyHours?' · 차이 '+(c.ordinaryMonthlyHours-reference)+'시간 · 계약 근거 검토':''}</p>})}<details><summary>산출 근거 · {TIME_RULE_VERSION}</summary><p>위 산출식을 근태 집계와 급여의 근태 스냅샷이 공통 사용합니다. 원천은 계약·캘린더·일별 근태에서 수정합니다. 환산시간과 실제 월 근무시간은 서로 대체하지 않습니다.</p>{basis?.warnings.map((w,i)=><p key={i}>{w}</p>)}</details>{editing&&ctx&&<Modal className="modalBackdrop" onClose={()=>setEditing(false)}><div className="modal wideModal" role="dialog" aria-label="근로시간 원천 계약"><WorkContractEditor setting={setting} schedule={schedule} onSave={async(c,r)=>{await service.saveWorkContract(id,c,r);await load();setEditing(false)}}/><Button onClick={()=>setEditing(false)}>닫기</Button></div></Modal>}</section>
}
