import {Builder,stride,VertexData,type Vec} from './CityMesh'
import type {Plain} from './CityPlains'
import {boardStart,clamp01,interval,stops,walkIn,walkOut,type Heading,type Ride} from './CityRide'
import {quays,sail,channelZ,cruises} from './quests/Waterway'
import {cityLot,cityLife} from './quests/Pier'
import {routes} from './quests/Routes'
import type {StreetPlan} from './quests/Streets'
import {rideLine,vehicle,passengerCoach} from './quests/Commute'
import type {CityLife} from './quests/CityLife'
import {pythonLot,parkMotion,streetFurniture,distantCoach,distantWalker,focusRing} from './quests/StreetModels'
import {coach,person} from './CityBusModels'
import type {View} from './CityRender'

const {sin,cos,hypot,PI,min,max,round}=Math
const paint='#ffd691',navy='#153654',teal='#18b5aa',white='!#a2fff5'
const height=(p:Plain,x:number,z:number)=>p.elevation(x,z)+.152

// For both the platform and the actors, positive side points out of the doorway.
function local({x,z,dx,dz}:Heading,side:number,along:number){
  return [x-dz*side+dx*along,z+dx*side+dz*along] as const
}
export function platforms(m:Builder,p:Plain){
  const turnX=-71,turnZ=-11
  const edge=(angle:number,r:number):Vec=>{
    const x=turnX+r*cos(angle),z=turnZ+r*sin(angle)
    return [x,height(p,x,z)-.009,z]
  }
  for(let i=0;i<32;i++){
    const a=PI*i/16,b=PI*(i+1)/16
    m.tri(edge(a,0),edge(b,3.04),edge(a,3.04),'#65748f')
    if(i%2===0)m.quad(edge(a,2.87),edge(b,2.87),edge(b,2.95),edge(a,2.95),paint)
  }
  m.cyl([14.12,.034,2],2.42,2.4,.205,'#65748f',22)
  stops.forEach((s,i)=>{
    const g=m.group([s.x,height(p,s.x,s.z),s.z],[0,Math.atan2(s.dx,s.dz),0])
    g.box([-1.45,-.042,0],[1.26,.152,4.54],'#bbc2ce',.037)
    for(let n=0;n<6;n++)g.box([-.86,.04,-1.84+.73*n],[.08,.015,.52],paint)
    // Distinctive night-bus flag and a luminous bus pictogram on both faces.
    const sign=g.group([-1.76,.04,-1.96])
    sign.cyl([0,.69,0],.053,.04,1.4,navy,7)
    sign.box([0,1.43,0],[.15,.66,.57],teal,.052)
    for(const d of [-1,1]){
      sign.box([d*.077,1.43,0],[.02,.52,.45],navy)
      sign.box([d*.092,1.46,0],[.024,.314,.345],white)
      sign.box([d*.11,1.49,0],[.02,.145,.27],navy)
      for(const b of [-1,1])sign.box([d*.11,1.31,b*.108],[.024,.11,.056],white)
    }
    sign.box([0,1.771,0],[.17,.052,.57],'!#ffce60')
    if(i===3){
      // A zebra crossing in front of the stopped bus leads to campus.
      for(let j=0;j<7;j++)g.box([.17+j*.31,.013,2.32],[.175,.017,.89],'#fff4dd')
    }else{
      const seat=g.group([-1.93,0,-.8])
      for(const k of [-.51,.51])seat.box([0,.167,k],[.22,.31,.066],navy)
      seat.box([0,.302,0],[.31,.069,1.4],'#de8f57')
      seat.box([-.137,.492,0],[.058,.29,1.4],'#fab568')
    }
  })
}

