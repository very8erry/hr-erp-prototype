import type {PayrollEntry,SocialInsuranceProfile,DailyWorker} from '../../domain/types'
export const insuranceKinds=['nationalPension','healthInsurance','employmentInsurance','industrialAccidentInsurance'] as const
export type InsuranceKind=typeof insuranceKinds[number]
export const insuranceNames:Record<InsuranceKind,string>={nationalPension:'국민연금',healthInsurance:'건강보험',employmentInsurance:'고용보험',industrialAccidentInsurance:'산재보험'}
export interface InsuranceQualification {status:'ELIGIBLE'|'EXCLUDED'|'UNKNOWN';from:string;to:string|null;acquiredOn?:string;lostOn?:string;reason:string;payment?:'NORMAL'|'EXEMPT'|'DEFERRED';paymentFrom?:string;paymentTo?:string;paymentReason?:string;acquisitionMonthPayment?:'CHARGE'|'NEXT_MONTH'}
export type InsuranceQualifications=Partial<Record<InsuranceKind,InsuranceQualification>>
export interface QualificationSnapshot {qualifications:InsuranceQualifications;errors:string[];source:string}
const date=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
export function qualificationErrors(q:InsuranceQualification|undefined,kind:InsuranceKind,from:string,to=from):string[]{
 const name=insuranceNames[kind],errors:string[]=[]
 if(!q||!['ELIGIBLE','EXCLUDED'].includes(q.status))return [name+': 자격 미확인']
 if(!date(q.from)||q.to!==null&&!date(q.to)||q.from>from||q.to!==null&&q.to<to)errors.push(name+': 적용기간 미확인·월 중 자격변동')
 if(q.status==='ELIGIBLE'&&['nationalPension','healthInsurance'].includes(kind)&&q.acquiredOn?.slice(0,7)===from.slice(0,7)&&q.acquiredOn.slice(8)!=='01'&&!q.acquisitionMonthPayment)errors.push(name+': 월 중 취득의 취득월 납부·고지 확인 필요')
 if(q.status==='EXCLUDED'&&!q.reason?.trim())errors.push(name+': 가입 제외 사유 필요')
 if(q.status==='ELIGIBLE'&&['nationalPension','healthInsurance'].includes(kind)&&from.slice(8)!=='01'&&q.from===from&&!q.acquiredOn)errors.push(name+': 월 중 입사·자격변동의 취득일과 취득월 납부 확인 필요')
 if(q.acquiredOn&&(!date(q.acquiredOn)||q.status==='ELIGIBLE'&&q.acquiredOn>from)||q.lostOn&&(!date(q.lostOn)||q.status==='ELIGIBLE'&&q.lostOn<=to))errors.push(name+': 취득·상실일과 계산기간 대조 필요')
 if(q.payment&&q.payment!=='NORMAL'){
  if(q.payment==='EXEMPT'&&kind!=='nationalPension'||q.payment==='DEFERRED'&&kind!=='healthInsurance')errors.push(name+': 지원하지 않는 납부예외·유예 조합')
  if(q.status!=='ELIGIBLE'||!q.paymentReason?.trim()||!q.paymentFrom||!date(q.paymentFrom)||!q.paymentTo||!date(q.paymentTo)||q.paymentFrom>from||q.paymentTo<to)errors.push(name+': 예외·유예 승인 사유와 유효기간 필요')
 }
 return errors
}
export function resolveInsurance(profiles:SocialInsuranceProfile[],employmentId:string,from:string,to=from):QualificationSnapshot{
 const active=profiles.filter(p=>p.employmentId===employmentId&&p.effectiveStartDate<=to&&(!p.effectiveEndDate||p.effectiveEndDate>=from)),qualifications:InsuranceQualifications={},errors:string[]=[]
 const profile=active.length===1?active[0]:undefined
 for(const key of insuranceKinds){
  // Explicit legacy true is evidence of an existing qualification. Missing/false has no exclusion reason.
  const candidates=[...(profile?.qualificationHistory?.[key]??[]),...(profile?.qualifications?.[key]?[profile.qualifications[key]!]:[])].filter(q=>q.from<=to&&(!q.to||q.to>=from))
  if(candidates.length>1)errors.push(insuranceNames[key]+': 자격 유효기간 중복')
  const q=candidates.length===1?candidates[0]:profile?.qualifications?.[key]?undefined:(profile?{status:profile[`${key}Eligible`]===true?'ELIGIBLE':'UNKNOWN',from:profile.effectiveStartDate,to:profile.effectiveEndDate,reason:'기존 보험자격 원장',payment:'NORMAL'} as InsuranceQualification:undefined)
  if(q)qualifications[key]=structuredClone(q)
  errors.push(...qualificationErrors(q,key,from,to))
 }
 if(active.length>1)errors.unshift('보험자격 적용기간 중복: 원장 확인 필요')
 return {qualifications,errors,source:JSON.stringify(active.map(p=>({id:p.id,from:p.effectiveStartDate,to:p.effectiveEndDate,qualifications:p.qualifications,history:p.qualificationHistory,legacy:insuranceKinds.map(k=>p[`${k}Eligible`])})).sort((a,b)=>a.id.localeCompare(b.id)))}
}
export function qualificationWindow(entry:Pick<PayrollEntry,'hireDateSnapshot'|'terminationDateSnapshot'>,period:string){return {from:entry.hireDateSnapshot>period+'-01'?entry.hireDateSnapshot:period+'-01',to:entry.terminationDateSnapshot&&entry.terminationDateSnapshot.slice(0,7)===period?entry.terminationDateSnapshot:new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5,7)),0)).toISOString().slice(0,10)}}
export function applyInsurance(entry:PayrollEntry,profiles:SocialInsuranceProfile[],period:string):PayrollEntry{
 const {from,to}=qualificationWindow(entry,period),snapshot=resolveInsurance(profiles,entry.employmentId,from,to)
 return {...entry,insuranceQualificationSnapshot:snapshot,...Object.fromEntries(insuranceKinds.map(k=>[`${k}Eligible`,snapshot.qualifications[k]?.status==='ELIGIBLE']))}
}

export function beforeQualification(q:InsuranceQualification,from:string):InsuranceQualification{const end=new Date(from+'T00:00:00Z');end.setUTCDate(end.getUTCDate()-1);return {...q,to:q.to&&q.to<from?q.to:end.toISOString().slice(0,10)}}
export function dailyQualification(worker:DailyWorker,date:string){const candidates=[...(worker.employmentInsuranceQualificationHistory??[]),...(worker.employmentInsuranceQualification?[worker.employmentInsuranceQualification]:[])].filter(q=>q.from<=date&&(!q.to||q.to>=date));return candidates.length===1?candidates[0]:undefined}

// Only an evidenced exception covering the payroll employment window can suppress collection.
export function insuranceCollection(snapshot:QualificationSnapshot|undefined,kind:InsuranceKind,period:string,from=period+'-01',to=new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5)),0)).toISOString().slice(0,10)){
 const q=snapshot?.qualifications[kind]
 if(!q||qualificationErrors(q,kind,from,to).length)return true
 if((kind==='nationalPension'&&q.payment==='EXEMPT')||(kind==='healthInsurance'&&q.payment==='DEFERRED'))return false
 return !(['nationalPension','healthInsurance'].includes(kind)&&q.acquiredOn?.slice(0,7)===period&&q.acquisitionMonthPayment==='NEXT_MONTH')
}
