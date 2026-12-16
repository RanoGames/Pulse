import {terrain} from './PlanetTerrain'
import {identity,project} from './SphericalView'

// Keep the initial view clear of every milestone, including those still locked.
export const lessonSites=[[-.54,-.22],[.48,-.52],[-.12,.54],[1.04,.34],[-2.08,.06],[2.30,-.61],[-3.05,.72]]
const markers=lessonSites.map(([lon,lat])=>project(identity,0,lon,lat)).filter(p=>p.depth>0)
const columns=128,rows=columns/2,unit=Math.PI/rows
type Site={lon:number,lat:number,elevation:number}
type Patch=Site&{tone:number,height:(east:number,south:number)=>number}
let cache:{tone:number,seed:string,patch:Patch}|undefined

// Pick a plateau on the actual owner-specific terrain, between the projected
// lesson pins. Sample exact grid vertices so the site stays on the same coast
// at both globe resolutions. A height of zero is the shoreline.
function settle(field:Float32Array):Site{
  let best=-Infinity,site:Site|undefined
  for(let j=1;j<rows;j++)for(let i=columns/4+1;i<columns*3/4;i++){
    const index=j*columns+i,elevation=field[index]
    if(elevation<=0)continue
    const lon=(i-columns/2)*unit,lat=(j-rows/2)*unit
    const {x,y}=project(identity,0,lon,lat)
    const radius=Math.hypot(x,y)
    const clearance=Math.min(...markers.map(pin=>Math.hypot(x-pin.x,y-pin.y)))
    const floor=Math.min(elevation,field[index-1],field[index+1],field[index-columns],field[index+columns])
    const score=Math.min(.57,clearance)*1.5-radius*.38+Math.min(.24,floor)-Math.max(0,.045-elevation)*24
      -Math.max(0,.52-clearance)*5-Math.max(0,radius-.58)*6
    if(score>best){best=score;site={lon,lat,elevation}}
  }
  // terrain() turns the hemisphere with a mix of land and ocean to the front.
  if(!site)throw Error('На видимой стороне планеты нет суши')
  return site
}

// Match the cubic grid interpolation and the pole wrapping in PlanetTerrain.
function cubic(a:number,b:number,c:number,d:number,t:number){
  return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
}
function sample(field:Float32Array,lon:number,lat:number){
  const u=lon/unit+columns/2,v=lat/unit+rows/2
  const x=Math.floor(u),y=Math.floor(v)
  function row(j:number){
    const pole=j<0||j>rows
    const offset=(j<0?-j:j>rows?2*rows-j:j)*columns
    const i=x+(pole?columns/2:0)
    const h=(dx:number)=>field[offset+((i+dx)&(columns-1))]
    return cubic(h(-1),h(0),h(1),h(2),u-x)
  }
  return cubic(row(y-1),row(y),row(y+1),row(y+2),v-y)
}

export function cityPatch(tone:number,seed:string):Patch{
  if(cache?.tone===tone&&cache.seed===seed)return cache.patch
  const field=terrain(tone,seed)
  const site=settle(field),c=Math.cos(site.lat),s=Math.sin(site.lat)
  // Tangent-plane offsets in radians, positive to the right and down.
  // Follow the great circle in that direction before sampling the globe.
  function height(east:number,south:number){
    const distance=Math.hypot(east,south)
    if(!distance)return site.elevation
    const z=Math.cos(distance),k=Math.sin(distance)/distance
    const lon=site.lon+Math.atan2(k*east,z*c-k*south*s)
    const lat=Math.asin(Math.max(-1,Math.min(1,z*s+k*south*c)))
    return sample(field,lon,lat)
  }
  const patch={...site,tone,height}
  cache={tone,seed,patch}
  return patch
}

export function citySite(tone:number,seed:string):Site{
  const {lon,lat,elevation}=cityPatch(tone,seed)
  return {lon,lat,elevation}
}

