import type {Plain} from '../CityPlains'
import {betweenStops,type Point,type Home} from './Footways'
import {rideLine} from './Commute'
import {routes} from './Routes'
import {consequence} from './Consequences'
import type {StreetPlan} from './Streets'

export type LifeInfo={
  name:string,phase:string,action:string,from:string,to:string,returning:boolean,rate:number,
  tracking:boolean,mode:string,occupancy:number,capacity:number,waiting:number,walking:number,
  aboard:number,arrivals:number,total:number,stops:{name:string,waiting:number,queue:number,visits:number}[],
  level:number,eta:number,available:number,meeting?:{site:number,count:number,arrived:number}
}

type Phase='home'|'out'|'waiting'|'boarding'|'aboard'|'leaving'|'walk'|'queue'|'inside'|'back'
export type Resident=Point&{
  id:number,name:string,home:Home,phase:Phase,dx:number,dz:number,pace:number,speed:number,
  returning:boolean,dest:number,car:number,until:number,since:number,journeys:number,
  path:Point[],node:number,foot:boolean,origin:Point
}
type Car={
  pose:ReturnType<typeof rideLine>,mode:'bus'|'tram'|'taxi',riders:Resident[],
  capacity:number,slot:number,accepting:boolean
}
const {sin,cos,hypot,min,max,floor}=Math
const first=['Мира','Глеб','Анна','Марк','Алиса','Тимур','Софья','Дима','Яна','Лев','Соня','Павел']
const family=['К.','С.','Р.','Т.','Ю.','А.','М.','Д.','Л.']
const dt=1/20
const noChanges=()=>({demand:0,walk:0,access:0,service:0,transit:0})
const origin=(p:Resident)=>p.returning?p.dest:p.home.stop
const target=(p:Resident)=>p.returning?p.home.stop:p.dest
const position=({x,y,z}:Point)=>({x,y,z})
function go(p:Resident,to:Point,distance:number){
  const x=to.x-p.x,z=to.z-p.z,span=hypot(x,z)
  if(span>.001){p.dx=x/span;p.dz=z/span}
  if(span<=distance){Object.assign(p,to);return true}
  p.x+=p.dx*distance;p.z+=p.dz*distance;p.y+=(to.y-p.y)*distance/span
  return false
}

