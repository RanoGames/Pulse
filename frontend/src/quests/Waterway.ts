import type {Builder} from '../CityMesh'
import type {Plain} from '../CityPlains'
import {person} from '../CityBusModels'
import {boat} from './OpsScene'
import {fish} from './ArtsScene'

const {sin,cos,PI}=Math
const teal='!#70ffe1',gold='!#ffcf6a',red='!#ff6590',ice='!#9ebeff'
const ink='#152946',paper='#fff1cc'
export const cruises:Partial<Record<number,string>>={12:'Регата',18:'Парад лодок',19:'Рейс парома'}
export const channelZ=-15.8

// The central reach of the actual river between its two road bridges.
// All vertices are in world coordinates, water level -1, banks at variable x.
export function quays(g:Builder,p:Plain,id:number,n:number){
  const z=channelZ,x=p.river(z),w=p.width(z)
  for(const s of [-1,1]){
    const edge=x+s*w
    const base=p.elevation(edge,z)
    const length=2.57
    const pier=g.group([edge,0,z],[0,s<0?PI:0,0])
    pier.box([.02,-.64,0],[length,.33,2.4],ink)
    for(let i=0;i<11;i++)pier.box([-1.16+i*.237,-.46,0],[.22,.11,2.31],i%2?'#c8805d':'#e5ab73')
    for(let i=0;i<7;i++){
      const h=(i+1)*(base+.51)/7
      pier.box([-.35+i*.21,-.415+h*.5,0],[.23,h,1.08],i%2?'#b87e58':'#d99c67')
    }
    for(const v of [-1,1]){
      pier.cyl([-1.14,-.38,v*1.07],.081,.07,1.57,ink,7)
      pier.ball([-1.14,.42,v*1.07],[.159,.159,.159],n>=5?teal:gold,6)
    }
    for(let j=0;j<Math.min(n,6);j++){
      const u=(j%3-1)*.52
      person(pier.group([-.88+.423*Math.floor(j/3),-.40,u],[0,-PI/2,0],.84),j+(s<0?2:0),0)
    }
  }
  if(id===18&&n>=5)for(let i=0;i<15;i++){
    const zz=z+(i-7)*.91
    for(const s of [-1,1]){
      const xx=p.river(zz)+s*(p.width(zz)-.59)
      g.cyl([xx,-.18,zz],.05,.05,1.68,ink,5)
      g.ball([xx,.73,zz],[.21,.28,.21],i%2?red:gold,7)
    }
  }
}
export function sail(g:Builder,p:Plain,id:number,n:number,t:number){
  const z=channelZ,x=p.river(z),w=p.width(z)
  if(id===19){
    const cycle=t*.5
    const u=n<10?-1:Math.max(-1,Math.min(1,-1.16*cos(cycle)))
    const centre=x+u*(w-2.67)
    const ship=g.group([centre,-1+.038*sin(3*t),z],[.02*sin(2*t),0,.017*sin(2.4*t)])
    boat(ship.group([0,0,0],undefined,2.32),2,true)
    for(let j=0;j<5;j++)ship.box([-.72+j*.36,1.32,-.59],[.19,.26,.05],ice)
    if(n===10){
      // A passenger walks from the landing onto the bow, rides across and
      // steps off at the other end. The next passenger takes the return leg.
      const stop=Math.floor((cycle+PI/2)/PI)
      const phase=cycle-stop*PI
      const dir=stop%2===0?-1:1
      const progress=Math.min(1,Math.abs(phase)/.52)
      const walk=progress*progress*(3-2*progress)
      const px=centre+dir*(1.74-.65*walk)
      const foot=-.4+.27*walk
      person(g.group([px,foot,z],[0,(phase>0?-1:1)*dir*PI/2,0],.83),phase<0?stop+2:stop+3,progress===1?0:sin(t*10))
    }
    if(Math.abs(u)<.99)for(let i=0;i<7;i++){
      const k=(i+.3*t)%7
      g.box([centre-.37*k*Math.sign(sin(cycle)),-.93,z+(.17+k*.14)*(i%2?1:-1)],[.24,.023,.09],teal)
    }
    return
  }
  if(!n)return
  const total=id===18?3:5
  for(let i=0;i<Math.min(total,Math.ceil(n*total/10));i++){
    const a=2*PI*i/total+t*(n>=10?.51:.23)
    const zz=z+4.71*sin(a)
    const xx=p.river(zz)+1.98*cos(a)
    const ship=g.group([xx,-1+.035*sin(a*7),zz],[0,Math.atan2(-4.71*cos(a),-1.98*sin(a)),.03*sin(a*5)],id===18?1.31:1.04)
    if(id===18){
      ship.box([0,.148,0],[1.77,.31,.76],'#bf6c49',.11)
      ship.box([0,.32,0],[1.88,.059,.79],ice)
      fish(ship.group([-.09,.99,0]),[red,teal,'!#c888ff'][i])
    }else boat(ship,i)
    ship.box([-1,.064,.24],[.31,.026,.072],teal)
    ship.box([-1.27,.065,-.25],[.26,.022,.09],paper)
  }
}
