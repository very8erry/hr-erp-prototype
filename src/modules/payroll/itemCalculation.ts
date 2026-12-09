import {decimal,plus,minus,times,divide,compare,floorDecimal,ceilDecimal,roundDecimal,numberDecimal,type Decimal} from '../../domain/decimal'
import type {PayrollItemMaster} from '../../domain/types'
import {activeParameter,validateParameter} from './payrollParameters'
export const formulaVariables=['휴무추가시간','통상시급','통상임금월액','월소정시간','근태연동','연장시간','야간시간','휴일시간','휴일초과시간','연장가산율','야간가산율','휴일가산율','휴일초과가산율','휴직요양산정','간이세액표세액','기존금액','항목금액','월기준급여','일할비율','휴직차감비율','과세수당','비과세수당','연장수당','상여','소급금','기타지급','무급공제','기타공제','연금보수','건보보수','고용보수','수기소득세','총지급액','건강보험료','소득세','연금요율','건보전체요율','요양비율','고용요율','지방세율','연금하한','연금상한','건보최저','건보최고','건보총보험료','회사건보고지액','회사고용보수'] as const
export function standardFormula(code:string):string{
 const formulas:Record<string,string>={P123:'round(근태연동 * 통상시급 * 휴무추가시간 + (1 - 근태연동) * 항목금액)',P101:'round(월기준급여 * max(0, 일할비율 - 휴직차감비율))',P138:'과세수당',P139:'비과세수당',P120:'round(근태연동 * 통상시급 * 연장시간 * 연장가산율 + (1 - 근태연동) * 연장수당)',P121:'round(근태연동 * 통상시급 * 야간시간 * 야간가산율 + (1 - 근태연동) * 항목금액)',P122:'round(근태연동 * 통상시급 * (휴일시간 * 휴일가산율 + 휴일초과시간 * 휴일초과가산율) + (1 - 근태연동) * 항목금액)',P130:'상여',P132:'소급금',P133:'기타지급',P140:'무급공제',T101:'간이세액표세액',T102:'floor10(소득세 * 지방세율)',T103:'floor10(min(연금상한, max(연금하한, floor(연금보수 / 1000) * 1000)) * 연금요율)',T104:'floor10(min(건보최고, max(건보최저, floor10(건보보수 * 건보전체요율))) / 2)',T105:'floor10((1 - 휴직요양산정) * floor10(건보총보험료 * 요양비율) / 2 + 휴직요양산정 * 건강보험료 * 요양비율)',T106:'floor10(max(0, 회사고용보수) * 고용요율)',T107:'round(기타공제)'}
 return formulas[code]??'항목금액'
}
// Restricted arithmetic grammar: no eval, properties, statements, or executable JavaScript.
export function evaluateFormula(formula:string,values:Record<string,number>,roundResult=true):number{
 if(!formula.trim()||formula.length>500)throw new Error('산출식은 1~500자로 입력하세요.')
 const tokens=formula.match(/\d+(?:\.\d+)?|[A-Za-z_가-힣][A-Za-z_가-힣0-9]*|[()+\-*/,]|\S/g)??[];let index=0
 const functions:Record<string,(...args:Decimal[])=>Decimal>={min:(...args)=>args.reduce((a,b)=>compare(a,b)<=0n?a:b),max:(...args)=>args.reduce((a,b)=>compare(a,b)>=0n?a:b),round:roundDecimal,floor:floorDecimal,ceil:ceilDecimal,floor10:n=>times(floorDecimal(divide(n,decimal(10))),decimal(10))}
 const atom=():Decimal=>{
  const token=tokens[index++];if(token==='+'||token==='-')return times(decimal(token==='-'?-1:1),atom())
  if(token==='('){const n=expression();if(tokens[index++]!==')')throw new Error('산출식 괄호를 확인하세요.');return n}
  if(/^\d/.test(token??''))return decimal(token)
  if(token&&Object.hasOwn(functions,token)&&tokens[index]==='('){index++;const args=[expression()];while(tokens[index]===','){index++;args.push(expression())}if(tokens[index++]!==')'||(!['min','max'].includes(token)&&args.length!==1))throw new Error('함수 인수를 확인하세요.');return functions[token](...args)}
  if(token&&Object.hasOwn(values,token))return decimal(values[token])
  throw new Error(`사용할 수 없는 산출식 항목: ${token??'빈 값'}`)
 }
 const product=():Decimal=>{let n=atom();while(tokens[index]==='*'||tokens[index]==='/'){const op=tokens[index++],rhs=atom();if(op==='/'&&rhs.n===0n)throw new Error('산출식에서 0으로 나눌 수 없습니다.');n=op==='*'?times(n,rhs):divide(n,rhs)}return n}
 const expression=():Decimal=>{let n=product();while(tokens[index]==='+'||tokens[index]==='-'){const op=tokens[index++],rhs=product();n=op==='+'?plus(n,rhs):minus(n,rhs)}return n}
 const exact=expression(),result=numberDecimal(roundResult?roundDecimal(exact):exact);if(index!==tokens.length||!Number.isFinite(result)||result<0)throw new Error('산출 결과는 0 이상의 유한한 금액이어야 합니다.');return result
}
export const workMultiplierDefaults={P120:1.5,P121:0.5,P122:1.5} as const
export const holidayExtraDefault=0.5
export function workMultipliers(items:PayrollItemMaster[],period='2026-01'){
 const get=(code:keyof typeof workMultiplierDefaults)=>items.find(i=>i.code===code)?.workMultiplier??workMultiplierDefaults[code];
 return {연장가산율:activeParameter(items,'overtime',period)?.value??get('P120'),야간가산율:activeParameter(items,'night',period)?.value??get('P121'),휴일가산율:activeParameter(items,'holiday',period)?.value??get('P122'),휴일초과가산율:activeParameter(items,'holidayExtra',period)?.value??items.find(i=>i.code==='P122')?.holidayExtraMultiplier??holidayExtraDefault}
}
export function allowsCommonFixed(item:PayrollItemMaster){return item.category==='EARNING'&&!['P120','P121','P122','P123','P140'].includes(item.code)}
export function validateItemCalculation(item:PayrollItemMaster){
 (item.parameters??[]).forEach(validateParameter)
 const min=workMultiplierDefaults[item.code as keyof typeof workMultiplierDefaults];
 if(item.workMultiplier!==undefined&&(min===undefined||!Number.isFinite(item.workMultiplier)||item.workMultiplier<min))throw new Error('기본 배율 이상의 값을 입력하세요.');
 if(item.holidayExtraMultiplier!==undefined&&(item.code!=='P122'||!Number.isFinite(item.holidayExtraMultiplier)||item.holidayExtraMultiplier<holidayExtraDefault))throw new Error('휴일 초과 추가배율은 0.5 이상입니다.');
 if(item.calculationMode&&!['DEFAULT','FORMULA','MANUAL'].includes(item.calculationMode))throw new Error(`${item.name}: 적용 방식을 확인하세요.`)
 if(item.calculationMode==='MANUAL'&&(!Number.isFinite(item.manualAmount)||item.manualAmount!<0))throw new Error(`${item.name}: 공통 고정금액은 0 이상이어야 합니다.`)
 if(item.fixedEligibility&&(!allowsCommonFixed(item)||!item.fixedEligibility.employmentIds.length||!item.fixedEligibility.condition.trim()))throw new Error('공통 고정금액의 항목·지급 대상·지급 요건을 확인하세요.')
 if(item.effectiveFrom&&!/^\d{4}-\d{2}-01$/.test(item.effectiveFrom))throw new Error('급여항목 적용일은 귀속월 1일로 지정하세요.')
 if(item.ordinaryWage&&item.formula&&/통상시급|통상임금월액/.test(item.formula))throw new Error('통상임금 항목은 자신의 통상시급을 참조할 수 없습니다.');
 if(item.calculationMode==='FORMULA')evaluateFormula(item.formula??'',Object.fromEntries(formulaVariables.map(v=>[v,100])))
}
export function configuredAmount(item:PayrollItemMaster|undefined,base:number,values:Record<string,number>,employee?:{id:string;explicitAmount?:number}):number{
 if(item?.calculationMode==='MANUAL'){
  if(employee?.explicitAmount!==undefined)return Math.round(employee.explicitAmount)
  if(item.fixedEligibility&&!item.fixedEligibility.employmentIds.includes(employee?.id??''))return base
  return Math.round(item.manualAmount??0)
 }
 if(item?.calculationMode==='FORMULA')return evaluateFormula(item.formula??'',{...values,기존금액:base})
 if(item)return evaluateFormula(standardFormula(item.code),{...values,기존금액:base})
 return base
}

