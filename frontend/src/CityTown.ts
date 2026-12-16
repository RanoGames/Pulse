import {Builder,VertexData,type Vec} from './CityMesh'
import type {cityPatch} from './CitySite'
import {cottage} from './CityHomes'
import {districts,gateX,gateZ} from './CityDistricts'
import {plains,landscape} from './CityPlains'
import {grow} from './CityGrowth'
import type {Door} from './quests/Footways'
import {addresses} from './quests/Streets'
import {station} from './CityStation'
import {harbor} from './CityHarbor'
import {platforms} from './CityTransit'

export type TownState={power:number,sign:string,restored:number,lamps:string}
export const lampPosts=[[-1.95,-.1],[1.95,-.1],[-1.95,4.35],[1.95,4.35]]
const cream='#fff2ca',ink='#334868',coral='#e75646',gold='#ffbd43',walk='#d9c8b0'
const tau=2*Math.PI
type Land=ReturnType<typeof cityPatch>

function randomFor(seed:string){
  let x=43
  for(const ch of seed)x=Math.imul(x^ch.charCodeAt(0),16777619)
  return ()=>((x=Math.imul(1664525,x)+1013904223>>>0)/4294967296)
}

function tree(m:Builder,x:number,z:number,r:number,type=0,y=0){
  const k=m.group([x,y,z],[0,x,0],r)
  k.cyl([0,.56,0],.17,.116,1.22,'#895132',7)
  if(type){
    k.ball([0,1.64,0],[.88,.96,.85],type===1?'#52b257':'#a3d749',8)
    k.ball([-.36,1.38,.33],[.58,.65,.52],type===1?'#79c851':'#8fc446',7)
  }else{
    for(let j=0;j<3;j++)k.cyl([0,1.29+j*.58,0],1-j*.2,j===2?.035:.15,1.16,['#197969','#289676','#44b683'][j],8)
  }
}
function garden(m:Builder,random:()=>number){
  for(const [x,z,r,i] of [[-10,1.3,1.26,1],[-11,3.8,.89,0],[-9.4,4.8,1.11,0],[-8.9,6.1,.68,2],
    [-7.75,6.83,.73,1],[-5.7,7.85,.94,0],[-3.9,8.72,.8,0],[4.5,7.23,1.12,1],[6.76,6.41,.75,2],[8.65,6,1.3,0],
    [10.45,5.1,.93,0],[11.3,2.6,.88,2],[11.05,-3.6,.95,0],[7.44,-7.2,1.24,0],[2.8,-7.9,1.24,1],
    [-3.3,-7.6,1.42,0],[-5.7,-7.35,1.18,2],[-11.73,4.7,.67,0],[11.3,-7.2,.73,0]]){
    tree(m,x,z,r*(.83+.24*random()),i)
  }
  // Gardens flank the paths to the university and college.
  for(const s of [-1,1]){
    for(const x of [5.13,6.37,10.36,11.56]){
      tree(m,x*s,-14.38+random()*.52,.5+.28*random(),x<6||x>11?1:0)
      m.box([s*x,.23,-13.21],[1.22,.45,.52],'#5fba6d',.12)
    }
    for(const x of [6.8,12.41,22.58,28.96])for(const z of [-33.41,-30.37,-27.16]){
      tree(m,x*s,z,.77+.28*random(),z===-30.37?1:0)
    }
  }
  for(const z of [-19.55,-17.07,-14.85,-6.52])tree(m,22.54,z,.86,1)
  for(let i=0;i<32;i++){
    const a=tau*i/32
    const x=Math.cos(a)*11.28,z=Math.sin(a)*9.12
    if(Math.abs(x)<3||Math.abs(z+1.86)<1.9)continue
    for(let j=0;j<3;j++){
      const r=.26+random()*.4
      m.ball([x+random()-.5,.2,z+random()-.5],[r,.83*r,r],j===1?'#72b73d':'#4caa65',6)
    }
  }
  for(const [x,z] of [[-2.85,1.5],[3.14,2.22],[-4.8,6.4],[4.2,6.7],[8.86,4.9],[2.87,-5.2],[-3.18,-4.88],[-6.3,5.15]]){
    for(let j=0;j<8;j++){
      const u=x+random()*1.08-.54,v=z+random()-.5
      m.ball([u,.12,v],[.1,.12,.1],['#fff4d2','#ff8a75','#ffdd55'][j%3],5)
    }
  }
  for(const [x,z,w] of [[-6.57,5.04,4],[-5.84,-3.57,4],[8.52,-3.68,4],[6.4,4.58,4]]){
    for(let i=0;i<w;i++){
      const u=x+.46*i
      m.box([u,.34,z],[.19,.67,.15],cream,.045)
    }
    m.box([x+.23*(w-1),.38,z-.055],[w*.46,.17,.1],cream)
  }
}

