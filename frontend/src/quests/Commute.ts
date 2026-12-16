import type {Builder} from '../CityMesh'
import {coach,seated} from '../CityBusModels'
import type {Itinerary} from './Routes'
import type {StreetPlan} from './Streets'

const {sin,cos,hypot,PI,min,max,abs}=Math
const speed=4.8,offset=.557,pause=2.14,turn=1.48
type Pose={x:number,z:number,dx:number,dz:number,parked:boolean,stop:number,nextStop:number,exchange:number}
type Knot=StreetPlan['path'][number]&{angle:number}
const delta=(a:number,b:number)=>Math.atan2(sin(b-a),cos(b-a))

function prepare(plan:StreetPlan){
  const {path,blocks}=plan
  const ends=[0,blocks[0].at,path.length-1]
  // Smooth the centre of each bend but retain the original road coordinates
  // at all three stops. Offset in opposite directions to form two lanes.
  const centre=path.map((p,i)=>{
    if(ends.includes(i))return p
    const a=path[i-1],b=path[i+1]
    return {x:.26*(a.x+b.x)+.48*p.x,z:.26*(a.z+b.z)+.48*p.z,d:p.d}
  })
  const lane=(direction:number)=>{
    const points=centre.map((p,i)=>{
      const a=centre[max(0,i-1)],b=centre[min(i+1,centre.length-1)]
      const k=direction*offset/hypot(b.x-a.x,b.z-a.z)
      return {x:p.x-k*(b.z-a.z),z:p.z+k*(b.x-a.x),d:p.d,angle:Math.atan2(b.x-a.x,b.z-a.z)}
    })
    // Measure the offset lane, allowing extra time for steering at junctions
    // where points on the inside lane are only a few centimetres apart.
    points.forEach((p,i)=>{
      if(i){
        const prev=points[i-1]
        p.d=prev.d+max(hypot(p.x-prev.x,p.z-prev.z),1.83*abs(delta(prev.angle,p.angle)))
      }
    })
    return points
  }
  const up=lane(1),down=lane(-1)
  const leg=(from:number,to:number)=>{
    const direction=Math.sign(to-from),points=direction>0?up:down
    const start=points[from].d,dist=abs(points[to].d-start)
    const ramp=min(1.05,dist/speed)
    const travel=dist/speed+ramp
    const reverse=from!==blocks[0].at
    const duration=pause+travel+(reverse?turn:0)
    const stop=blocks.findIndex(block=>block.at===from)
    const nextStop=blocks.findIndex(block=>block.at===to)
    return {from,direction,points,start,dist,ramp,travel,reverse,duration,stop,nextStop}
  }
  const [a,b,c]=ends
  const legs=[leg(b,c),leg(c,b),leg(b,a),leg(a,b)]
  const origins=blocks.map((_,i)=>legs.findIndex(leg=>leg.stop===i))
  return {legs,origins,period:legs.reduce((s,p)=>s+p.duration,0)}
}
const schedules=new WeakMap<StreetPlan,ReturnType<typeof prepare>>()

function timetable(plan:StreetPlan){
  let schedule=schedules.get(plan)
  if(!schedule){schedule=prepare(plan);schedules.set(plan,schedule)}
  return schedule
}

// The middle stop occurs twice in a loop. Use the same departure order as
// rideLine rather than measuring the straight distance between buildings.
export function timeToStop(plan:StreetPlan,from:number,to:number):number{
  if(from===to)return 0
  const {legs,origins}=timetable(plan)
  let elapsed=0
  for(let i=0;i<legs.length;i++){
    const leg=legs[(origins[from]+i)%legs.length]
    if(!leg)break
    elapsed+=leg.duration
    if(leg.nextStop===to)return elapsed
  }
  throw new RangeError('Остановка вне маршрута')
}

function point(points:Knot[],d:number){
  let lo=0,hi=points.length-1
  while(lo+1<hi){
    const mid=(lo+hi)>>1
    if(points[mid].d<=d)lo=mid
    else hi=mid
  }
  const a=points[lo],b=points[hi]
  const u=max(0,min(1,(d-a.d)/(b.d-a.d)))
  return {x:a.x+(b.x-a.x)*u,z:a.z+(b.z-a.z)*u,angle:a.angle+u*delta(a.angle,b.angle)}
}

