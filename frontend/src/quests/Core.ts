// Content definitions are data. Text entered by the player is never executed.
export type Deck=Record<number,Task[]>
export type Task={
  kind:'pick'|'order'|'match'|'number'|'write'|'grid'|'tune'|'slots'
  prompt:string,hint:string,answers:string[],options?:string[],fields?:string[],template?:string,
  groups?:string[][],pattern?:string[],bounds?:[number,number]
}
export const pick=(prompt:string,correct:string[],wrong:string[],hint:string):Task=>
  ({kind:'pick',prompt,answers:correct,options:[...correct,...wrong],hint})
export const order=(prompt:string,answers:string[],hint:string):Task=>({kind:'order',prompt,answers,options:answers,hint})
export const match=(prompt:string,pairs:[string,string][],hint:string):Task=>{
  const answers=pairs.map(p=>p[1])
  return {kind:'match',prompt,fields:pairs.map(p=>p[0]),answers,options:answers,hint}
}
export const number=(prompt:string,fields:Record<string,number>,hint:string):Task=>
  ({kind:'number',prompt,fields:Object.keys(fields),answers:Object.values(fields).map(String),hint})
export const write=(prompt:string,example:string,groups:string[][],hint:string):Task=>
  ({kind:'write',prompt,answers:[example],groups,hint})
export const grid=(prompt:string,pattern:string[],hint:string):Task=>({
  kind:'grid',prompt,pattern,hint,answers:pattern.join('').split('').flatMap((b,i)=>b==='1'?[String(i)]:[])
})
export const tune=(prompt:string,label:string,min:number,max:number,answer:number,hint:string):Task=>
  ({kind:'tune',prompt,fields:[label],bounds:[min,max],answers:[String(answer)],hint})
export const slots=(prompt:string,template:string,answers:string[],wrong:string[],hint:string):Task=>
  ({kind:'slots',prompt,template,answers,options:[...answers,...wrong],hint})

export function shuffled(task:Task){
  const pool=task.options?.slice()??[]
  for(let i=pool.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1))
    ;[pool[i],pool[j]]=[pool[j],pool[i]]
  }
  if(pool.length>1&&task.answers.every((s,i)=>s===pool[i]))pool.push(pool.shift()!)
  return pool
}
const normal=(s:string)=>s.trim().toLowerCase().replaceAll('ё','е').replace(/\s+/g,' ')
function numeric(v:string){
  const text=v.trim().replace(',','.').replace('−','-')
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)?Number(text):NaN
}
export function ready(t:Task,values:string[]){
  if(t.kind==='write')return !!values[0]?.trim()
  if(t.kind==='pick'||t.kind==='grid')return !!values.length
  return t.answers.every((_,i)=>!!values[i]?.trim())
}
export function grade(t:Task,values:string[]):string{
  if(!ready(t,values))return 'Заполни ответ до конца.'
  if(t.kind==='pick'||t.kind==='grid'){
    const missing=t.answers.filter(a=>!values.includes(a)).length
    const extra=values.filter(a=>!t.answers.includes(a)).length
    if(!missing&&!extra&&t.answers.length===values.length)return ''
    if(t.kind==='grid')return 'Не совпало клеток — '+(missing+extra)+'. Сверь рисунок по строкам.'
    return extra?'Среди выбранных вариантов есть лишний. Проверь условия.':'Найди ещё '+missing+' из подходящих вариантов.'
  }
  if(t.kind==='write'){
    const response=normal(values[0])
    if(values.length!==1||values[0].length>700)return 'Напиши один ответ длиной до 700 символов.'
    if(new Set(response.match(/[\p{L}\p{N}]+/gu)).size<2)return 'Сформулируй ответ хотя бы в двух разных словах.'
    const missing=t.groups!.filter(group=>!group.some(term=>response.includes(normal(term))))
    if(missing.length)return 'Не все ключевые мысли на месте. Проверь, что упомянул главное. '+t.hint
    return ''
  }
  for(const [i,target] of t.answers.entries()){
    if(t.kind==='number'||t.kind==='tune'){
      if(!Number.isFinite(numeric(values[i])))return 'В поле «'+t.fields![i]+'» нужно ввести число.'
      if(Math.abs(numeric(values[i])-Number(target))>1e-8)return 'Проверь значение «'+t.fields![i]+'». '+t.hint
    }else if(values[i]!==target){
      if(t.kind==='match')return 'Проверь пару для «'+t.fields![i]+'».'
      if(t.kind==='slots')return 'Проверь фрагмент № '+(i+1)+'.'
      return 'Посмотри ещё раз на шаг '+(i+1)+' и порядок действий.'
    }
  }
  return values.length===t.answers.length?'':'Проверь длину ответа.'
}
export function transcript(t:Task,values:string[]){
  if(t.kind==='grid')return t.pattern!.map((row,i)=>row.split('').map((_,j)=>values.includes(String(i*row.length+j))?'■':'□').join(' ')).join('\n')
  if(t.kind==='slots'){
    let i=0
    return t.template!.replace(/___/g,()=>values[i++]??'…')
  }
  if(t.fields)return t.fields.map((s,i)=>s+' — '+values[i]).join('\n')
  return values.join(t.kind==='order'?' → ':' · ')
}
