import type {Builder,Vec} from './CityMesh'
import type {TownState} from './CityTown'
import {townHall,cottage} from './CityHomes'
import {powerPlant} from './CityPower'
import {highrise} from './CityTowers'
import {education} from './CityCampus'
import {block} from './CityBlocks'

const street='#667690',paint='#eddcaf',pavement='#b3b7c5',navy='#253f62'
export type Place=(name:string,center:Vec,yaw:number,zoom:number,build:()=>void,building?:boolean)=>void
export const gateX=-14.5,gateZ=12
export const highwayX=(z:number)=>gateX-.011*Math.max(0,z-19)**2
const lanes=[-31,gateX,14.55,31]
const crossStreets=[-37.7,-23.55,-10.65,-1.92]
function slab(m:Builder,x:number,z:number,w:number,d:number,y:number,color:string){
  m.box([x,y-.044,z],[w,.088,d],color)
}
function patch(m:Builder,x:number,z:number,w:number,d:number,y:number,color:string){
  m.quad([x-w/2,y,z-d/2],[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],color)
}

function avenue(m:Builder,x:number,from:number,to:number){
  const z=(from+to)/2,len=to-from
  slab(m,x,z,3.55,len,.063,pavement)
  slab(m,x,z,2.77,len,.106,street)
  for(let i=from+.9;i<to-.5;i+=1.55){
    if(crossStreets.some(t=>Math.abs(i-t)<1.9))continue
    patch(m,x,i,.075,.74,.147,paint)
  }
}
function streets(m:Builder,lit:boolean){
  for(const z of crossStreets){
    const far=z===-23.55?39:32.7
    slab(m,0,z,2*far,3.83,.07,pavement)
    slab(m,0,z,2*far,2.91,.121,street)
    for(let i=-far+1;i<far-.5;i+=1.5){
      if([...lanes,0].some(x=>Math.abs(x-i)<2.57))continue
      patch(m,i,z,.69,.085,.149,paint)
    }
    for(const x of lanes)for(const d of [-1,1]){
      if(Math.abs(x)>30&&x*d>0)continue
      for(let j=0;j<5;j++)patch(m,x+d*(x===gateX?2.74:2.08),z-1.08+j*.54,.64,.27,.15,'#fff5dc')
    }
  }
  for(const x of lanes)if(x!==gateX)avenue(m,x,-39.55,6.65)
  avenue(m,0,-39.42,-23.7)
  avenue(m,0,-10.6,10.21)
  avenue(m,-23,-10.4,6.12)
  // Two-way access road. The bend begins outside the welcome arch.
  for(let z=-39;z<136;z++){
    const strip=(left:number,right:number,y:number,color:string)=>{
      const x=highwayX(z),t=highwayX(z+1)
      m.quad([x+left,y,z],[t+left,y,z+1],[t+right,y,z+1],[x+right,y,z],color)
    }
    strip(-2.44,2.44,.093,'#a6b0bd')
    strip(-2.1,2.1,.116,street)
    if(crossStreets.some(t=>Math.abs(z+.5-t)<2))continue
    for(const d of [-1,1]){
      strip(d*1.93,d*1.99,.138,'#fff4d9')
      strip(d*.042,d*.108,.14,'#f1ae49')
      if(z%2===0)strip(d*.95,d*1.01,.14,paint)
      if(z>14){
        const x=highwayX(z)+d*2.35,next=highwayX(z+1)+d*2.35
        m.beam([x,.425,z],[next,.425,z+1],.063,pavement,4)
        if(z%2===0){
          m.box([x,.235,z],[.1,.49,.11],navy)
          m.box([x,.47,z],[.16,.116,.13],d===1?'!#ff9558':'!#92dfff')
        }
      }
    }
  }
  for(let i=-2;i<=2;i++)patch(m,i*.51,.43,.27,.76,.14,paint)
  for(let i=0;i<3;i++)for(const d of [-1,1]){
    const z=16.5+i*4
    m.beam([highwayX(z)+d*.89,.162,z],[highwayX(z),.162,z-.64],.074,'#fff6b8',4)
  }
  for(let z=18;z<=52;z+=6)for(const d of [-1,1]){
    const x=highwayX(z)+d*2.63
    m.cyl([x,1.67,z],.085,.054,3.34,navy,6)
    m.beam([x,3.32,z],[x-d*.64,3.49,z],.054,'#8ca4bc',6)
    m.box([x-d*.68,3.45,z],[.34,.137,.25],'!#ffe5ab')
  }
  for(const z of crossStreets)for(let i=-28;i<=28;i+=4){
    if(Math.abs(i)<3||Math.abs(i-gateX)<2.5||Math.abs(i-14.55)<2.5)continue
    if(z===-10.65&&(i===-8||i===-12))continue
    const g=m.powered(2.07+(i+28)*.011)
    g.cyl([i,.92,z+1.67],.071,.058,1.83,navy,6)
    g.cyl([i,1.96,z+1.67],.142,.129,.3,lit?'!#ffd891':'#82a3b8',6)
    g.cyl([i,2.18,z+1.67],.2,.03,.19,navy,6)
  }
}