// One population and one fixed-step clock per open game. Camera, boarding,
// seat colours and the counters all read these same objects.
export class CityLife {
  readonly people:Resident[]=[]
  readonly cars:Car[]=[]
  readonly effects=[noChanges(),noChanges(),noChanges()]
  readonly visits=[0,0,0]
  readonly queues:Resident[][]=[[],[],[]]
  readonly lines:Resident[][]=[[],[],[]]
  readonly names:string[]
  readonly mode:Car['mode']
  readonly freight:boolean
  readonly plan:StreetPlan
  readonly id:number
  private plain:Plain
  private paths:Point[][][]
  private randomState=0
  private tick=0
  private remainder=0
  private desired=3
  private lastPick=-1
  private bestLevel=-1
  private meeting?:{site:number,count:number,coming:Set<number>}
  focus=-1
  level=-1
  get time(){return this.tick*dt}
  constructor(id:number,plan:StreetPlan,plain:Plain,houses:Home[],seed:string,level:number){
    this.id=id;this.plan=plan;this.plain=plain
    const route=routes[id],mode=route?.traffic
    this.names=route?.names??['Парк','Жилой квартал','Колледж']
    this.mode=mode==='taxi'||mode==='tram'?mode:'bus'
    this.freight=mode==='van'||mode==='bike'||mode==='robot'
    for(const c of seed+'-'+id)this.randomState=Math.imul(this.randomState,31)+c.charCodeAt(0)|0
    this.paths=plan.blocks.map((_,i)=>plan.blocks.map((_,j)=>i===j?[]:betweenStops(plan,i,j,plain)))
    // Three household members have independent departure times and speeds.
    for(let n=0;n<3;n++)for(const home of houses){
      const id=this.people.length
      const k=(id*37+13)%(first.length*family.length)
      this.people.push({...home.door,id,home,name:first[k%first.length]+' '+family[floor(k/first.length)],
        phase:'home',dx:sin(home.yaw),dz:cos(home.yaw),pace:0,speed:1.55+this.random()*.54,
        returning:false,dest:0,car:-1,until:n*42+this.random()*42,since:0,journeys:0,
        path:[],node:0,foot:false,origin:home.door})
    }
    this.apply(level)
    // Let the first departures fill the streets before the first rendered frame.
    this.advance(28)
  }
  private random(){
    this.randomState=(Math.imul(this.randomState,1664525)+1013904223)>>>0
    return this.randomState/4294967296
  }
  private local(i:number,u:number,v:number):Point{
    const b=this.plan.blocks[i],s=sin(b.yaw),c=cos(b.yaw)
    return {x:b.x+c*u+s*v,y:b.y,z:b.z-s*u+c*v}
  }
  private entry(i:number){return this.local(i,0,this.id===14?.25:2.43)}
  private capacity(){return this.mode==='taxi'?2:min(8,5+this.effects.reduce((n,e)=>n+e.access,0))}
  apply(level:number){
    level=max(0,min(10,level))
    if(this.level===level)return
    const before=this.bestLevel
    this.bestLevel=max(before,level)
    this.level=level
    for(let i=0;i<3;i++)this.effects[i]=noChanges()
    for(let n=0;n<level;n++){
      const {site,kind}=consequence(this.id,n)
      this.effects[site][kind]++
    }
    // A withdrawn service runs to the last passenger's destination.
    this.desired=3+min(2,this.effects.reduce((sum,e)=>sum+e.transit,0))
    const slots=this.freight?[.5,1.5,2.5,1,2]:[0,1,2,.5,1.5]
    for(let i=0;i<this.desired;i++){
      const slot=slots[i]
      this.cars[i]??={pose:rideLine(this.plan,this.time,slot),mode:this.mode,riders:[],capacity:this.capacity(),slot,accepting:true}
    }
    this.cars.forEach((car,i)=>{car.accepting=i<this.desired})
    // Attract visitors from their homes. Never teleport a person already en route.
    if(before>=0&&level>before)for(let n=before;n<level;n++){
      const {kind,site}=consequence(this.id,n)
      if(kind==='demand'||kind==='walk'){
        const idle=this.people.filter(p=>p.phase==='home'&&p.home.stop!==site)
          .sort((a,b)=>a.home.length-b.home.length)
        for(const p of idle.slice(0,kind==='demand'?5:3))this.depart(p,site,kind==='walk')
      }
    }
  }
  // A local invitation is an experiment with real demand. Guests join the
  // same queues as commuters and count only when they reach the entrance.
  invite(site:number){
    if(!this.plan.blocks[site]||this.meeting?.coming.size)return
    const idle=this.people.filter(p=>p.phase==='home'&&p.id!==this.focus)
    const guests:Resident[]=[]
    for(const offset of [1,2,0]){
      const group=idle.filter(p=>p.home.stop===(site+offset)%3)
        .sort((a,b)=>a.home.length-b.home.length)
      guests.push(...group.slice(0,offset?3:2))
    }
    if(!guests.length)return
    this.meeting={site,count:guests.length,coming:new Set(guests.map(g=>g.id))}
    for(const p of guests)this.depart(p,site)
  }
  followGuest(){
    const next=this.meeting&&Array.from(this.meeting.coming).find(id=>id!==this.focus)
    if(next!==undefined)this.focus=next
    else if(this.meeting?.coming.size)this.focus=[...this.meeting.coming][0]
  }
  private phase(p:Resident,phase:Phase){
    p.phase=phase;p.since=this.time;p.pace=0;p.origin=position(p)
  }
  private path(p:Resident,phase:Phase,path:Point[]){
    this.phase(p,phase);p.path=path;p.node=0
  }
  private depart(p:Resident,choice?:number,foot?:boolean){
    const from=p.home.stop
    const weights=this.effects.map((e,i)=>(i===from?.32:1)*(1+e.demand*.85+e.access*.16)/(1+this.lines[i].length*.24))
    // The local venue is within walking distance of this home.
    const draw=this.random()*(weights[0]+weights[1]+weights[2])
    p.dest=choice??(draw<weights[0]?0:draw<weights[0]+weights[1]?1:2)
    p.returning=false
    p.foot=foot??this.preferWalk(p)
    this.path(p,'out',p.home.walk)
  }
  private preferWalk(p:Resident){
    const a=origin(p),b=target(p)
    if(a===b)return true
    const d=Math.abs(this.plan.path[this.plan.blocks[a].at].d-this.plan.path[this.plan.blocks[b].at].d)
    const lights=this.effects[a].walk+this.effects[b].walk
    return this.random()<min(.87,(.08+lights*.26+this.queues[a].length*.035)*min(1,42/d))
  }
  private atStop(p:Resident){
    const a=origin(p),b=target(p)
    if(a===b)this.arrive(p)
    else if(p.foot)this.path(p,'walk',this.paths[a][b])
    else{
      this.phase(p,'waiting')
      this.queues[a].push(p)
    }
  }
  private arrive(p:Resident){
    if(p.returning)this.path(p,'back',p.home.walk.slice().reverse())
    else{
      this.phase(p,'queue')
      this.lines[p.dest].push(p)
    }
  }
  private enter(p:Resident){
    this.visits[p.dest]++
    this.meeting?.coming.delete(p.id)
    this.phase(p,'inside')
    p.until=this.time+4+this.random()*5
  }
  // Standing near the front is not enough. The vehicle has to be going
  // towards the rider's destination, including both directions at stop 0.
  private serves(p:Resident,pose:Car['pose']){
    return pose.stop===origin(p)&&(pose.stop!==0||pose.nextStop===target(p))
  }
  private door(car:Car){
    const {x,z,dx,dz,stop}=car.pose
    const b=this.plan.blocks[stop],taxi=car.mode==='taxi'
    const side=((b.x-x)*dz-(b.z-z)*dx>0?1:-1)*(taxi?.54:.63)*.82
    const along=(taxi?-.30:.74)*.82
    return {x:x+dx*along+dz*side,z:z+dz*along-dx*side,y:this.plain.elevation(x,z)+.37}
  }
  private updateCar(car:Car,i:number){
    const prev=car.pose
    car.pose=rideLine(this.plan,this.time,car.slot)
    const {stop,exchange}=car.pose
    let reserved=0
    for(const p of this.people)if(p.car===i&&p.phase==='boarding')reserved++
    car.capacity=max(this.capacity(),car.riders.length+reserved)
    if(stop<0)return
    if(stop!==prev.stop){
      let stagger=0
      for(const p of car.riders.slice())if(target(p)===stop){
        car.riders.splice(car.riders.indexOf(p),1)
        Object.assign(p,this.door(car))
        this.phase(p,'leaving')
        p.until=this.time+.77+stagger*.105
        p.car=-1
        stagger++
      }
    }
    const e=this.effects[stop]
    if(!car.accepting||exchange<.34/(1+e.service*.3)||exchange>.56)return
    // Reserve seats before starting the walk through the door. Take the
    // first eligible passengers, leaving overflow for the next departure.
    const queue=this.queues[stop]
    let free=car.capacity-car.riders.length-reserved
    let stagger=0
    for(let j=0;j<queue.length&&free>0;){
      const p=queue[j]
      if(!this.serves(p,car.pose)){j++;continue}
      queue.splice(j,1)
      p.car=i;free--
      this.phase(p,'boarding')
      p.until=this.time+min(.72+stagger*.08,2.14*(1-exchange)-.09)
      stagger++
    }
  }
  private updatePerson(p:Resident){
    const t=this.time
    p.pace=sin(t*11+p.id*1.21)
    switch(p.phase){
      case 'home':
        if(t>=p.until)this.depart(p)
        return
      case 'inside':
        // The park has no interior. Keep its visitors on the paths by the fountain.
        if(this.id===14&&p.dest===0){
          const side=p.id%2?1:-1
          const distance=.68+(p.id%5)*.51
          const leaving=p.until-t<1.6
          const u=leaving?0:side*distance
          const v=-1.52+(p.id%3-1)*.24
          const path=this.local(0,t-p.since<1.6/p.speed?0:u,v)
          path.y+=.05
          if(go(p,path,p.speed*dt))p.pace=0
        }
        if(t>=p.until){
          p.returning=true;p.foot=this.preferWalk(p)
          this.path(p,'out',[this.entry(p.dest),this.local(p.dest,0,3.05)])
        }
        return
      case 'waiting':{
        const a=origin(p),q=this.queues[a],slot=q.indexOf(p)
        // People unwilling to keep waiting walk the same street to their destination.
        if(t-p.since>33+p.id%14){
          q.splice(slot,1);p.foot=true;this.atStop(p);return
        }
        const u=.58+(slot%7)*.53
        const v=3.31-(floor(slot/7)%2)*.38
        if(go(p,this.local(a,u,v),dt*2)){
          p.pace=0;p.dx=sin(this.plan.blocks[a].yaw);p.dz=cos(this.plan.blocks[a].yaw)
        }
        return
      }
      case 'boarding':
      case 'leaving':{
        const entering=p.phase==='boarding',car=this.cars[p.car]
        const dest=entering?this.door(car):this.local(target(p),-.32,3.05)
        const f=min(1,max(0,1-(p.until-t)/.72))
        const x=dest.x-p.origin.x,z=dest.z-p.origin.z
        p.dx=x;p.dz=z
        p.x=p.origin.x+x*f;p.z=p.origin.z+z*f;p.y=p.origin.y+(dest.y-p.origin.y)*f
        if(t+1e-8>=p.until){
          if(entering){car.riders.push(p);this.phase(p,'aboard')}
          else this.arrive(p)
        }
        return
      }
      case 'aboard':{
        const {x,z,dx,dz}=this.cars[p.car].pose
        p.x=x;p.z=z;p.y=this.plain.elevation(x,z)+.39;p.dx=dx;p.dz=dz
        return
      }
      case 'queue':{
        const site=p.dest,line=this.lines[site],slot=line.indexOf(p)
        const {service,access}=this.effects[site]
        const admit=slot<=access&&t-p.since>=2.9/(1+service*.72)
        const goal=admit?this.entry(site):this.local(site,-.47-(slot%8)*.5,2.88+floor(slot/8)*.38)
        if(go(p,goal,dt*p.speed)){
          p.pace=0
          if(admit){line.splice(slot,1);this.enter(p)}
          else{p.dx=-sin(this.plan.blocks[site].yaw);p.dz=-cos(this.plan.blocks[site].yaw)}
        }
        return
      }
      default:{
        if(p.node<p.path.length&&!go(p,p.path[p.node],p.speed*dt))return
        if(++p.node<p.path.length)return
        if(p.phase==='out')this.atStop(p)
        else if(p.phase==='walk')this.arrive(p)
        else{
          this.phase(p,'home');p.journeys++
          p.until=t+34+this.random()*69
        }
      }
    }
  }
  advance(seconds:number){
    this.remainder+=seconds
    while(this.remainder+1e-9>=dt){
      this.tick++;this.remainder-=dt
      this.cars.forEach((car,i)=>this.updateCar(car,i))
      for(const p of this.people)this.updatePerson(p)
      while(this.cars.length>this.desired){
        const i=this.cars.length-1
        if(this.people.some(p=>p.car===i))break
        this.cars.pop()
      }
    }
  }
  // Prefer a neighbour about to leave who can reach the next service.
  // Choosing one never clears a queue or gives them priority when boarding.
  nextResident(){
    let best:Resident|undefined,dest=-1,score=Infinity
    const available=this.people.filter(p=>p.phase==='home'&&p.id!==this.lastPick)
    const byStop=this.plan.blocks.map((_,i)=>available.filter(p=>p.home.stop===i))
    for(const car of this.cars){
      if(!car.accepting)continue
      let prev=-1
      for(let t=3;t<35;t+=.25){
        const {stop,nextStop}=rideLine(this.plan,this.time+t,car.slot)
        if(stop<0||stop===prev)continue
        prev=stop
        for(const p of byStop[stop]){
          const slack=t-p.home.length/p.speed-.35
          if(slack<.65)continue
          const cost=t+Math.abs(slack-2)*1.6+this.queues[stop].length*3+max(0,p.until-this.time)*.025
          if(cost<score){score=cost;best=p;dest=nextStop}
        }
      }
    }
    if(!best&&available.length){best=available[0];dest=best.home.stop===0?2:0}
    if(best)this.depart(best,dest,false)
    else best=this.people.find(p=>p.id!==this.lastPick&&p.phase==='out')??this.people.find(p=>p.id!==this.lastPick)
    this.focus=this.lastPick=best?.id??-1
  }
  private arrival(p:Resident){
    if(p.phase!=='waiting')return -1
    for(let i=0;i<60;i+=.5)for(const car of this.cars){
      if(!car.accepting)continue
      const pose=rideLine(this.plan,this.time+i,car.slot)
      if(this.serves(p,pose)&&pose.exchange<.55)return Math.ceil(i)
    }
    return -1
  }
  info(rate:number,tracking:boolean):LifeInfo{
    const p=this.people[this.focus]??this.people[0]
    const car=this.cars[p.car]
    const mode={bus:'Автобус',tram:'Трамвай',taxi:'Такси'}[this.mode]
    const meeting=this.meeting
    const action:Record<Phase,string>={
      home:'Дома',out:p.foot?'Идёт пешком':'Идёт к остановке',waiting:'Ждёт на остановке',
      boarding:'Посадка',aboard:p.returning?'Едет домой':'В пути',leaving:'Выходит на остановке',
      walk:p.returning?'Возвращается пешком':'Идёт пешком',queue:'В очереди на вход',inside:'На месте',back:'Идёт домой'
    }
    const stops=this.names.map((name,i)=>({name,waiting:this.queues[i].length,queue:this.lines[i].length,visits:this.visits[i]}))
    return {available:this.people.filter(q=>q.phase==='home'&&q.id!==this.focus).length,
      meeting:meeting&&{site:meeting.site,count:meeting.count,arrived:meeting.count-meeting.coming.size},
      name:p.name,phase:p.phase,action:action[p.phase],from:origin(p)===target(p)&&!p.returning?'Дом':this.names[origin(p)],to:origin(p)===target(p)&&p.returning?'Дом':this.names[target(p)],
      returning:p.returning,rate,tracking,mode,occupancy:car?.riders.length??0,capacity:car?.capacity??0,
      waiting:this.queues.reduce((s,q)=>s+q.length,0),walking:this.people.filter(q=>['out','walk','back','boarding','leaving'].includes(q.phase)).length,
      aboard:this.cars.reduce((s,c)=>s+c.riders.length,0),arrivals:this.visits.reduce((a,b)=>a+b,0),
      total:this.people.length,stops,level:this.level,eta:this.arrival(p)}
  }
}
