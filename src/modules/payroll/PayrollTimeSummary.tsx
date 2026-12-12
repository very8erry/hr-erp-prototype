import {useEffect,useState} from 'react'
import type {PayrollRow} from './payrollColumns'
import type {PayrollService} from './payrollService'
import {TimeBreakdown} from '../attendance/TimeBreakdownPanel'
import {recordedBreakHours} from '../attendance/timeBreakdown'

type Records=Awaited<ReturnType<PayrollService['payrollTimeRecords']>>
type Metric=[string,number|undefined]
function TimeValues({values}:{values:Metric[]}){
 return <dl className="timeActualGrid">{values.filter(([,v])=>Number.isFinite(v)).map(([label,value])=>
  <div key={label}><dt>{label}</dt><dd>{value?.toLocaleString('ko-KR')}시간</dd></div>
 )}</dl>
}

// Never substitute current contract terms or planned breaks for missing time records.
export function PayrollTimeSummary({row,service}:{row:PayrollRow;service:PayrollService}){
 const {entry,run}=row,basis=entry.attendanceBasisSnapshot,inputs=entry.calculationInputs
 const key=entry.employmentId+'|'+run.period
 const complete=!!basis?.contracts?.length&&[basis.actualHours,basis.plannedHours,basis.paidLeaveHours,basis.recordedBreakHours].every(Number.isFinite)&&basis.breakSourceState==='COMPLETE'&&basis.actualHoursKnown!==false&&basis.paidLeaveHoursKnown!==false
 const [loaded,setLoaded]=useState<{key:string;records?:Records;error?:string}>()
 useEffect(()=>{
  if(complete)return
  let active=true
  void service.payrollTimeRecords(entry.employmentId,run.period).then(records=>{
   if(active)setLoaded({key,records})
  }).catch(e=>{if(active)setLoaded({key,error:e.message})})
  return()=>{active=false}
 },[key,entry.employmentId,run.period,complete,service])
 if(complete)return <TimeBreakdown basis={basis}/>

 const snapshot:Metric[]=[
  ['통상임금 산정 기준',inputs?.ordinaryMonthlyHours??entry.ordinaryMonthlyHoursSnapshot??basis?.ordinaryMonthlyHours],
  ['월 예정근로',basis?.plannedHours],
  ['월 실근로',basis?.actualHoursKnown!==false&&!basis?.missingDates?.length?basis?.actualHours:undefined],
  ['월 유급휴가',basis?.paidLeaveHoursKnown!==false&&!basis?.missingDates?.length?basis?.paidLeaveHours:undefined],
  ['연장근로',inputs?.overtimeHours],['야간근로',inputs?.nightHours],['휴일근로',inputs?.holidayHours],
  ['휴일 8시간 초과',inputs?.holidayOvertimeHours]
 ]
 const source=loaded?.key===key?loaded:undefined
 const m=source?.records?.monthly,days=source?.records?.days??[]
 const dailyHours=days.reduce((sum,d)=>sum+d.workedHours,0)
 const rests=days.map(recordedBreakHours)
 const match=days.length>0&&(!m||Math.abs(dailyHours-m.workedHours)<.01)
 const rest=match&&rests.every(v=>v!==null)?rests.reduce<number>((s,v)=>s+(v??0),0):undefined
 const different=m&&entry.attendanceRevision!==undefined&&entry.attendanceRevision!==(m.revision??0)
 const ledger:Metric[]=[
  [m?.basis?'월 예정근로':'월 원장 소정시간',m?.basis?.plannedHours??m?.scheduledHours],
  [m?'월 실근로':'기록일 실근로',m?.workedHours??dailyHours],
  ['연장근로',m?.overtimeHours],['야간근로',m?.nightHours],['휴일근로',m?.holidayHours],
  ['월 유급휴가',m?.basis?.paidLeaveHoursKnown===false?undefined:m?.basis?.paidLeaveHours],
  ['유급 인정',m?.paidCreditHours],['무급 미달',m?.unpaidHours],
  ['기록된 휴게',m?.basis?.breakSourceState==='COMPLETE'?m.basis.recordedBreakHours:rest]
 ]
 return <section className="timeBreakdown" aria-label="저장 근태시간">
  {snapshot.some(([,v])=>Number.isFinite(v))&&<><h4>급여 입력에 저장된 시간</h4><TimeValues values={snapshot}/></>}
  {!source?<p>근태 조회 중…</p>:source.error?<p role="alert">{source.error}</p>:m||days.length?<><h4>{run.period} 근태 원장 · 참고{different?' (계산 이후 변경됨)':''}</h4>
   <TimeValues values={ledger}/>
   {!m&&<small>일별 기록 {days.length}건의 합계입니다.</small>}
   {ledger.at(-1)?.[1]===undefined&&<small>{days.length?'일별 기록과 월 원장이 일치하지 않아 휴게시간을 제외했습니다.':'일별 휴게 기록이 없습니다.'}</small>}
  </>:<p>해당 월의 근태 기록이 없습니다.</p>}
 </section>
}
