import {useLayoutEffect,useRef,useState} from 'react'
import {Check,ChevronDown} from 'lucide-react'

const name=(n:string)=>n==='Выпускник'?'Учёба завершена':n.endsWith('класс')?n:n?n+' курс':'Выбери курс'
export default function Course({value,onChange,school=false}:{value:string,onChange:(s:string)=>void,school?:boolean}){
 const years=school?['5 класс','6 класс','7 класс','8 класс','9 класс','10 класс','11 класс']:['1','2','3','4','5','6']
 const ref=useRef<HTMLButtonElement>(null)
 const [open,toggle]=useState(false)
 const list=useRef<HTMLDivElement>(null)
 const [index,focus]=useState(0)
 function show(){
    focus(Math.max(0,years.indexOf(value)))
    toggle(true)
 }
 function pick(n:number){onChange(years[n]);toggle(false);ref.current?.focus({preventScroll:true})}
 useLayoutEffect(()=>{
   const button=ref.current,menu=list.current
   if(!open||!button||!menu)return
   const header=button.closest('.gallery')?.querySelector('.gHeader')
   const fields=button.closest('.gFields')??button
   const viewport=window.visualViewport
   const place=()=>{
     const rect=button.getBoundingClientRect()
     const top=viewport?.offsetTop??0
     const bottom=top+(viewport?.height??window.innerHeight)
     const gap=6,edge=8
     const above=rect.top-Math.max(top,header?.getBoundingClientRect().bottom??0)-gap-edge
     const below=bottom-rect.bottom-gap-edge
     const room=Math.max(above,below,0)
     // Keep a single list when it fits. On short screens use the full form width.
     const row=menu.children[0] as HTMLElement
     const compact=room<row.offsetHeight*menu.childElementCount+2*row.offsetTop+2*menu.clientTop
     menu.style.width=(compact?fields.clientWidth:button.offsetWidth)+'px'
     menu.classList.toggle('compact',compact)
     menu.style.maxHeight=room+'px'
     menu.classList.toggle('above',above>below&&below<menu.offsetHeight)
     menu.style.setProperty('--button-height',button.offsetHeight+'px')
   }
   place()
   const onScroll=(event:Event)=>{if(event.target!==menu)place()}
   const observer=new ResizeObserver(place)
   observer.observe(fields)
   if(header)observer.observe(header)
   window.addEventListener('resize',place)
   window.addEventListener('scroll',onScroll,true)
   viewport?.addEventListener('resize',place)
   viewport?.addEventListener('scroll',place)
   return ()=>{
     observer.disconnect()
     window.removeEventListener('resize',place)
     window.removeEventListener('scroll',onScroll,true)
     viewport?.removeEventListener('resize',place)
     viewport?.removeEventListener('scroll',place)
   }
 },[open])
 useLayoutEffect(()=>{
   const menu=list.current,option=menu?.children[index] as HTMLElement|undefined
   if(!menu||!option)return
   // Only scroll the options, never the page behind the picker.
   const start=option.offsetTop,end=start+option.offsetHeight
   if(start<menu.scrollTop)menu.scrollTop=start
   else if(end>menu.scrollTop+menu.clientHeight)menu.scrollTop=end-menu.clientHeight
 },[index,open])
 return <div className="field course" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))toggle(false)}}>
    <span id="course-label">{school?'Класс':'Курс'}</span>
    <button ref={ref} id="course" role="combobox" className={value?'':'placeholder'} aria-labelledby="course-label" aria-expanded={open}
     aria-controls="course-options" aria-activedescendant={open?'course-'+index:undefined} type="button" aria-required="true"
     onClick={()=>open?toggle(false):show()} onKeyDown={e=>{
       if(e.key==='Escape'||e.key==='Tab'){toggle(false);return}
       const horizontal=open&&list.current?.classList.contains('compact')&&['ArrowLeft','ArrowRight'].includes(e.key)
       if(horizontal||e.key==='ArrowDown'||e.key==='ArrowUp'){
         e.preventDefault()
         const next=e.key==='ArrowDown'||e.key==='ArrowRight'
         if(!open)show();else focus(i=>(i+(next?1:years.length-1))%years.length)
       }
       if(open&&[' ','Enter','Home','End'].includes(e.key)){e.preventDefault();if(e.key==='Home')focus(0);else if(e.key==='End')focus(years.length-1);else pick(index)}
       if(!school&&/^[1-6]$/.test(e.key))pick(Number(e.key)-1)
     }}>
     {school&&!value?'Выбери класс':name(value)}<ChevronDown size={18}/>
    </button>
    {open&&<div ref={list} role="listbox" id="course-options" aria-labelledby="course-label" className="courses">
      {years.map((n,i)=><div id={'course-'+i} key={n} role="option" aria-selected={value===n} className={index===i?'hot':''}
         onMouseDown={e=>e.preventDefault()} onMouseMove={e=>{if(e.movementX||e.movementY)focus(i)}} onClick={()=>pick(i)}>
        {name(n)}{n===value&&<Check size={17}/>}
      </div>)}
    </div>}
 </div>
}