function civicSquare(m:Builder,lit:boolean,place:Place){
  slab(m,0,-17.07,8.35,8.89,.089,'#e1d1b7')
  place('Мэрия',[0,2.4,-18.98],.23,1.34,()=>townHall(m.powered(1.33).group([0,.09,-18.98],[0,0,0],1.53),lit))
  // Tiered fountain on the pedestrian square.
  const fountain=m.powered(1.41).group([0,.095,-14.48])
  fountain.cyl([0,.15,0],1.42,1.36,.3,'#9b93ab',16)
  fountain.cyl([0,.295,0],1.21,1.21,.06,lit?'!#49cfe6':'#417799',16)
  fountain.cyl([0,.741,0],.26,.15,.9,'#e2cbba')
  fountain.cyl([0,1.06,0],.23,.71,.24,'#f8e6bd',12)
  fountain.ball([0,1.48,0],[.22,.31,.22],lit?'!#ffcb71':'#eba554')
  if(lit)for(let i=0;i<8;i++){
    const jet=fountain.group([0,0,0],[0,i*Math.PI/4,0])
    let from:Vec=[.41,1.2,0]
    for(let n=1;n<=6;n++){
      const t=n/6
      const to:Vec=[.41+.68*t,1.2+.63*t-1.54*t*t,0]
      jet.beam(from,to,.033,'!#73e8ff',4)
      from=to
    }
  }
  for(const d of [-1,1])for(const x of [2.77,3.52]){
    m.box([d*x,.8,-15.99],[.082,1.56,.082],navy)
    m.box([d*x,1.56,-15.99],[.18,.27,.18],lit?'!#ffea97':'#b0cdd9')
  }
}

