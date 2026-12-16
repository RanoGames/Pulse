import type {ReactNode} from 'react'
import type {Item,Track} from './api'
import {MapPin} from 'lucide-react'
import {Orbit, type orbitState} from './Orbit'
import type {OrbitCity} from './CitySite'
import {planetTone,planetColor,PlanetStill} from './PlanetPalette'
export {planetTone} from './PlanetPalette'

export function Planet({tone=0,orbit=false,turning=false,formation,pose,arrival,city}:{tone?:number,orbit?:boolean,turning?:boolean,formation?:number,pose?:ReturnType<typeof orbitState>,arrival?:number,city?:OrbitCity}){
  if(orbit)return <Orbit tone={tone} formation={formation} pose={pose} arrival={arrival} city={city}/>
  return <div aria-hidden="true" className={'planet tone'+tone} data-planet-color={planetColor(tone)} data-planet-terrain={tone}>
    <PlanetStill className="planetSurface" tone={tone} turning={turning}/>
  </div>
}

export function planetScore(track:Track,done:string[]){
  const total=track.steps.length
  const completed=track.steps.filter(step=>done.includes(step.id)).length
  return {total,completed,percent:total?Math.round(completed*100/total):0}
}

export function LearningPlanet({track,done,open,children,arrival,city}:{track:Track,done:string[],open:(item:Item)=>void,children?:ReactNode,arrival?:number,city?:OrbitCity}){
  const {completed,total,percent}=planetScore(track,done)
  const marks=track.steps.flatMap((item,i)=>done.includes(item.id)?[{item,number:i+1}]:[])
  const hint=!total?'Здесь появятся пройденные материалы.'
    :!completed?'Первые три шага появятся на спутниках.'
    :<><span className="pointMouse">Наведи на номер, чтобы увидеть название.</span>
       <span className="pointTouch">Зажми номер, чтобы увидеть название.</span> Нажми, чтобы повторить шаг.</>
  return <section className="learningPlanet" aria-label="Планета прогресса" data-testid="planet-progress">
    <div className="progressSky">
      <Orbit key={track.id} tone={planetTone(track)} marks={marks} open={open} percent={percent} arrival={arrival} city={city}/>
    </div>
    <div className="planetCaption">
      <span className="planetLabel"><MapPin size={16}/>Моя планета</span>
      {total>0&&<strong aria-live="polite">{percent}% плана</strong>}
      <p>{hint}</p>
    </div>
    {children}
  </section>
}
