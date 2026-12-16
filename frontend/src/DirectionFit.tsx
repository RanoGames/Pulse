import {useLayoutEffect,useRef,useState} from 'react'
import {ChevronRight,CircleHelp} from 'lucide-react'
import type {Track} from './api'
import {Planet,planetTone} from './Planet'
import {roleTitle} from './Insight'
import './DirectionFit.css'

export type FitScores=Record<string,number>|undefined
type Order='fit'|'title'
const alphabet=new Intl.Collator('ru',{sensitivity:'base',numeric:true})

export function FitBadge({score,label=false}:{score?:number,label?:boolean}){
  if(score===undefined)return null
  return <span className="fitBadge" data-testid="fit-badge" data-score={score}
    aria-label={'Совпадение по тесту '+score+'%'} title="Совпадение по тесту">
    {label&&'Совпадение по тесту · '}{score}%
  </span>
}

export function FitHelp({scores}:{scores:FitScores}){
  const hasScores=scores&&Object.keys(scores).length>0
  return <details className="fitHelp">
    <summary><CircleHelp size={15}/>{hasScores?'Как считается совпадение':'Почему нет оценки'}</summary>
    <p>{hasScores?'Сравниваем твои ответы и результаты тестов с задачами и навыками профессии. Чем больше совпадений, тем выше процент. Это ориентир для выбора направления.':'В этой карте пока мало данных для оценки. Уточни интересы в профиле.'}</p>
  </details>
}

// Capture the rendered positions, including any interrupted transition. Reorder the
// actual buttons so that focus order follows the chosen sorting immediately.
export function useFitOrder(scores:FitScores){
  const hasScores=!!scores&&Object.keys(scores).length>0
  const [sort,setSort]=useState<Order>('fit')
  const order=hasScores?sort:'title'
  const list=useRef<HTMLDivElement>(null)
  const before=useRef(new Map<HTMLElement,number>())
  function change(next:Order){
    if(next===order)return
    before.current.clear()
    if(list.current&&!document.documentElement.hasAttribute('data-still')&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      for(const row of list.current.querySelectorAll<HTMLElement>('button[data-direction]')){
        before.current.set(row,row.getBoundingClientRect().top)
      }
    }
    setSort(next)
  }
  useLayoutEffect(()=>{
    const positions=before.current
    if(!positions.size||!list.current)return
    const scale=list.current.offsetWidth/list.current.getBoundingClientRect().width
    const offsets=Array.from(positions,([node,top])=>({node,dy:(top-node.getBoundingClientRect().top)*scale}))
    positions.clear()
    const moves=offsets.filter(({dy})=>Math.abs(dy)>1).map(({node,dy})=>{
      // Avoid rushing dozens of rows across the screen when switching a long list.
      const distant=Math.abs(dy)>280
      const offset=distant?Math.sign(dy)*94:dy
      return node.animate([{transform:'translateY('+offset+'px)',opacity:distant?0:.78},
        {transform:'translateY(0px)',opacity:1}],{duration:440,easing:'cubic-bezier(.22,.74,.19,1)'})
    })
    return ()=>moves.forEach(move=>move.cancel())
  },[order])
  function sorted<T extends {id:string,title:string}>(values:T[]){
    return [...values].sort((a,b)=>
      (order==='fit'?((scores?.[b.id]??-1)-(scores?.[a.id]??-1)):0)||alphabet.compare(a.title,b.title))
  }
  const control=<div className="fitOrder" data-order={order} role="group" aria-label="Сортировка направлений">
    <button type="button" aria-pressed={order==='fit'} aria-label="По совпадению с интересами" title="Сначала лучшие совпадения"
      data-testid="sort-fit" disabled={!hasScores} onClick={()=>change('fit')}>%</button>
    <button type="button" aria-pressed={order==='title'} aria-label="По названию" title="По алфавиту"
      data-testid="sort-title" onClick={()=>change('title')}>А–Я</button>
  </div>
  return {list,sorted,control}
}

export function SuggestedTracks({tracks,all,profile=false,scores,select,blocked}:{
  tracks:Track[],all:Track[],profile?:boolean,scores:FitScores,select:(t:Track)=>void,blocked?:boolean
}){
  const {list,sorted,control}=useFitOrder(scores)
  if(!tracks.length)return null
  const options=tracks.map(t=>({id:t.id,title:roleTitle(t,all),track:t}))
  return <section className="suggestedTracks" data-testid="suggestions">
    <div className="fitHeading"><h2>По твоим интересам</h2>{tracks.length>1&&control}</div>
    <div className="pathList" ref={list}>{sorted(options).map(({id,title,track})=>
      <button type="button" key={id} className="pathCard" data-testid={profile?'profile-suggestion':'switch-track'}
        data-direction={id} disabled={blocked} onClick={()=>select(track)}>
        <Planet tone={planetTone(track)}/>
        <span className="pathInfo"><strong>{title}</strong>
          <small>{track.skills.map(s=>s.name).join(' · ')}</small>
        </span>
        <FitBadge score={scores?.[id]}/><ChevronRight size={17}/>
      </button>)}</div>
  </section>
}