export function rideLine(plan:StreetPlan,t:number,j:number,origin=0):Pose{
  const {period,legs,origins}=timetable(plan)
  // Rotate the timetable for all vehicles together, preserving their spacing.
  // Starting at the selected leg keeps t=0 exactly at the start of boarding.
  const first=origins[origin]??0
  let time=(t+j*period/3)%period
  if(time<0)time+=period
  // Avoid losing a frame at an exact arrival after adding several fractions
  // of a second and subtracting them again in a different order.
  const epsilon=1e-10
  if(period-time<epsilon)time=0
  let leg=legs[first]
  for(let i=1;i<legs.length&&time>=leg.duration-epsilon;i++){
    time=max(0,time-leg.duration)
    leg=legs[(first+i)%legs.length]
  }
  if(time<epsilon)time=0
  if(abs(time-pause)<epsilon)time=pause
  const {from,direction,points,start,ramp,travel,dist,reverse,nextStop}=leg
  const moving=time-pause-(reverse?turn:0)
  const parked=time<pause
  const stop=parked?leg.stop:-1,exchange=parked?time/pause:0
  if(reverse&&moving<0){
    // Pivot through a half-circle beyond the stop. The vehicle's centre and
    // direction meet both lanes continuously, including across a loop reset.
    const p=plan.path[from],q=points[from]
    const ox=p.x-q.x,oz=p.z-q.z
    const f=max(0,(time-pause)/turn),angle=PI*f*f*(3-2*f)
    const a=cos(angle),b=sin(angle)
    const x=ox*a+oz*b,z=oz*a-ox*b
    return {x:p.x+x,z:p.z+z,dx:z/offset,dz:-x/offset,parked,stop,nextStop,exchange}
  }
  const u=max(0,moving)
  const distance=u<ramp?speed*u*u/(2*ramp):
    u>travel-ramp?dist-speed*(travel-u)**2/(2*ramp):speed*(u-ramp*.5)
  const d=start+direction*distance
  const {x,z,angle}=point(points,d)
  return {x,z,dx:direction*sin(angle),dz:direction*cos(angle),parked,stop,nextStop,exchange}
}

const ink='#1c2a48',milk='#fff2ca',gold='#ffb12d',jade='#00ceb7'
const lamp='!#fff5b4',aqua='!#61ffe6',amber='!#ffcb36',tail='!#ff5340'
const sides=[-1,1]
function wheels(g:Builder,width:number,spacing:number,r:number){
  for(const s of sides)for(const e of sides){
    const w=g.group([s*width,r,e*spacing],[0,0,-s*PI/2])
    w.cyl([0,0,0],r,r,.123,ink,10)
    w.cyl([0,.068,0],r*.557,r*.557,.029,milk,8)
    w.cyl([0,.088,0],r*.277,r*.277,.017,ink,6)
  }
}
function lamps(g:Builder,w:number,z:number,y:number,parked:boolean){
  for(const s of sides){
    g.box([s*w,y,z],[.213,.117,.045],lamp,.019)
    g.box([s*w,y,-z],[.158,.113,.044],parked?tail:'#df383b',.019)
  }
}
function bicycle(g:Builder,j:number,parked:boolean){
  for(const z of [-.559,.559]){
    const band=(i:number):[number,number,number]=>[0,.343+.322*sin(PI*i/7),z+.322*cos(PI*i/7)]
    for(let i=0;i<14;i++){
      g.beam(band(i),band(i+1),.033,ink,5)
      if(i%2===0)g.beam([0,.343,z],band(i),.012,milk,3)
    }
  }
  const c=[jade,'#e54a59',gold][j]
  g.beam([0,.327,-.554],[0,.345,.051],.046,c)
  g.beam([0,.327,-.554],[0,.776,-.173],.042,c)
  g.beam([0,.345,.051],[0,.776,-.173],.042,c)
  for(const k of [.345,.776])g.beam([0,k,k>.5?-.173:.051],[0,.796,.44],.047,c)
  g.beam([0,.345,.556],[0,.91,.422],.037,milk)
  g.box([0,.91,.422],[.554,.065,.069],ink)
  g.box([0,.82,-.185],[.231,.076,.298],ink)
  g.box([0,.796,.5],[.103,.089,.092],lamp)
  g.box([0,.791,-.579],[.33,.248,.369],gold,.034)
  g.box([0,.798,-.765],[.204,.07,.046],parked?tail:amber)
  // The rider plants one shoe while waiting at the kerb.
  g.group([0,1.049,-.028],[.356,0,0]).box([0,0,0],[.419,.529,.316],c,.077)
  for(const s of sides){
    g.beam([s*.171,1.211,.04],[s*.213,.93,.411],.069,milk)
    const y=parked&&s<0?.075:.378+.121*s
    g.beam([s*.159,.866,-.155],[s*.179,.62,.155],.084,ink)
    g.beam([s*.179,.62,.155],[s*.197,y,.05],.069,ink)
    g.box([s*.197,y,.079],[.149,.12,.257],milk)
  }
  g.ball([0,1.427,.063],[.239,.237,.221],'#ffb982',7)
  g.ball([0,1.575,.035],[.274,.17,.266],gold,8)
  g.box([0,1.512,.211],[.418,.053,.281],amber)
}

