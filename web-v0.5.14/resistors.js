// Pure local calculations. A marking is not a measurement or evidence of tolerance.
const e96=[100,102,105,107,110,113,115,118,121,124,127,130,133,137,140,143,147,150,154,158,162,165,169,174,178,182,187,191,196,200,205,210,215,221,226,232,237,243,249,255,261,267,274,280,287,294,301,309,316,324,332,340,348,357,365,374,383,392,402,412,422,432,442,453,464,475,487,499,511,523,536,549,562,576,590,604,619,634,649,665,681,698,715,732,750,768,787,806,825,845,866,887,909,931,953,976];
const multipliers=Object.freeze({Z:.001,Y:.01,R:.01,X:.1,S:.1,A:1,B:10,C:100,D:1000,E:10000,F:100000,G:1000000,H:10000000});
export function decodeResistor(marking){
 const code=String(marking??'').trim().toUpperCase();
 if(/^0{1,4}$/.test(code))return {ohms:0,format:'Jumper'};
 if(/^\d{3,4}$/.test(code))return {ohms:Number(code.slice(0,-1))*10**Number(code.at(-1)),format:code.length+' dígitos'};
 if(/^\d{0,3}R\d{1,4}$/.test(code))return {ohms:Number(code.replace('R','.')),format:'Notação decimal R'};
 if(/^\d{1,2}L\d{1,2}$/.test(code))return {ohms:Number(code.replace('L','.'))/1000,format:'Notação decimal L (mΩ)'};
 if(/^\d{2}[A-Z]$/.test(code)){
  const value=e96[Number(code.slice(0,2))-1],factor=multipliers[code[2]];
  if(value&&factor)return {ohms:value*factor,format:'EIA-96'};
 }
 return null;
}
export function parseNumber(value){
 const s=String(value??'').trim().replace(',','.');
 if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s))return NaN;
 return Number(s);
}
export function calculateResistors(mode,voltage,upper,lower){
 const [v,r1,r2]=[voltage,upper,lower].map(parseNumber);
 if(![v,r1,r2].every(Number.isFinite)||r1<0||r2<=0||!['divider','feedback'].includes(mode))return null;
 // Use ratios to avoid overflow when resistances share a large scale.
 const ratio=r1/r2;
 const result=mode==='divider'?v/(1+ratio):v*(1+ratio);
 return Number.isFinite(result)?result:null;
}
export function formatResistance(n){
 if(!Number.isFinite(n))return '—';
 const [factor,unit]=n>=1e6?[1e6,'MΩ']:n>=1000?[1000,'kΩ']:n>0&&n<1?[.001,'mΩ']:[1,'Ω'];
 return (n/factor).toLocaleString('pt-BR',{maximumSignificantDigits:10})+' '+unit;
}
