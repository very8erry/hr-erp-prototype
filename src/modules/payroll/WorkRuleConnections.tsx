import type {PolicyDocument} from '../operations/operations'
import type {PolicyContext} from './policyRegistry'
import {workMultipliers} from './itemCalculation'
import {ScrollTable} from '../../components/ScrollTable'
export function workRuleClauses(contents:string){
 const starts=[...contents.matchAll(/제(\d+)조\([^)]+\)/g)]
 return starts.map((m,i)=>({number:Number(m[1]),title:m[0],body:contents.slice(m.index!+m[0].length,starts[i+1]?.index??contents.length).trim().replace(/(?:법정·기본|회사보호|300인\+ IT)\s*$/,'').trim()}))
}
export function WorkRuleConnections({document,context,date}:{document:PolicyDocument;context:PolicyContext;date:string}){
 const clauses=workRuleClauses(document.contents),rates=workMultipliers(context.items,date.slice(0,7))
 const mappings:[number[],string,string][]=[
  [[29,30,31],'직원 계약 → 근태 예정일·예정시간 → 급여 통상시급','위 기준값 대조표에서 계약값·근무요일·휴게·주휴를 비교. 단축계약은 날짜별 별도 적용'],
  [[35],'일별 실근로 기록 → 월 근태 → 급여 입력 스냅샷','근태 변경 후 재합산·계산·검증. 과거 확정·지급 결과는 보존'],
  [[37,38,39],'근태 연차원장·사용촉진 → 유급휴가시간','원문에 없는 회계연도 비례·개별 잔여일수는 연차 설정·원장에서 확인'],
  [[42,43,44,46,47,48,49],'직원별 휴직·단축 계약 → 일별 근태 → 급여 지급비율','원문에 없는 개별 단축시간·월 환산시간·회사 지급비율은 개별 계약과 휴직 원천에서 확인'],
  [[50,51,53],'급여 설정 → 지급항목·일할 계산·연장/야간/휴일 수당',`적용 배율: 연장 ${rates.연장가산율} / 야간 ${rates.야간가산율} / 휴일 ${rates.휴일가산율} / 휴일초과 추가 ${rates.휴일초과가산율}. 제53조에는 수치가 없어 급여 산출기준의 검토·승인된 배율 사용`],
 ]
 return <section className="workRuleClauseMap"><h4>원문 조항과 업무 연결</h4><ScrollTable><table><thead><tr>{['취업규칙 조항','원문 확인','연결 업무','개별 적용·차이 검토'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{mappings.map(([numbers,target,review])=>{const selected=clauses.filter(c=>numbers.includes(c.number));return <tr key={numbers[0]}><td>{selected.map(c=>c.title).join(' · ')||'해당 원문 미확인'}</td><td>{selected.map(c=><details key={c.number}><summary>{c.title}</summary><p style={{whiteSpace:'normal',maxWidth:560}}>{c.body}</p></details>)}</td><td>{target}</td><td>{review}</td></tr>})}<tr><td>일용직 적용 범위</td><td>일용직의 개별 일급 환산시간은 원문에서 확인되지 않음</td><td>일용직 계약 일급 → 실제 근무시간 → 근무수당·신고자료</td><td>기존 일급 ÷ 8시간 × 실근로시간 유지. 통상 월급제 209시간으로 변경하지 않음. 계약 기준 확인 필요</td></tr></tbody></table></ScrollTable></section>
}