export function vehicle(g:Builder,mode:Itinerary['traffic'],j:number,parked:boolean){
  if(mode==='bus'){
    coach(g,Number(parked),[6,3,7][j],0,parked)
    return
  }
  if(mode==='bike'){
    bicycle(g,j,parked)
    return
  }
  if(mode==='robot'){
    const c=[jade,gold,'#e766ae'][j]
    wheels(g,.353,.257,.153)
    g.box([0,.429,0],[.784,.568,.906],milk,.108)
    g.box([0,.483,.431],[.679,.329,.105],ink,.049)
    for(const s of sides)g.box([s*.154,.487,.484],[.107,parked?.05:.159,.028],aqua)
    g.group([0,.694,-.372],[parked?-.91:0,0,0]).box([0,.067,.367],[.81,.133,.91],c,.053)
    g.cyl([-.248,.966,-.42],.03,.024,.52,ink,5)
    g.ball([-.248,1.241,-.42],[.096,.096,.096],parked?amber:aqua,6)
    return
  }
  if(mode==='tram'){
    const c=['#ef4a49',jade,'#a16de2'][j]
    wheels(g,.429,1.018,.198)
    g.box([0,.458,0],[1.184,.522,3.456],c,.094)
    g.box([0,.987,0],[1.141,.694,3.308],ink,.081)
    g.box([0,1.33,0],[1.21,.163,3.399],milk,.078)
    for(const s of sides){
      for(let i=0;i<7;i++){
        const z=(i-3)*.448
        if(parked&&i===5)continue
        g.box([s*.574,1.004,z],[.058,.44,.348],(i+j)%3?lamp:'#62bed5')
      }
      g.box([s*.597,.655,0],[.043,.089,3.334],milk)
      g.box([s*.616,.769,.895],[.034,.877,.427],parked?ink:c)
      g.box([s*.64,.355,.895],[parked?.104:.023,.06,.424],amber)
      g.box([0,.974,s*1.651],[.927,.448,.056],'#4190b5')
      for(const y of [1.435,1.924])g.beam([0,y,0],[0,1.691,.421*s],.035,ink,5)
    }
    g.box([0,1.94,0],[.839,.062,.107],aqua)
    lamps(g,.321,1.727,.478,parked)
    return
  }
  const cab=mode==='taxi',c=cab?gold:[jade,'#fd6845','#846eca'][j]
  wheels(g,.501,.746,.224)
  g.box([0,.453,0],[1.082,.514,2.426],c,.092)
  g.box([0,.812,cab?-.079:.624],[.991,.705,cab?1.467:.788],ink,.106)
  g.box([0,1.15,cab?-.092:.597],[1.041,.118,cab?1.337:.787],c,.05)
  for(const s of sides)g.box([s*.497,.925,cab?-.094:.616],[.048,.471,.075],c)
  if(cab){
    g.box([0,1.293,-.064],[.524,.182,.239],parked?aqua:lamp,.034)
    for(const s of sides)for(let i=-4;i<=4;i++)g.box([s*.546,.561,i*.189],[.023,.119,.162],i%2?ink:milk)
  }else{
    g.box([0,.939,-.513],[1.086,1.016,1.411],milk,.072)
    for(const s of sides){
      g.box([s*.546,.968,-.533],[.038,.246,1.179],c)
      g.box([s*.57,.968,-.545],[.027,.387,.356],amber)
      const door=g.group([s*.507,.981,-1.219],[0,parked?-s*1.219:0,0])
      door.box([-s*.247,0,0],[.475,.833,.055],c)
    }
  }
  lamps(g,.351,1.216,.468,parked)
}

