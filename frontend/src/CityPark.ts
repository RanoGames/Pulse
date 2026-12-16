import type {Builder,Vec} from './CityMesh'

const tau=Math.PI*2
const ivory='#fff0ce',coral='#fb5352',indigo='#35548d',aqua='!#67faff',warm='!#ffda79'
const paint=['#f74659','#1dd4c2','#f7982f','#6279fa','#eb5cab','#2da6ec']
const rim=(t:number,r:number,z:number):Vec=>[Math.cos(t)*r,Math.sin(t)*r,z]
const ground=(t:number,r:number,y:number):Vec=>[Math.cos(t)*r,y,Math.sin(t)*r]

function gondola(m:Builder,index:number){
  const c=paint[index%paint.length],lit=index%3?warm:aqua
  // The roof hangs from a crossbar. Shrinking the lower corners rounds
  // each cabin without needing a bevel on every edge.
  m.box([0,-.17,0],[1.08,.17,1.05],c)
  for(let i=0;i<4;i++){
    const side=m.group([0,0,0],[0,i*tau/4,0])
    side.quad([-.46,-.71,.46],[.46,-.71,.46],[.46,-.25,.46],[-.46,-.25,.46],ivory)
    for(const s of [-1,1]){
      const x=.22*s
      side.quad([x-.17,-.625,.478],[x+.17,-.625,.478],[x+.17,-.285,.478],[x-.17,-.285,.478],lit)
    }
    side.quad([-.37,-1,.37],[.37,-1,.37],[.5,-.69,.5],[-.5,-.69,.5],c)
  }
  m.quad([-.37,-1,.37],[.37,-1,.37],[.37,-1,-.37],[-.37,-1,-.37],indigo)
}

function wheel(m:Builder){
  const count=12,r=3.78,h=5.28
  const pivot=m.group([0,h,0]),hub=pivot.animated(23)
  for(const s of [-1,1]){
    const z=s*.69
    for(const x of [-2.4,2.4]){
      m.beam([x,.15,s*1.35],[0,h,s*.99],.205,ivory,5)
      m.box([x,.36,s*1.35],[.62,.38,.55],indigo)
    }
    for(let i=0;i<count*2;i++){
      const t=i*tau/(2*count),u=(i+1)*tau/(2*count)
      const band=(a:number,b:number,depth:number,color:string)=>
        hub.quad(rim(t,a,depth),rim(t,b,depth),rim(u,b,depth),rim(u,a,depth),color)
      band(3,3.21,z,coral)
      band(3.065,3.15,z+s*.018,i%2?warm:aqua)
      hub.quad(rim(t,3.21,z),rim(t,3.21,z-s*.12),rim(u,3.21,z-s*.12),rim(u,3.21,z),ivory)
      if(i%2)continue
      const spoke=hub.group([0,0,z],[0,0,t])
      spoke.box([r/2,0,0],[r+.08,.097,.096],ivory)
    }
    // Five-point illuminated badge on each side of the axle.
    const point=(i:number)=>rim(Math.PI/2+i*tau/10,i%2?.226:.487,s*1.235)
    for(let i=0;i<10;i++)hub.tri([0,0,s*1.24],point(i),point(i+1),warm)
  }
  const axle=hub.group([0,0,0],[Math.PI/2,0,0])
  axle.cyl([0,0,0],.53,.53,2.41,indigo,12)
  for(const s of [-1,1])axle.cyl([0,s*1.12,0],.58,.58,.095,aqua,12)
  for(let i=0;i<count;i++){
    // Encode the suspension angle separately so each cabin stays upright.
    const cabin=pivot.animated(24+i/4).group(rim(i*tau/count,r,0))
    cabin.box([0,0,0],[.15,.18,1.5],indigo)
    gondola(cabin,i)
  }
}

function kiosk(m:Builder){
  m.cyl([0,.66,0],.72,.72,1.3,coral,8)
  m.cyl([0,.99,0],.74,.74,.57,warm,8)
  m.cyl([0,.71,0],.83,.83,.104,ivory,8)
  for(let i=0;i<8;i++){
    const t=i*tau/8
    m.tri(ground(t,.99,1.29),[0,2.04,0],ground(t+tau/8,.99,1.29),i%2?ivory:coral)
    m.beam(ground(t,.748,.76),ground(t,.748,1.31),.042,indigo,3)
  }
  m.cyl([0,2.18,0],.137,0,.39,warm,6)
}

export function park(m:Builder){
  m.cyl([0,-.16,0],5.98,5.9,.38,'#4e9e71',24)
  for(let i=0;i<24;i++){
    const t=i*tau/24,u=(i+1)*tau/24
    m.quad(ground(t,3.3,.049),ground(u,3.3,.049),ground(u,4.27,.049),ground(t,4.27,.049),'#e1ba91')
  }
  m.box([0,.055,2.73],[2.12,.084,5.86],'#f4d7ab')
  const platform=m.group([0,0,-.83],[0,-.21,0])
  platform.box([0,.096,0],[8.93,.19,3.48],'#a2b0d1')
  platform.box([0,.15,1.83],[5.65,.17,.48],ivory)
  wheel(platform)
  kiosk(m.group([-2.14,.06,2.22]))
  for(const t of [.06,.56,1.06,2.08,2.56,3.21,4.1,4.5,4.94,5.47]){
    const p=m.group(ground(t,5.07,.03))
    const h=1.65+.65*Math.sin(5.3*t)
    p.cyl([0,.39,0],.14,.11,.78,'#835143',4)
    p.cyl([0,.47+h*.5,0],.72,0,h,'#299379',6)
    p.cyl([0,.47+h*.79,0],.54,0,h*.78,'#58bd86',6)
  }
  for(const s of [-1,1]){
    const x=s*1.34
    m.cyl([x,.71,4.19],.06,.06,1.42,indigo,4)
    m.cyl([x,1.51,4.19],.152,.184,.33,warm,6)
    m.cyl([x,1.79,4.19],.26,0,.25,coral,6)
  }
}
