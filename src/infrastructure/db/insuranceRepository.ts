import type {SocialInsuranceProfile,PayrollEntry,PayrollRun,PayrollResult,Employment} from '../../domain/types'
import type {MasterEdit} from '../../domain/masterEdit'
import {insuranceKinds,beforeQualification,resolveInsurance} from '../../modules/payroll/insuranceQualification'
import {STORES} from './config'
import {requestToPromise,transactionDone} from './idbUtils'
export async function editInsurance(db:IDBDatabase,input:MasterEdit){
 const tx=db.transaction([STORES.socialInsuranceProfiles,STORES.employments,STORES.payrollRuns,STORES.payrollEntries,STORES.payrollResults,STORES.auditLogs],'readwrite'),done=transactionDone(tx)
 try{
  const all=<T>(s:string)=>requestToPromise<T[]>(tx.objectStore(s).getAll()),employment=await requestToPromise<Employment|undefined>(tx.objectStore(STORES.employments).get(input.employmentId))
  if(!employment)throw new Error('직원을 찾을 수 없습니다.')
  const profiles=(await all<SocialInsuranceProfile>(STORES.socialInsuranceProfiles)).filter(p=>p.employmentId===employment.id).sort((a,b)=>b.effectiveStartDate.localeCompare(a.effectiveStartDate)),old=profiles[0]
  if(input.expectedInsuranceProfile!==undefined&&JSON.stringify(input.expectedInsuranceProfile)!==JSON.stringify(old??null))throw new Error('보험자격이 다른 화면에서 변경되었습니다. 새로 조회하세요.')
  const next:SocialInsuranceProfile={...(old??{id:'SOC-'+employment.id,employmentId:employment.id,effectiveStartDate:employment.hireDate,effectiveEndDate:null,nationalPensionEligible:false,healthInsuranceEligible:false,employmentInsuranceEligible:false,industrialAccidentInsuranceEligible:false,}),...input.values} as SocialInsuranceProfile
  const requested=input.values.qualifications as SocialInsuranceProfile['qualifications'];if(requested)next.qualifications={...old?.qualifications,...requested}
  const previous=old?resolveInsurance([old],employment.id,old.effectiveStartDate).qualifications:{}
  for(const key of insuranceKinds){const oldQ=old?.qualifications?.[key]??previous[key],newQ=next.qualifications?.[key];if(oldQ&&newQ&&newQ.from>oldQ.from){next.qualificationHistory={...next.qualificationHistory,[key]:[...(next.qualificationHistory?.[key]??[]),beforeQualification(oldQ,newQ.from)]}}}
  if(next.qualifications){for(const key of insuranceKinds){const q=next.qualifications[key];if(!q)continue;if(!['ELIGIBLE','EXCLUDED','UNKNOWN'].includes(q.status)||!/^\d{4}-\d{2}-\d{2}$/.test(q.from)||q.to&&q.to<q.from)throw new Error('보험자격 상태·기간을 확인하세요.');if(q.status==='EXCLUDED'&&!q.reason?.trim())throw new Error('가입 제외 사유가 필요합니다.');next[`${key}Eligible`]=q.status==='ELIGIBLE'}}
  tx.objectStore(STORES.socialInsuranceProfiles).put(next)
  const entries=await all<PayrollEntry>(STORES.payrollEntries),runs=(await all<PayrollRun>(STORES.payrollRuns)).filter(r=>!['CONFIRMED','CLOSED','PAID'].includes(r.status)&&entries.some(e=>e.runId===r.id&&e.employmentId===employment.id)),ids=new Set(runs.map(r=>r.id))
  runs.forEach(r=>tx.objectStore(STORES.payrollRuns).put({...r,status:'DRAFT',validatedAt:null,calculatedAt:null}))
  ;(await all<PayrollResult>(STORES.payrollResults)).filter(r=>ids.has(r.runId)).forEach(r=>tx.objectStore(STORES.payrollResults).delete(r.id))
  tx.objectStore(STORES.auditLogs).put({id:'AUD-'+crypto.randomUUID(),occurredAt:new Date().toISOString(),actor:'HR_ADMIN',action:'EDIT_INSURANCE_QUALIFICATION',entityType:'insurance',entityId:next.id,detail:JSON.stringify({reason:input.reason,before:old,after:next,invalidatedRuns:[...ids],lockedRunsPreserved:true})})
  await done
 }catch(e){try{tx.abort()}catch{}await done.catch(()=>{});throw e}
}