function strand(m:Builder,side:number,lit:boolean){
  const z=8.04
  const post=side*8.28
  m.cyl([side*2.36,1.23,z],.081,.066,2.58,ink,7)
  m.cyl([post,1.04,z-.61],.068,.055,3.2,ink,7)
  const point=(u:number):Vec=>[side*(2.36+6.1*u),2.52-.73*Math.sin(u*Math.PI),z-.61*u]
  for(let i=1;i<=13;i++){
    const p=point(i/13)
    m.beam(point((i-1)/13),p,.015,ink,4)
    if(i===13)break
    const light=m.powered(3.14+i*.041)
    light.ball([p[0],p[1]-.08,p[2]],[.082,.107,.082],lit?(i%3===0?'!#70f6ff':'!#ffdf89'):'#6b84a4',6)
  }
}

function landing(m:Builder){
  const strip=(x:number,z:number,w:number,d:number,y:number,color:string)=>m.box([x,y-.035,z],[w,.07,d],color)
  // Timber landing at the south end of the road.
  for(let i=0;i<11;i++)strip(0,10.36+i*.355,3.62,.341,.11,i%2?'#d29864':'#e6ac73')
  for(const s of [-1,1])for(let i=0;i<4;i++){
    const x=s*1.8,z=10.33+i*1.16
    m.cyl([x,-.24,z],.146,.146,1.36,'#8e5c4d',7)
    m.cyl([x,.41,z],.162,.162,.13,cream,7)
    if(i<3)m.beam([x,.34,z],[x,.34,z+1.16],.05,'#b07855')
  }
}

function gateway(m:Builder,state:TownState){
  const g=m.group([gateX,0,gateZ],[0,0,0],1.26)
  for(const s of [-1,1]){
    const x=s*2.48
    g.box([x,.38,0],[.86,.75,.89],ink,.13)
    g.box([x,.79,0],[.74,.19,.72],cream,.065)
    g.box([x,1.75,0],[.44,2.1,.49],coral,.062)
    for(const y of [1.01,2.52])g.box([x,y,0],[.54,.18,.59],gold,.048)
    g.box([x,2.72,0],[.76,.22,.71],ink,.03)
    g.cyl([x,3.91,0],.142,.142,.5,cream,8)
    g.ball([x,4.17,0],[.19,.19,.19],state.restored>0?'!#fff69c':gold)
  }
  const board=g.group([0,3.26,0],[-.26,0,0])
  board.box([0,0,0],[6.76,1.76,.48],ink,.175)
  board.box([0,0,0],[6.58,1.63,.536],gold,.129)
  board.box([0,0,0],[6.39,1.5,.57],cream,.11)
  const w=3.12,h=.675
  for(const s of [-1,1])board.sign([-w*s,-h,.292*s],[w*s,-h,.292*s],[w*s,h,.292*s],[-w*s,h,.292*s])
  if(state.restored){
    for(const sign of [-1,1]){
      for(const side of [-1,1])board.box([0,sign*.721,side*.292],[6.17,.063,.05],'!#73f8e0')
      g.box([sign*2.36,1.73,.27],[.11,1.31,.04],'!#ffda79')
    }
  }
  if(!state.restored){
    const barrier=g.group([0,.46,.54])
    for(const x of [-1.12,1.12])barrier.box([x,-.12,0],[.12,.62,.22],ink)
    barrier.box([0,.07,0],[2.87,.34,.15],cream,.035)
    for(let i=-2;i<=2;i++)barrier.group([i*.565,.07,0],[0,0,-.45]).box([0,0,0],[.24,.32,.166],coral)
  }
}
function lantern(m:Builder,x:number,z:number,on:boolean){
  const g=m.group([x,.066,z])
  g.cyl([0,.19,0],.195,.128,.39,ink,8)
  g.cyl([0,1.11,0],.076,.061,1.66,ink,8)
  g.cyl([0,1.98,0],.162,.245,.21,ink,8)
  g.cyl([0,2.29,0],.204,.24,.46,on?'!#ffef87':'#abc5d4',6)
  g.cyl([0,2.62,0],.346,.091,.2,ink,8)
  g.ball([0,2.75,0],[.089,.118,.089],gold)
  g.cyl([0,1.84,0],.103,.103,.08,gold,8)
}