function campus(m:Builder,lit:boolean,place:Place){
  const buildings:[string,'school'|'college'|'university'|'kindergarten',number,number,number,number][]=[
    ['Школа','school',-25.82,-18.65,7,5.51],['Детский сад','kindergarten',-19.36,-18.85,5.8,5.09],
    ['Университет','university',-8.38,-18.68,8.82,6],['Колледж','college',8.21,-18.55,7.88,5.7]]
  buildings.forEach(([name,kind,x,z,w,d],i)=>{
    slab(m,x,z,w,d,.076,'#acbac9')
    place(name,[x,1.86,z],.27,kind==='university'?1.65:2.04,()=>education(m.powered(1.16+i*.086).group([x,.08,z]),kind,lit))
    patch(m,x,-14.25,1.55,3.53,.036,'#bdc1c5')
  })
  // School court, with lane markings and backboards.
  patch(m,-26.18,-14.18,5.42,2.84,.032,'#369998')
  for(const x of [-28.64,-26.18,-23.72])patch(m,x,-14.18,.068,2.65,.047,'#fff2bb')
  for(const z of [-15.46,-12.9])patch(m,-26.18,z,4.96,.07,.051,'#fff2bb')
  for(const x of [-28.64,-23.72]){
    m.cyl([x,.56,-14.18],.05,.05,1.1,navy,5)
    m.box([x,1.04,-14.18],[.115,.48,.68],'#fbe4cb')
    m.cyl([x+(x<-25?.21:-.21),.93,-14.18],.19,.19,.045,'#ff9944')
  }
  // Nursery climbing frame, slide and a sandbox.
  m.box([-18.3,.14,-14.5],[1.76,.26,1.62],'#ffbc5f',.09)
  for(const x of [-21.26,-20.56])for(const z of [-14.14,-14.85])m.box([x,.72,z],[.12,1.44,.12],'#f49643')
  m.cyl([-20.91,1.76,-14.5],.83,.022,.62,'#f45c64',5)
  m.box([-20.91,.94,-14.5],[.9,.13,.93],'#60e3f0')
  m.group([-20.91,.49,-13.58],[.72,0,0]).box([0,0,0],[.66,.08,1.4],'#56cce8')
}

function skyline(m:Builder,lit:boolean,place:Place){
  let n=0
  function tower(x:number,z:number,kind:'tower'|'office'|'flat',v:number){
    const name=kind==='flat'?'Жилой дом':kind==='office'?'Бизнес-центр':'Небоскрёб'
    const k=1.11+(++n*37%75)*.01
    const scale=.86+.14*((n*11)%7)/6
    const yaw=.109*Math.sin(n*2.7)
    const base=m.group([x+.12*Math.sin(n),.09,z+.12*Math.cos(n)],[0,yaw,0],scale)
    slab(base,0,0,4.66,4.05,0,pavement)
    const y=(kind==='tower'?4.95:kind==='office'?3.74:2.45)*scale
    place(name,[x,y,z],yaw+.4,kind==='tower'?1.22:1.75,()=>highrise(base.powered(k),kind,v,lit))
  }
  for(const d of [-1,1]){
    for(const [i,x] of [3.67,9.97,19.1,26.31].entries()){
      tower(x*d,-33.16,i===0||i===2&&d>0?'tower':i===1?'office':'flat',(d<0?[3,5,4,0]:[5,2,1,3])[i])
      tower(x*d,-27.42,i===1&&d<0?'tower':i===0||i===3&&d>0?'office':'flat',(i+(d<0?2:1))%6)
    }
  }
  for(const x of [19.27,25.81]){
    tower(x,-19.46,x>20?'flat':'office',x>20?4:1)
    if(x>20)place('Угловая кофейня',[x,1.3,-14.83],-.13,2.4,()=>{
      const g=m.powered(1.63).group([x,.074,-14.83],[0,-.17,0],1.22)
      slab(g,0,0,3.54,3.12,0,pavement)
      block(g,'shop',441)
    })
    else tower(x,-14.83,'flat',0)
    tower(x,-6.32,'flat',x>20?3:2)
  }
  for(const [x,z,v] of [[-11.24,-41.85,3],[-5.75,-41.6,1],[1,-41.98,5],[7.25,-41.68,4],[12.52,-41.94,0]]){
    tower(x,z,v===1?'flat':v===0?'office':'tower',v)
  }
}

