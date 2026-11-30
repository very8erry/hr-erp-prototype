import {evaluateFormula} from './itemCalculation'
export const TIME_RULE_VERSION='WT-2026-11-30'
export const timeRuleDefinitions=[
 {key:'weeklyHours',label:'주 소정근로시간',unit:'시간',formula:'일소정근로시간 * 주근무일수',source:'취업규칙 제29조 → 직원의 기간별 근로계약'},
 {key:'ordinaryMonthlyHours',label:'월 통상임금 산정 기준시간',unit:'시간',formula:'계약월환산시간',source:'직원 계약의 환산시간. 통상 주40시간·주휴8시간 예시: round((40 + 8) * 365 / 7 / 12) = 209'},
 {key:'plannedDays',label:'월 근무예정일수',unit:'일',formula:'재직중계약근무일수 - 유급공휴일및회사휴무일수',source:'기간별 계약 근무요일 + 입퇴사일 + 회사 캘린더 (중복 휴일은 1일)'},
 {key:'plannedHours',label:'월 근무예정시간',unit:'시간',formula:'통상계약예정시간 + 단축계약예정시간',source:'근무예정일별 유효 계약시간 합계. 동일 계약이면 예정일수 × 일 소정시간'},
 {key:'actualHours',label:'월 실근로시간',unit:'시간',formula:'실근로시간합계',source:'일별 근태의 workedHours 합계. 연장·휴일 포함, 중첩 야간시간은 다시 더하지 않음'},
 {key:'paidLeaveHours',label:'월 유급휴가시간',unit:'시간',formula:'유급휴가시간합계',source:'일별 휴가시간 중 유급분. 무급·지원금 구간 제외, 주휴·공휴일과 구분'},
] as const
export type TimeRuleKey=typeof timeRuleDefinitions[number]['key']
export function calculateTimeRule(key:TimeRuleKey,variables:Record<string,number>){return evaluateFormula(timeRuleDefinitions.find(r=>r.key===key)!.formula,variables,false)}
export const timeSourceDestinations={
 dailyHours:['직원 관리 · 계약 일 소정시간','근태 · 날짜별 근무예정시간','급여 · 시간수당 원천'],
 weeklyHours:['직원 관리 · 신규등록 기준 비교','근태 · 주 소정근로시간'],
 ordinaryMonthlyHours:['직원 관리 · 계약 환산시간','근태 · 월 통상임금 산정 기준시간','급여 · 통상시급 분모'],
 workDays:['직원 관리 · 근무요일','근태 · 월 근무예정일수'],
 startTime:['직원 관리 · 계약 시업','근태 · 예정시간'],endTime:['직원 관리 · 계약 종업','근태 · 예정시간'],breakMinutes:['직원 관리 · 계약 휴게','근태 · 소정시간'],
 weeklyRestDay:['근태 · 주휴일'],weeklyPaidRestHours:['근태 · 유급주휴','급여 · 월 환산시간 대조'],
 payrollDay:['회사정보 · 지급일','급여 · 지급 일정'],holidayPayRule:['업무일정 · 휴일 지급일 조정'],
 payPeriodDescription:['급여 · 산정기간'],leavePolicy:['근태 · 연차','급여 설정 · 연차'],
} as const