export type OrbitCity={level?:number,open:()=>void,focus?:number}

// Orthographic miniature. The towers have separate roof and façade geometry,
// so the viewing direction can follow the city's location on the globe.
export function cityModel(canvas:HTMLCanvasElement){
  const ctx=canvas.getContext('2d')!
  const blocks=[
    {x:-23,y:-9,w:19,d:16,h:32},
    {x:2,y:-14,w:23,d:20,h:52},
    {x:24,y:0,w:16,d:16,h:28},
    {x:-8,y:15,w:23,d:16,h:19}
  ]
  type Point=[number,number]
  function draw(points:Point[],color:string,stroke=0){
    ctx.beginPath()
    ctx.moveTo(...points[0])
    for(let i=1;i<points.length;i++)ctx.lineTo(...points[i])
    if(stroke){ctx.strokeStyle=color;ctx.lineWidth=stroke;ctx.stroke()}
    else{ctx.fillStyle=color;ctx.fill()}
  }
  function light([x,y]:Point,r:number,color:string){
    ctx.fillStyle=color
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()
  }
  let last=''
  return (level:number,x:number,y:number)=>{
    // At thumbnail scale one extra pixel of parallax is enough for a redraw.
    const key=[level,Math.round(x*32),Math.round(y*32)].join('/')
    if(key===last)return
    last=key
    const yaw=.67-x*.42,tilt=.5-y*.22
    const c=Math.cos(yaw),s=Math.sin(yaw),k=Math.sin(tilt),up=Math.cos(tilt)
    const depth=(u:number,v:number)=>u*s+v*c
    const point=(u:number,v:number,h=0):Point=>[64+(u*c-v*s),78+depth(u,v)*k-h*up]
    const glow='#75ffdd',gold='#ffd76b',night='#132d59'
    ctx.clearRect(0,0,128,128)
    ctx.lineJoin='round'
    ctx.lineCap='round'
    // Elliptical sections of the foundation and its illuminated ring road.
    for(const [z,color] of [[-8,night],[-4,level>=3?gold:'#6b9aba'],[0,'#1b436b']] as const){
      ctx.beginPath()
      ctx.ellipse(64,78-z*up,54,54*k,0,0,Math.PI*2)
      ctx.fillStyle=color;ctx.fill()
      if(!z){ctx.lineWidth=3.5;ctx.strokeStyle=level>=3?glow:'#d1ebfa';ctx.stroke()}
    }
    if(level>=3)for(let i=0;i<12;i++){
      const a=i*Math.PI/6
      light(point(46*Math.cos(a),46*Math.sin(a),1),2.6,gold)
    }
    blocks.sort((a,b)=>depth(a.x,a.y)-depth(b.x,b.y))
    for(const {x:u,y:v,w,d,h} of blocks){
      const a=u-w/2,b=u+w/2,l=v-d/2,r=v+d/2
      const corner=point(b,r,h)
      draw([point(a,r),point(b,r),corner,point(a,r,h)],'#4578ad')
      draw([point(b,r),point(b,l),point(b,l,h),corner],night)
      draw([point(a,l,h),point(a,r,h),corner,point(b,l,h)],'#e5fcff')
      for(let z=h-7;z>3;z-=8){
        draw([point(a+3,r,z),point(b-3,r,z)],level>=2?glow:'#9bbed6',3.3)
        draw([point(b,r-3,z),point(b,l+3,z)],level>=2?gold:'#527499',3.3)
      }
      if(h===52){
        draw([point(u,v,h),point(u,v,h+14)],'#c6f7ff',3)
        const beacon=point(u,v,h+14)
        if(level>=4)light(beacon,10,'#ffe47359')
        light(beacon,4.5,level?gold:'#f7a887')
        if(level>0)draw([point(a+2,r,h-1),corner,point(b,l+2,h)],glow,4)
      }
    }
  }
}