// Small, reusable templates. Only poses that appear on screen are generated.
// Moving objects have their own stream and share depth with the static town.
function make(build:(m:Builder)=>void){
  const g=new Builder(new VertexData(undefined,1536))
  build(g)
  return g.data.finish()
}
const pedestrians=[
  [4.23,-12.34,11.94,-12.34],[-3.61,-12.44,-1.54,-12.44],
  [1.81,-16.97,1.87,-13.21],[-2.2,-17.07,-2.16,-13.25],
  [16.4,-3.63,16.38,-8.71],[12.86,-8.77,12.86,-3.88],
  [12.87,-.14,12.83,4.04],[11.3,9.7,17.74,9.7],
  [9.07,12.8,9.18,15.92],[1.62,1.1,1.62,3.8],
  [-1.6,1.19,-1.63,4.04],[-.63,8.5,-.6,12.78],
  [-12.7,-8.94,-8.02,-8.95],[-27.27,-8.97,-17.23,-8.94],
  [-28.7,-12.29,-22.3,-12.28],[-22.3,-12.32,-16.9,-12.32],
  [-1.16,-21.95,9.21,-21.93],[7.38,-25.13,-6.47,-25.17],
  [16.45,-.29,27.78,-.31],[17,-3.52,25.39,-3.51],
  [-63.3,-1.77,-60.95,-1.68],[-61.06,-2.97,-61.01,-.76]
]