function neighborhood(m:Builder,lit:boolean,place:Place){
  let n=0
  // Separate plots and a lane through the low-rise west side.
  for(const x of [-28.11,-25.53,-20.49,-18.04])for(const z of [-7.27,-4.69,1.31,4.48,8.13]){
    const v=++n%7===0?2:Math.round((1+Math.sin(n*4.8))*.5),scale=.611+.077*(n%4)/3
    const a=1.16+.027*n
    const yaw=(z===-4.69||z===4.48?Math.PI:0)+Math.cos(n*4.2)*.079
    slab(m,x,z,2.38,2.28,.062,n%3?pavement:'#86ac97')
    place(v===2?'Лавка у дома':'Частный дом',[x,1,z],yaw+.35,2.67,()=>cottage(m.powered(a).group([x,.074,z],[0,yaw,0],scale),v,lit))
    m.box([x-1.37,.27,z],[.124,.51,2.45],'#498359')
  }
  for(let i=0;i<4;i++){
    const x=i===0?18.62:17.95+i*3.48
    slab(m,x,2.15,i===0?2.36:3.25,3.78,.07,pavement)
    place(['Кофейня','Книжный магазин','Пекарня','Цветочная лавка'][i],[x,1.3,2.21],Math.PI+.17,2.47,()=>{
      cottage(m.powered(1.42+.1*i).group([x,.075,2.15],[0,Math.PI,0],i===0?.675:.899),2,lit,i)
    })
  }
}

function plants(m:Builder,lit:boolean,place:Place){
  for(const s of [-1,1]){
    const x=s*39.62
    const name=s===-1?'Западная АЭС':'Восточная АЭС'
    slab(m,x,-27.98,11.02,7.44,.132,'#7b96b4')
    const plant=m.powered(s<0?1.06:1.15).group([x,.137,-27.97])
    place(name,[x,2.9,-27.97],s<0?.29:-.29,1.51,()=>powerPlant(plant,s===1?1:0,lit))
    if(lit)for(const d of [-1,1])for(let i=0;i<5;i++){
      const origin:Vec=[2.25*d,d<0?6.42:5.94,-1.05]
      plant.animated(30+(s===1?10:0)+(d===1?5:0)+i).ball(origin,[.68,.7,.63],'#d2dff4',7)
    }
    for(let i=0;i<=6;i++){
      for(const z of [-31.27,-24.51]){
        m.box([x+i*1.6-4.8,.489,z],[.105,.82,.105],navy)
        if(i!==6)m.box([x+i*1.6-4,.596,z],[1.61,.12,.08],navy)
      }
    }
  }
}