// Cutaway roofs leave the two rows of people visible from the 45° city camera.
// The same front and rear sections enclose a real doorway on either pavement.
export function passengerCoach(g:Builder,mode:'bus'|'tram'|'taxi',colors:number[],parked:boolean){
  const cab=mode==='taxi',tram=mode==='tram'
  const paint=cab?gold:tram?'#ec5451':jade
  const width=cab?.531:.604,length=cab?1.222:1.817
  const passage=cab?-.3:.74,gap=cab?.237:.311
  const rear=passage-gap,front=passage+gap
  const floor=cab?.257:.316
  wheels(g,width-.091,cab?.842:1.306,cab?.198:.234)
  g.box([0,.197,0],[width*1.888,.115,2*length-.106],ink,.049)
  g.box([0,floor-.035,0],[width*1.897,.07,2*length-.101],'#637cac')
  for(const [a,b] of [[-length,rear],[front,length]]){
    const middle=(a+b)*.5
    // Narrow waist leaves room for seats and knees above the wheel wells.
    g.box([0,.279,middle],[width*1.932,.114,b-a],paint)
    for(const s of sides){
      g.box([s*(width-.039),.426,middle],[.078,.403,b-a],paint)
      g.box([s*width,.556,middle],[.017,.086,b-a-.034],milk)
    }
  }
  for(const s of sides){
    const end=s*(length-.066)
    g.box([0,.471,end],[2*width-.109,.473,.123],paint,.052)
    g.box([0,.274,s*(length-.013)],[2*width-.118,.093,.069],ink)
    g.box([s*(width-.088),.251,passage],[.225,.051,gap*2],parked?aqua:milk)
    for(const k of sides){
      // Sliding leaves clear an opening of two half-widths in the parked pose.
      const z=passage+k*gap*(parked?1.503:.5)
      g.box([s*(width+.009),.514,z],[.039,.493,gap-.011],parked?ink:paint)
      g.box([s*(width+.032),.517,z],[.024,.072,gap-.031],parked?aqua:milk)
      if(!cab){
        g.box([s*(width+.008),.953,z-k*gap*.44],[.042,.53,.035],parked?amber:ink)
        g.box([s*(width+.007),1.187,z],[.051,.053,gap],ink)
      }
    }
    if(cab){
      for(let j=0;j<5;j++)g.box([s*(width+.016),.526,.114+j*.191],[.022,.114,.157],j%2?milk:ink)
    }else{
      // Separate mullions frame actual open windows along both sides.
      for(let row=0;row<5;row++)g.box([s*(width-.038),.925,.353-row*.52],[.052,.638,.048],ink)
      g.box([s*(width-.038),1.23,-.683],[.084,.089,2.184],milk)
      g.box([s*(width-.038),1.279,-.683],[.04,.024,2.129],tram?amber:aqua)
    }
  }
  const seat=(x:number,z:number,person:number|undefined,turn:number)=>{
    const p=g.group([x,floor,z],[0,turn,0],cab?.904:1)
    p.box([0,.093,.017],[.364,.186,.317],ink)
    p.box([0,.296,-.156],[.367,.418,.061],tram?'#723853':'#28557f')
    if(person!==undefined)seated(p,person)
  }
  for(let i=0;i<(cab?2:8);i++){
    const s=i%2?1:-1
    seat(s*(cab?.248:.346),cab?-.357:.101-Math.floor(i/2)*.516,colors[i],s*.154)
  }
  seat(.225,cab?.264:1.297,5,0)
  const wind=cab?.598:1.651
  g.box([0,.657,wind],[width*1.864,.123,.123],ink)
  for(const s of sides)g.box([s*(width-.075),.884,wind],[.059,.563,.081],ink)
  g.box([0,1.144,wind],[width*1.854,.065,.093],milk)
  if(cab){
    g.box([0,.606,.902],[1.046,.137,.609],gold,.054)
    g.box([0,.639,-.963],[1.031,.126,.494],gold,.053)
    g.box([0,.773,-.994],[.425,.178,.204],parked?aqua:lamp,.044)
  }else{
    g.box([0,1.241,1.458],[1.197,.168,.706],milk,.08)
    g.box([0,1.251,1.801],[.756,.124,.038],amber)
    g.box([0,1.203,-1.709],[1.147,.142,.199],milk)
    if(tram){
      for(const s of sides)for(const y of [1.32,1.866])g.beam([0,y,1.421],[0,1.593,1.421+.378*s],.031,ink,5)
      g.box([0,1.882,1.421],[.81,.064,.091],aqua)
    }
  }
  for(const s of sides){
    g.box([s*width*.638,.479,length],[.213,.117,.045],lamp)
    g.box([s*width*.638,.479,-length],[.158,.113,.044],parked?tail:'#df383b')
  }
}

