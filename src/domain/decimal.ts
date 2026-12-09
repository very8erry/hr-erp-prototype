/** Decimal inputs and intermediate arithmetic stay rational until an explicit won rule is applied. */
export type Decimal={n:bigint;d:bigint}
const gcd=(a:bigint,b:bigint):bigint=>{a=a<0n?-a:a;while(b){const r=a%b;a=b;b=r}return a||1n}
const ratio=(n:bigint,d=1n):Decimal=>{if(!d)throw new Error('0으로 나눌 수 없습니다.');if(d<0n){n=-n;d=-d}const g=gcd(n,d);return {n:n/g,d:d/g}}
export function decimal(value:number|string):Decimal{const s=String(value);if(!Number.isFinite(Number(s)))throw new Error('유한한 숫자가 필요합니다.');const [mantissa,exp='0']=s.toLowerCase().split('e'),places=(mantissa.split('.')[1]??'').length-Number(exp),n=BigInt(mantissa.replace('.',''));return places<0?ratio(n*10n**BigInt(-places)):ratio(n,10n**BigInt(places))}
export const plus=(a:Decimal,b:Decimal)=>ratio(a.n*b.d+b.n*a.d,a.d*b.d)
export const minus=(a:Decimal,b:Decimal)=>ratio(a.n*b.d-b.n*a.d,a.d*b.d)
export const times=(a:Decimal,b:Decimal)=>ratio(a.n*b.n,a.d*b.d)
export const divide=(a:Decimal,b:Decimal)=>ratio(a.n*b.d,a.d*b.n)
export const compare=(a:Decimal,b:Decimal)=>a.n*b.d-b.n*a.d
export const floorDecimal=(a:Decimal)=>ratio(a.n/a.d-(a.n<0n&&a.n%a.d!==0n?1n:0n))
export const ceilDecimal=(a:Decimal)=>ratio(-floorDecimal(ratio(-a.n,a.d)).n)
export const roundDecimal=(a:Decimal)=>floorDecimal(plus(a,ratio(1n,2n)))
export const numberDecimal=(a:Decimal)=>Number(a.n)/Number(a.d)
export function truncateProduct(values:number[],unit=10){return numberDecimal(times(floorDecimal(divide(values.map(decimal).reduce(times,decimal(1)),decimal(unit))),decimal(unit)))}
