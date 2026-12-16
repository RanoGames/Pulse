import type {Plain} from '../CityPlains'
import {streetCurves} from '../CityGrowth'
import type {View} from '../CityRender'

const {cos,sin,hypot,abs,max,min}=Math
export type Block={x:number,z:number,yaw:number,y:number,at:number,road:number}
export type StreetPlan={blocks:Block[],path:{x:number,z:number,d:number}[],road:number}

// The first lot should be close to the place in the story. Other stops share
// its real road, including the river crossings and the approach to the park.
// [avenue, preferred x, preferred z] keyed by the profession on this planet.
const neighborhoods:Record<number,number[]>={
  1:[2,-48,-65],2:[0,-93,-16],3:[0,-57,-16],4:[3,17,-61],5:[9,-81,26],
  6:[1,-62,-41],7:[9,-50,21],8:[7,39,-75],9:[4,-24,-75],10:[6,93,-49],
  11:[3,14,-78],12:[5,64,-6],13:[1,-89,-46],15:[6,57,-46],16:[4,32,-77],
  17:[7,60,-99],18:[5,69,-6],19:[5,52,-7],20:[2,-34,-54],21:[6,67,-46],
  22:[3,31,-95],23:[0,-44,-10],24:[5,53,-4],25:[9,-98,31],26:[1,-100,-42],
  27:[9,-32,7],28:[6,75,-48],29:[4,-61,-78],30:[7,80,-99],31:[2,-53,-96],
  32:[4,69,-74],33:[1,-45,-38],34:[3,13,-55],35:[7,99,-88],36:[4,99,-61]
}
function calculate(road:number){
  const lane=streetCurves[road]
  const spots:Block[]=[]
  for(let i=3;i<lane.length-3;i++)for(const side of [1,-1]){
    const a=lane[i],c=-a.dx*side,s=a.dz*side
    const x=a.x-s*(a.r+3.99),z=a.z-c*(a.r+3.99)
    if(abs(x)>114||z< -109||z>39||abs(x)<39&&z> -47||abs(x)<21&&z> -50||
      abs(abs(x)-39.62)<12&&abs(z+27.98)<9||hypot(x+62,z+5)<12.9||
      hypot(x+71,z+11)<9.2||hypot(x+59,z+11)<9.2)continue
    // Reject intersections and bends cutting through any corner of the lot.
    if(streetCurves.some((line,k)=>line.some(p=>{
      const dx=p.x-x,dz=p.z-z
      if(abs(dx)>9||abs(dz)>9)return false
      const u=abs(dx*c-dz*s),v=abs(dx*s+dz*c)
      return u<(k===road?5.4:5.7+p.r)&&v<3.36+p.r
    })))continue
    spots.push({x,z,yaw:Math.atan2(s,c),at:i,y:0,road})
  }
  return spots
}
const cache=new Map<number,ReturnType<typeof calculate>>()
function options(p:Plain,road:number){
  if(!cache.has(road))cache.set(road,calculate(road))
  const spots=cache.get(road)!
  const valid:Block[]=[]
  for(const a of spots){
    let high=-Infinity,low=Infinity
    const s=sin(a.yaw),c=cos(a.yaw)
    for(const i of [-5.45,0,5.45])for(const j of [-3.44,0,3.54]){
      const x=a.x+c*i+s*j,z=a.z-s*i+c*j
      const h=p.elevation(x,z)
      if(p.land(x,z)<.62)low=-Infinity
      high=max(high,h)
      low=min(low,h)
    }
    if(high-low<.93)valid.push({...a,y:high+.15})
  }
  return {valid}
}
// Curves share knots at crossings. Keep their true sampled geometry when
// finding a path, so a courier cannot cut a corner through a house or river.
type Node={x:number,z:number,links:Set<Node>}
function network(){
  const nodes=new Map<string,Node>()
  return streetCurves.map(line=>{
    let prev:Node|undefined
    return line.map(({x,z})=>{
      const k=x.toFixed(3)+' '+z.toFixed(3)
      let node=nodes.get(k)
      if(!node){node={x,z,links:new Set()};nodes.set(k,node)}
      if(prev){node.links.add(prev);prev.links.add(node)}
      prev=node
      return node
    })
  })
}
let streets:Node[][]
export function addresses(p:Plain,id:number):StreetPlan|undefined{
  if(id===14)return
  streets??=network()
  const [first,px,pz]=neighborhoods[id]
  const all=streetCurves.flatMap((_,i)=>options(p,i).valid)
  const rank=(a:Block)=>hypot(a.x-px,a.z-pz)+(a.road===first?0:4)+2.5*cos(a.at*1.1+id)
  all.sort((a,b)=>rank(a)-rank(b))
  const nearest=(b:Block)=>streets[b.road][b.at]
  for(const a of all){
    const from=nearest(a)
    const parents=new Map<Node,Node>(),dist=new Map<Node,number>([[from,0]])
    const queue=[from]
    for(const node of queue){
      for(const q of node.links){
        const d=dist.get(node)!+hypot(q.x-node.x,q.z-node.z)
        if(dist.has(q)||d>86)continue
        queue.push(q);parents.set(q,node);dist.set(q,d)
      }
    }
    function chain(b:Block){
      const leg=[nearest(b)]
      while(leg.at(-1)!==from)leg.push(parents.get(leg.at(-1)!)!)
      return leg
    }
    const two=all.filter(b=>hypot(a.x-b.x,a.z-b.z)>21&&dist.has(nearest(b)))
    const score=(b:Block)=>abs(dist.get(nearest(b))!-35)+4*sin(b.at*.64+id)+.55*rank(b)
    two.sort((u,v)=>score(u)-score(v))
    for(const b of two){
      const left=chain(b)
      const c=two.find(q=>hypot(q.x-b.x,q.z-b.z)>21&&chain(q).at(-2)!==left.at(-2))
      if(!c)continue
      const nodes=left.concat(chain(c).reverse().slice(1))
      let d=0
      const path=nodes.map(({x,z},i)=>{
        if(i)d+=hypot(x-nodes[i-1].x,z-nodes[i-1].z)
        return {x,z,d}
      })
      const blocks=[{...a,at:left.length-1},{...b,at:0},{...c,at:path.length-1}]
      return {road:a.road,blocks,path}
    }
  }
  throw Error('Нет трёх связанных участков')
}
export function addressView(plan:StreetPlan,site:number):View{
  const {x,y,z,yaw}=plan.blocks[site]
  return {x:x+.6*sin(yaw),y:y+.85,z:z+.6*cos(yaw),tilt:Math.PI/4,yaw:yaw+.17,zoom:1.55}
}
export function lineView(plan:StreetPlan):View{
  const xs=plan.blocks.map(b=>b.x),zs=plan.blocks.map(b=>b.z)
  const w=max(...xs)-min(...xs),h=max(...zs)-min(...zs)
  return {x:(min(...xs)+max(...xs))/2,z:(min(...zs)+max(...zs))/2,y:1.4,yaw:0,tilt:Math.PI/4,zoom:min(20/(w+12),15/(h+14))}
}
