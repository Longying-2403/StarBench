// Keep decimal text intact, including explicit +, - and leading zeroes.
export function formatObservation(source:number,path:string,key:string,value:string,marked:boolean){
  if(!/^[+-]?\d+$/.test(value)||!Number.isSafeInteger(Number(value)))throw Error('Invalid observed integer')
  const sign=Number(value)===0?'zero':value.startsWith('-')?'negative':'positive'
  return JSON.stringify({file:path,message:source,field:key,value,...(marked?{sign}:{})})
}
