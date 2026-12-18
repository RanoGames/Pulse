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