// A little mechanic with a hard hat, overalls, boots and a tool bag.
function mechanic(g:Builder){
  for(const s of [-1,1]){
    g.box([s*.142,.17,.052],[.248,.2,.39],ink,.064)
    g.box([s*.145,.314,0],[.213,.26,.25],'#2858a1',.036)
    g.beam([s*.25,.73,0],[s*.36,.51,.04],.103,'#ffb02c')
    g.ball([s*.36,.49,.055],[.107,.11,.115],'#a75746')
  }
  g.box([0,.631,0],[.54,.55,.44],'#2378b9',.126)
  g.box([0,.65,-.26],[.42,.43,.2],'#ba5340',.056)
  g.box([0,.61,-.374],[.21,.13,.04],gold)
  g.ball([0,1.21,0],[.428,.412,.397],'#593439',10)
  g.box([0,1.151,.2],[.677,.53,.45],'#ffbc85',.175)
  for(const x of [-.138,.138])g.ball([x,1.17,.423],[.048,.078,.031],'#282945')
  g.cyl([0,1.403,.064],.512,.49,.092,gold)
  g.ball([0,1.457,0],[.462,.328,.461],gold,10)
  g.box([0,1.735,0],[.1,.111,.296],'#fff4c4',.042)
}
function van(g:Builder,lit:boolean){
  g.box([0,.448,0],[1.09,.451,2.1],coral,.104)
  g.box([0,.966,-.42],[1.09,.78,1.248],cream,.087)
  g.box([0,.91,.523],[1,.569,.75],'#295070',.117)
  g.box([0,1.207,.51],[1.095,.132,.88],coral,.061)
  for(const s of [-1,1]){
    for(const z of [-.642,.664]){
      const wheel=g.group([s*.502,.31,z],[0,0,tau/4])
      wheel.cyl([0,0,0],.246,.246,.199,'#23384a')
      wheel.cyl([0,-s*.104,0],.128,.128,.03,cream)
    }
    g.box([s*.328,.526,1.046],[.219,.14,.08],lit?'!#fff3af':'#b0cde0',.03)
    g.box([s*.549,.941,-.413],[.015,.157,1.02],coral)
  }
}

export type Landmark={name:string,start:number,end:number,center:Vec,yaw:number,zoom:number,building:boolean}
// Only the centre changes with the code. Keep one immutable outskirts
// buffer for this planet and reuse the indices when the lights change.
let outer:{patch:Land,seed:string,mesh:Float32Array,marks:Landmark[],doors:Door[]}|undefined
function register(m:Builder,marks:Landmark[]){
  return function landmark(name:string,center:Vec,yaw:number,zoom:number,build:()=>void,building=true){
    const start=m.data.length
    build()
    marks.push({name,start,end:m.data.length,center,yaw,zoom,building})
  }
}