// Positive Z faces the kerb. A stalled route still has a recognisable
// stop sign. Opening it adds seating and a canopy. Power lights both.
export function shelter(g:Builder,open:boolean,lit:boolean){
  const sign=lit?lamp:milk,rim=lit?aqua:jade
  g.cyl([.753,.662,.085],.046,.046,1.324,ink,7)
  g.cyl([.753,.072,.085],.113,.096,.144,ink,7)
  const flag=g.group([.753,1.329,.085],[-.139,0,0])
  flag.box([0,0,0],[.448,.544,.092],open?jade:gold,.042)
  flag.box([0,.014,.052],[.384,.451,.026],ink)
  // Front view of the bus, windscreen, lights, wheels, and service strip.
  flag.box([0,.036,.082],[.282,.286,.043],sign,.03)
  flag.box([0,.073,.106],[.222,.114,.024],ink)
  for(const s of sides){
    flag.box([s*.086,-.041,.106],[.053,.052,.022],ink)
    flag.box([s*.089,-.127,.074],[.065,.079,.063],sign)
  }
  flag.box([0,-.224,.073],[.346,.036,.03],open?rim:tail)
  if(!open)return
  const p=g.group([-.231,0,-.041])
  for(const s of sides){
    p.box([s*.638,.669,-.299],[.073,1.338,.073],ink)
    p.box([s*.467,.131,-.124],[.076,.262,.312],ink)
    p.beam([s*.638,1.061,-.299],[s*.638,1.357,.183],.037,jade,4)
  }
  p.box([0,.268,-.107],[1.231,.082,.344],'#f4af64',.023)
  p.box([0,.437,-.282],[1.221,.219,.061],'#f4af64',.019)
  p.box([0,.923,-.32],[1.26,.564,.052],'#417aa2')
  p.box([-.312,.931,-.282],[.451,.418,.036],sign)
  for(let i=0;i<3;i++)p.box([-.312,1.043-i*.101,-.253],[.324,.041,.016],ink)
  p.box([.269,.943,-.276],[.482,.029,.026],rim)
  for(let i=0;i<3;i++)p.ball([.073+i*.199,.943,-.254],[.045,.045,.03],sign,6)
  p.box([0,1.397,0],[1.496,.158,.741],jade,.047)
  p.box([0,1.376,.37],[1.372,.062,.032],rim)
  p.box([0,1.304,.113],[1.114,.042,.081],lit?lamp:ink)
}