function terminal(m:Builder,lit:boolean,place:Place){
  const g=m.powered(3.18)
  g.box([14.66,-.52,10.48],[13.74,1.24,4.22],'#7292ac',.105)
  g.box([14.66,.102,10.48],[13.92,.1,4.35],pavement)
  g.box([9.34,-.53,15.77],[2.67,1.23,7.17],'#637994')
  g.box([9.34,.116,15.77],[2.71,.1,7.17],pavement)
  g.box([20.55,-.56,15.23],[1.55,1.21,6.38],'#527997')
  for(const x of [8.14,10.54,20.07,21.08])for(const z of [13,15,17,18.42]){
    g.cyl([x,.105,z],.085,.085,.67,navy,7)
    g.ball([x,.468,z],[.114,.114,.114],lit?'!#ffdd8e':'#c6c8c0',6)
  }
  place('Маяк',[9.34,2.75,18.08],.4,1.78,()=>{
    const tower=m.powered(3.72).group([9.34,.15,18.08])
    for(let i=0;i<5;i++)tower.cyl([0,.44+i*.88,0],.967-i*.094,.873-i*.094,.88,i%2?'#ee5647':'#fff0d9',12)
    tower.cyl([0,4.42,0],.884,.886,.22,navy,12)
    tower.cyl([0,5.04,0],.58,.58,1.02,lit?'!#fff0a5':'#3e7191',12)
    tower.cyl([0,5.84,0],.758,.078,.662,'#e6533c',12)
    tower.ball([0,6.2,0],[.128,.128,.128],'!#ff7b55')
  })
  place('Речной вокзал',[13.8,1.79,6.28],.38,1.93,()=>{
    const h=g.group([13.84,.02,6.28])
    h.box([0,1.3,0],[6.88,2.6,3.54],'#e1c49d',.162)
    h.box([0,2.63,0],[7.32,.34,4.06],'#397ab5',.129)
    h.box([0,1.7,1.87],[7.03,.22,1.19],'#3fa8bc')
    for(let i=-3;i<=3;i++){
      h.box([i,.876,1.81],[.812,1.51,.13],lit?'!#ffc361':'#326284')
      h.box([i,2.1,1.81],[.799,.4,.13],lit?'!#94e4f8':'#3c5a77')
    }
    h.cyl([0,2.951,0],1.3,1.19,.545,lit?'!#7bffed':'#50869d',10)
    h.cyl([0,3.406,0],1.37,.45,.528,'#3b83ad')
  })
  // A passenger boat and the cargo berth share the long east quay.
  const boat=m.powered(3.51).animated(12).group([15.12,-.98,15.21])
  place('Паром',[15,1,15.3],.48,1.84,()=>{
    boat.box([0,.55,0],[6.8,1.43,2.44],'#237db3',.42)
    boat.box([0,1.04,0],[6.97,.27,2.62],'#ff6e4b',.13)
    boat.box([-.18,1.64,0],[5.49,1.192,2.22],'#f6ead7',.18)
    boat.box([-.53,2.56,0],[3.57,.82,1.78],'#fff4d6',.08)
    for(const d of [-1,1])for(let j=-3;j<=3;j++){
      boat.box([j*.72-.16,1.67,d*1.12],[.45,.53,.06],lit?'!#fff4a8':navy)
      if(Math.abs(j)<3)boat.box([j*.63-.51,2.57,d*.89],[.49,.42,.072],lit?'!#ffbd67':navy)
    }
    boat.box([-.52,3.03,0],[3.8,.17,2.04],navy)
    boat.cyl([.67,3.47,0],.27,.23,.766,'#f48351')
    boat.cyl([-1.36,3.73,0],.062,.062,1.37,navy)
    boat.ball([-1.36,4.48,0],[.123,.123,.123],'!#ff473b')
  },false)
  for(const x of [20.21,23.36,26.49]){
    const shed=g.group([x,.08,6.99])
    place('Портовый склад',[x,1.1,7],.47,2.35,()=>{
      shed.box([0,1,0],[2.94,2,3.34],'#b3c2d1',.08)
      shed.box([0,2.01,0],[3,.22,3.55],x<22?'#f87043':'#398ca8')
      shed.box([0,.831,1.684],[2.13,1.65,.072],navy)
      shed.box([0,1.82,1.76],[1.364,.086,.14],lit?'!#ffdd81':'#737f9c')
    })
  }
  place('Портовый кран',[19.7,2.6,11.02],.51,1.89,()=>{
    const crane=g.group([19.84,.167,11.2],[0,.32,0])
    for(const s of [-1,1]){
      crane.beam([s*.87,0,0],[s*.42,3.8,0],.137,'#eeaa38',5)
      crane.beam([s*.63,2.61,0],[-s*.81,.38,0],.073,'#ffb341',5)
    }
    crane.box([0,3.81,0],[1.65,.36,1.22],navy)
    crane.box([0,4.36,0],[1.08,.87,1.04],'#ffc648')
    crane.box([0,4.38,.55],[.76,.49,.08],lit?'!#ffcf99':navy)
    crane.box([-1.06,5.07,0],[5.75,.34,.45],'#ffaf33')
    crane.beam([1,5,0],[0,6,0],.081,'#ffc752')
    crane.beam([0,6,0],[-3.72,5.11,0],.05,navy)
    crane.beam([-3.39,5,0],[-3.39,3,0],.034,navy)
    crane.box([-3.39,2.99,0],[.31,.28,.31],'#ef5a39')
  },false)
}

export function districts(m:Builder,state:TownState,place:Place){
  const lit=state.restored>=2
  streets(m,state.restored>=3)
  civicSquare(m,lit,place)
  campus(m,lit,place)
  skyline(m,lit,place)
  neighborhood(m,lit,place)
  plants(m,lit,place)
  terminal(m,state.restored===4,place)
}