// Record only the values used by the executed expression. Never recompute a historical result for display.
export function calculationEvidence(item:PayrollItemMaster|undefined,code:string,base:number,values:Record<string,number>,employee:{id:string;explicitAmount?:number},amount:number){
 const manual=item?.calculationMode==='MANUAL',individual=manual&&employee.explicitAmount!==undefined,excluded=manual&&!individual&&item.fixedEligibility&&!item.fixedEligibility.employmentIds.includes(employee.id)
 const formula=individual?'직원별입력금액':excluded||!item?'기존금액':manual?'공통고정금액':item.calculationMode==='FORMULA'?item.formula??'':standardFormula(code)
 const available={...values,기존금액:base,직원별입력금액:employee.explicitAmount??0,공통고정금액:item?.manualAmount??0}
 const tokens:string[]=formula.match(/[A-Za-z_가-힣][A-Za-z_가-힣0-9]*/g)??[]
 const variables=Object.fromEntries(Object.entries(available).filter(([key])=>tokens.includes(key)))
 return {code,name:item?.name??code,formula,variables,amount,source:individual?'직원별 입력':excluded?'공통 지급 대상 제외':manual?'급여 설정 · 공통 고정금액':!item?'기존 급여 입력':'급여 설정 · '+(item.calculationMode==='FORMULA'?'사용자 산출식':'기본 산출식')}
}