export function buildTown(patch:Land,seed:string,state:TownState,plan=addresses(plains(patch),patch.tone)){
  if(outer?.patch!==patch||outer.seed!==seed){
    const base=new Builder(),marks:Landmark[]=[],plain=plains(patch)
    // Keep existing Python towns stable. Other professions get their own
    // distribution of houses and trees from the same owner's globe seed.
    const region=patch.tone===14?seed:seed+':'+patch.tone
    landscape(base,plain,randomFor(region+'valley'))
    const doors:Door[]=[]
    grow(base,plain,randomFor(region+'avenues'),register(base,marks),(plan??addresses(plain,3))?.blocks,doors)
    outer={seed,patch,mesh:base.data.finish(),marks,doors}
  }
  const m=new Builder(new VertexData(outer.mesh))
  const marks=[...outer.marks]
  const landmark=register(m,marks)
  garden(m,randomFor(seed))
  landing(m)
  districts(m,state,landmark)
  if(patch.tone===14&&state.restored===4)platforms(m,plains(patch))
  const lit=state.restored>=2
  for(const side of [-1,1])strand(m,side,state.restored===4)
  landmark('Рыбацкий причал',[2.35,.15,12.36],.37,2.09,()=>harbor(m,state.restored),false)
  for(const [x,z,style,yaw,at,scale=1] of [[-5.67,-5.64,1,.08,1.17],[4.67,-5.6,0,-.08,1.46],[8.95,-5.25,2,-.18,1.58],
    [5.06,2.16,2,-.31,1.81],[9.1,2.04,0,-.32,1.69],[-9.66,-5.17,0,.07,1.63,.63]]){
    // The small cottage beside the campus crossing leaves a clear sightline.
    const block=m.group([x,.067,z],[0,yaw,0],scale)
    block.box([0,-.03,.083],[3.77,.122,3.55],walk,.05)
    landmark(style===2?'Магазин у озера':'Дом у озера',[x,1.35,z],yaw+.41,2.65,()=>cottage(block.powered(at),style,lit))
  }
  m.box([-6.15,.049,3.01],[5.87,.107,4.21],walk,.047)
  const plant=m.group([-6.15,.1,3.01])
  landmark('Подстанция у порта',[-6.15,1.85,3.01],-.38,2.14,()=>station(plant,state.power,lit))
  if(lit){
    for(let i=1;i<=8;i++){
      const origin:Vec=i<5?[-1.5,5.2,-1.08]:[.12,4.52,-1.08]
      plant.animated(i).ball(origin,[.23,.235,.21],'#ebfafb',7)
    }
  }
  lampPosts.forEach(([x,z],i)=>landmark('Фонарь № '+(i+1),[0,1.1,2.2],.64,1.73,()=>lantern(m.powered(2.04+.23*state.lamps.indexOf(String(i+1))),x,z,state.lamps.includes(String(i+1))),false))
  landmark('Въезд в Аврору',[gateX,2.72,gateZ],-.05,2.11,()=>gateway(m.powered(.26),state),false)
  van(m.powered(1.72).group([-4.59,.04,-1.27],[0,tau/4,0],.92),lit)
  for(const [x,z,d] of [[21.03,-9.96,1],[-19.56,-24.19,-1],[-30.36,-6.91,-2],[18.79,-38.41,-1],[-13.49,5.9,2]]){
    van(m.powered(1.72).group([x,.056,z],[0,d*tau/4,0],.88),lit)
  }
  // The moving vans share local coordinates. The renderer follows the streets
  // around the civic quarter, with a different starting point for each van.
  if(lit)for(let i=0;i<8;i++)van(m.powered(1.72).animated(50+i).group([0,.086,0],[0,0,0],i<4?.82:.68),true)
  const pos:Vec=state.restored===4?[.91,.11,11.02]:lit?[2.94,.04,4.12]:state.restored?[-4.67,.04,5.76]:[gateX+1.88,.124,gateZ+1.59]
  landmark('Механик',[pos[0],.85,pos[2]],-.08,3.2,()=>mechanic(m.animated(10).group(pos,[0,-.27,0],.87)),false)
  return {mesh:m.data.finish(),marks,doors:outer.doors}
}
