import {streetCurves} from '../CityGrowth'
import type {Plain} from '../CityPlains'
import type {StreetPlan} from './Streets'

export type Point={x:number,z:number,y:number}
export type Door={door:Point,yaw:number,road:number,at:number,side:number,stoop:Point,foot:Point}
export type Home={door:Point,yaw:number,stop:number,walk:Point[],length:number}

type Coord={x:number,z:number}
type Curb=Coord&{road:number,key:string,height:number,links:Curb[]}
const distance=(a:Coord,b:Coord)=>Math.hypot(a.x-b.x,a.z-b.z)
const knot=({x,z}:Coord)=>x.toFixed(3)+' '+z.toFixed(3)

// Each side has its own chain of pavement vertices. Connect the chains of
// different roads only where their original centre lines share a junction.
function pavements(){
  const junctions=new Map<string,Curb[]>()
  function link(a:Curb,b:Curb){a.links.push(b);b.links.push(a)}
  return streetCurves.map((line,road)=>[-1,1].map(side=>{
    let prev:Curb|undefined
    return line.map(({x,z,dx,dz,r},i)=>{
      // Step around the marker posts placed by CityGrowth, away from the rail.
      const post=(i-1)/(road<10?4:7)
      const lamp=Number.isInteger(post)&&(post%2===0?1:-1)===side
      const offset=side*(r-(lamp?.435:.285))
      const key=knot({x,z}),height=lamp?.121+road*.0013:.084+road*.0008
      const node:Curb={x:x-dz*offset,z:z+dx*offset,road,key,height,links:[]}
      if(prev)link(prev,node)
      prev=node
      const others=junctions.get(key)??[]
      for(const other of others)if(other.road!==road)link(other,node)
      others.push(node)
      junctions.set(key,others)
      return node
    })
  }))
}
let streets:ReturnType<typeof pavements>

function stopAt(plan:StreetPlan,stop:number){
  streets??=pavements()
  const b=plan.blocks[stop],centre=plan.path[b.at]
  const lane=streetCurves[b.road],at=lane.findIndex(p=>distance(centre,p)<.003)
  const sin=Math.sin(b.yaw),cos=Math.cos(b.yaw)
  const side=sin*lane[at].dz-cos*lane[at].dx>0?1:0
  const near=streets[b.road][side][at],far=streets[b.road][1-side][at]
  const platform={x:b.x+3.05*sin,z:b.z+3.05*cos,y:b.y}
  const across=(u:Coord)=>(u.x-b.x)*cos-(u.z-b.z)*sin
  const front=(x:number,z:number)=>({x:b.x+x*cos+z*sin,z:b.z-x*sin+z*cos,y:b.y})
  return {near,far,platform,across,front,roadZ:lane[at].r+3.99}
}
type Stop=ReturnType<typeof stopAt>

// One reverse search from the stop serves all the houses in its neighbourhood.
// For inter-stop walks the allowed knots follow the actual bus line instead.
function search({near,far}:Stop,limit:number,allowed?:Set<string>){
  const costs=new Map<Curb,number>([[near,0],[far,distance(near,far)]])
  const next=new Map<Curb,Curb>([[far,near]])
  const queue=[near,far]
  while(queue.length){
    queue.sort((a,b)=>costs.get(b)!-costs.get(a)!)
    const u=queue.pop()!
    for(const v of u.links){
      if(allowed&&!allowed.has(v.key))continue
      const cost=costs.get(u)!+distance(u,v)
      if(cost>limit||cost>=(costs.get(v)??Infinity))continue
      costs.set(v,cost)
      next.set(v,u)
      if(!queue.includes(v))queue.push(v)
    }
  }
  function path(first:Curb){
    const chain:Curb[]=[]
    for(let node:Curb|undefined=first;node;node=next.get(node))chain.push(node)
    return chain
  }
  return {costs,path}
}

function pavement(node:Curb,plain:Plain):Point{
  const {x,z}=node
  return {x,z,y:plain.elevation(x,z)+(node.links.length>2?.17:node.height)}
}

// Trim the last few knots to enter the platform diagonally from the actual
// walking direction. The curb lip and the waiting area have the same height.
function approach(chain:Curb[],{near,far,platform,front,across,roadZ}:Stop,plain:Plain){
  const crossing=chain.at(-2)===far
  const end=crossing?far:near
  if(crossing)chain.pop()
  while(chain.length>1&&distance(chain.at(-1)!,end)<(crossing?3.5:3.1))chain.pop()
  const x0=across(chain.at(-1)!)
  const tail=[front(Math.sign(x0)*.62,3.595),platform]
  if(crossing){
    const {x,z}=front(x0*.73,roadZ)
    tail.unshift({x,z,y:plain.elevation(x,z)+.126+near.road*.0013})
  }
  return tail
}

function approaches(plan:StreetPlan,stop:number,plain:Plain,doors:Door[]):Home[]{
  const target=stopAt(plan,stop)
  const {costs,path}=search(target,65)
  const result:Home[]=[]
  for(const entry of doors){
    const first=streets[entry.road][entry.side>0?1:0][entry.at]
    if(!costs.has(first))continue
    const {door,stoop,foot,yaw}=entry
    const chain=path(first)
    const end=approach(chain,target,plain)
    const walk=[door,stoop,foot,...chain.map(node=>pavement(node,plain)),...end]
    let length=0
    for(let i=1;i<walk.length;i++)length+=distance(walk[i-1],walk[i])
    result.push({door,yaw,stop,walk,length})
  }
  return result.sort((a,b)=>a.length-b.length)
}

export function homes(doors:Door[],plan:StreetPlan,plain:Plain):Home[]{
  const nearby=plan.blocks.map((_,stop)=>approaches(plan,stop,plain,doors))
  const used=new Set<Point>(),result:Home[]=[]
  // Alternate stops so their catchment areas can overlap without assigning
  // a resident twice or exhausting the houses closest to the next stop.
  for(let i=0;i<12;i++)for(const candidates of nearby){
    const home=candidates.find(h=>!used.has(h.door))
    if(home){used.add(home.door);result.push(home)}
  }
  return result
}

export function betweenStops(plan:StreetPlan,from:number,to:number,plain:Plain):Point[]{
  if(from===to)return [stopAt(plan,from).platform]
  if(from>to)return betweenStops(plan,to,from,plain).reverse()
  const start=stopAt(plan,from),finish=stopAt(plan,to)
  const a=plan.blocks[from].at,b=plan.blocks[to].at
  const allowed=new Set(plan.path.slice(Math.min(a,b),Math.max(a,b)+1).map(knot))
  const {path,costs}=search(finish,Infinity,allowed)
  const cost=(n:Curb)=>costs.get(n)??Infinity
  const cross=cost(start.far)+distance(start.near,start.far)<cost(start.near)
  const chain=path(cross?start.far:start.near)
  if(cross)chain.unshift(start.near)
  const end=approach(chain,finish,plain)
  const begin=approach(chain.reverse(),start,plain).reverse()
  return [...begin,...chain.reverse().map(node=>pavement(node,plain)),...end]
}