export function trafficScene(plain:Plain,plan?:StreetPlan){
  const walkers=new Map<number,Float32Array>()
  const coaches=new Map<string,Float32Array>()
  let stream=new Float32Array(stride*16384)
  let cursor=0
  function append(mesh:Float32Array){
    const end=cursor+mesh.length
    if(end>stream.length){
      const large=new Float32Array(max(stream.length*2,end))
      large.set(stream)
      stream=large
    }
    stream.set(mesh,cursor)
    const start=cursor
    cursor=end
    return start
  }
  function place(mesh:Float32Array,x:number,h:number,z:number,dx:number,dz:number,scale=1){
    const start=append(mesh)
    const v=stream
    for(let j=start;j<cursor;j+=stride){
      const u=v[j],w=v[j+2],a=v[j+3],b=v[j+5]
      v[j]=x+(dz*u+dx*w)*scale
      v[j+1]=h+v[j+1]*scale
      v[j+2]=z+(dz*w-dx*u)*scale
      v[j+3]=dz*a+dx*b
      v[j+5]=dz*b-dx*a
      v[j+10]=22
    }
  }
  function walker(id:number,x:number,h:number,z:number,dx:number,dz:number,step:number,size=1){
    const pose=round(step*3),key=(id%10)*10+pose
    let mesh=walkers.get(key)
    if(!mesh){
      mesh=make(g=>{
        g.cyl([0,.006,0],.193,.185,.008,'#263354',7)
        person(g,id%10,pose/3)
      })
      walkers.set(key,mesh)
    }
    const length=hypot(dx,dz)
    place(mesh,x,h,z,length?dx/length:0,length?dz/length:1,size)
  }
  function bus(r:Ride){
    const door=round(r.door*8),wheel=round((r.distance/.236)%(PI/2)*8)
    const braking=r.travel<.045||r.travel>.8
    const key=[door,wheel,r.info.onboard,braking].join('/')
    let mesh=coaches.get(key)
    if(!mesh){
      mesh=make(g=>{
        g.box([0,.004,0],[1.2,.009,3.48],'#233251')
        coach(g,door/8,r.info.onboard,wheel/8,braking)
      })
      if(coaches.size>=22)coaches.delete(coaches.keys().next().value!)
      coaches.set(key,mesh)
    }
    place(mesh,r.x,height(plain,r.x,r.z),r.z,r.dx,r.dz)
  }
  function waitAt(r:Ride,i:number,t:number){
    const stop=stops[i],here=r.station===i
    const first=here?r.boarded:0
    const total=first+r.queues[i]
    const base=here?r.offset:[0,3,7][i]+(i===2&&(r.info.second||r.station===3)?1:0)
    // Queue advances one place at a time. Walk over the sill, then reappear
    // seated behind a window exactly when the onboard counter increments.
    const since=here?r.elapsed-boardStart:-1
    const progress=min(r.enter,max(0,since/interval))
    for(let j=first;j<total;j++){
      const leg=here&&j<r.enter?clamp01((since-j*interval)/walkIn):0
      const slot=max(0,j-progress)
      const side=1.29-.92*leg
      const along=.74-min(4,slot)*.51+max(0,slot-4)*.52
      const [x,z]=local(stop,side+(slot>4?.37:0),along)
      const walking=leg>0||(progress>0&&progress<r.enter)
      const glance=sin(t*1.1+j)*.11
      const dx=slot>.4&&walking?stop.dx:stop.dz+stop.dx*glance
      const dz=slot>.4&&walking?stop.dz:-stop.dx+stop.dz*glance
      walker(base+j,x,height(plain,stop.x,stop.z)+.037+.23*clamp01((leg-.57)*2.45),z,dx,dz,walking?sin(t*12-j):0)
    }
  }
  function unload(r:Ride){
    const stop=stops[3]
    for(let j=0;j<r.leaving;j++){
      const age=r.elapsed-boardStart-j*interval
      if(age>=walkOut)continue
      // Walk out onto the pavement, round the front of the bus, then cross.
      const offset=(j%3-1)*.19
      const path=[[.37,.74,0],[1.19,.74,.57],[1.29,2.28+offset,1.43],[-2.66,2.33+offset,3.28],
        [-5.95,1.76+offset,4.87],[-7.13,1.76+offset,walkOut]]
      let k=1
      while(k<path.length-1&&path[k][2]<age)k++
      const [a,b,start]=path[k-1],[u,v,end]=path[k]
      const f=clamp01((age-start)/(end-start))
      const [x,z]=local(stop,a+(u-a)*f,b+(v-b)*f)
      const h=height(plain,x,z)+.235*clamp01(1-age*3)+.033*clamp01(2.07-age)+.37*clamp01((age-4.9)*5)
      walker((r.info.second?8:0)+j,x,h,z,v-b,u-a,sin(age*12))
    }
  }
  // Static lots already live in world coordinates. Copy their cached buffers
  // as-is rather than rotating houses, ground tiles and shops every frame.
  const blocks:{block:StreetPlan['blocks'][number],key:string,mesh:Float32Array}[]=[]
  const fleet=new Map<string,Float32Array>()
  const cabins:{key:string,mesh:Float32Array}[]=[]
  const farWalkers:Float32Array[]=[]
  let docks:{n:number,mesh:Float32Array}|undefined
  let parcel:Float32Array|undefined
  let personRing:Float32Array|undefined,carRing:Float32Array|undefined

  function freight(line:StreetPlan,mode:'van'|'bike'|'robot',time:number,origin:number,id:number,view:View,radius:number){
    const car=rideLine(line,time,0,origin)
    if(hypot(car.x-view.x,car.z-view.z)>radius+5)return
    const key=mode+'-'+car.parked
    if(!fleet.has(key))fleet.set(key,make(g=>vehicle(g,mode,0,car.parked)))
    const y=plain.elevation(car.x,car.z)+.166
    place(fleet.get(key)!,car.x,y,car.z,car.dx,car.dz,.82)
    if(car.stop<0||view.zoom<.38)return
    // Deliver parcels on the venue side, even on the return trip.
    const b=line.blocks[car.stop],s=sin(b.yaw),c=cos(b.yaw)
    const f=clamp01((car.exchange-.045)/.89)
    const along=mode==='van'?-.87:0
    const side=car.dx*c-car.dz*s<0?-1:1
    const endX=car.x+car.dx*along+car.dz*side*.53
    const endZ=car.z+car.dz*along-car.dx*side*.53
    const dx=b.x+s*3.1+1.13*c-endX,dz=b.z+c*3.1-1.13*s-endZ
    const x=endX+dx*f,z=endZ+dz*f,h=y+(b.y-y)*f
    walker(id,x,h,z,dx,dz,sin(22*f))
    parcel??=make(g=>{
      g.box([0,0,0],[.315,.266,.294],'#eb9743')
      g.box([0,0,0],[.08,.274,.3],'!#ffda79')
    })
    place(parcel,x+.09*dx,h+.41,z+.09*dz,0,1)
  }

  return (view:View,t:number,phase:number,r:Ride|undefined,id:number,n?:number,sketch?:string,tripTime=t,origin=0,life?:CityLife)=>{
    cursor=0
    const radius=18/view.zoom
    const near=(x:number,z:number)=>hypot(x-view.x,z-view.z)<radius+5
    const line=life?.plan??plan
    const python=id===14
    const stage=python?life?.level:n??life?.level
    if(line&&stage!==undefined){
      const mode=routes[id]?.traffic
      if(cruises[id]&&near(plain.river(channelZ),channelZ)){
        if(!docks||docks.n!==stage)docks={n:stage,mesh:make(g=>quays(g,plain,id,stage))}
        place(docks.mesh,0,0,0,0,1)
        if(view.zoom>.18)place(make(g=>sail(g,plain,id,stage,t)),0,0,0,0,1)
      }
      for(const [index,b] of line.blocks.entries()){
        if(!near(b.x,b.z))continue
        const picture=index===0?sketch:undefined
        const key=id+':'+stage+':'+(life?.level??-1)+':'+(picture??'')
        let saved=blocks[index]
        if(!saved||saved.block!==b||saved.key!==key){
          const mesh=make(world=>{
            const g=world.group([b.x,b.y,b.z],[0,b.yaw,0]).animated(22)
            if(python)pythonLot(g,index,stage)
            else cityLot(g,id,index,stage,picture)
            if(life)streetFurniture(g,life.effects[index],python)
          })
          saved={block:b,key,mesh}
          blocks[index]=saved
        }
        append(saved.mesh)
        if(view.zoom<.26||python&&(index!==0||stage<3))continue
        const motion=make(g=>{
          if(python)parkMotion(g,t)
          else cityLife(g,id,index,stage,t)
        })
        place(motion,b.x,b.y,b.z,sin(b.yaw),cos(b.yaw))
      }
      if(stage&&view.zoom>.16&&(mode==='van'||mode==='robot'||mode==='bike')){
        freight(line,mode,tripTime,origin,id,view,radius)
      }
    }
    if(life){
      for(const person of life.people){
        const {id:resident,phase,x,y,z,dx,dz,pace}=person
        if(phase==='home'||phase==='inside'&&!(python&&person.dest===0)||phase==='aboard'||!near(x,z))continue
        const focused=life.focus===resident
        if(view.zoom<.16&&!focused)continue
        if(view.zoom<.46&&!focused){
          const color=resident%10
          farWalkers[color]??=make(g=>distantWalker(g,color))
          place(farWalkers[color],x,y,z,0,1)
        }else walker(resident,x,y,z,dx,dz,pace)
        if(focused){
          personRing??=make(g=>focusRing(g,false))
          place(personRing,x,y,z,0,1,max(1.05,.48/view.zoom))
        }
      }
      for(let i=0;i<life.cars.length;i++){
        const {mode,pose,riders}=life.cars[i]
        const {x,z,dx,dz,parked}=pose
        if(!near(x,z))continue
        const focused=life.focus>=0&&riders.some(p=>p.id===life.focus)
        const y=plain.elevation(x,z)+.166
        if(view.zoom<.43&&!focused){
          const key='far-'+mode+'-'+parked
          if(!fleet.has(key))fleet.set(key,make(g=>distantCoach(g,mode,parked)))
          place(fleet.get(key)!,x,y,z,dx,dz,.82)
        }else{
          // Only the latest cabin per vehicle survives. Cache invalidation
          // includes seat order, so nobody keeps the previous rider's coat.
          const colors=riders.map(p=>p.id%10)
          const key=mode+'-'+parked+'-'+colors.join('')
          if(cabins[i]?.key!==key)cabins[i]={key,mesh:make(g=>passengerCoach(g,mode,colors,parked))}
          place(cabins[i].mesh,x,y,z,dx,dz,.82)
        }
        if(focused){
          carRing??=make(g=>focusRing(g,true))
          place(carRing,x,y,z,dx,dz,max(1,.24/view.zoom))
        }
      }
    }
    if(r){
      if(near(r.x,r.z))bus(r)
      for(let i=0;i<3;i++)if(near(stops[i].x,stops[i].z))waitAt(r,i,t)
      if(r.exit&&near(stops[3].x,stops[3].z))unload(r)
    }
    if(phase>=1.8&&view.zoom>.19){
      pedestrians.forEach(([a,b,x,z],i)=>{
        if(i===12&&r||i>=7&&i<=11&&phase<3.6)return
        const dist=hypot(a-x,b-z)
        const f=(t*(.86+.16*(i%4))/dist+i*.79)%2,s=f<1?1:-1
        const u=f<1?f:2-f
        const px=a+(x-a)*u,pz=b+(z-b)*u
        if(!near(px,pz))return
        const h=i===20||i===21?plain.elevation(-62,-5)+.28:i===7||i===8?.176:i===11?.128:.105
        walker(i+2,px,h,pz,s*(x-a),s*(z-b),sin(t*9+i),.91)
      })
    }
    return stream.subarray(0,cursor)
  }
}
