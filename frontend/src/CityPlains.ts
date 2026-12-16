import type {Builder,Vec} from './CityMesh'
import type {cityPatch} from './CitySite'
import {highwayX} from './CityDistricts'

type Patch=ReturnType<typeof cityPatch>
const {sin,cos,min,max,abs}=Math
function smooth(t:number){
  const k=min(1,max(0,t))
  return k*k*(3-2*k)
}

// A rolling plain, crossed by a narrow river that fans out into the harbour.
// The town square, the port and the approach stay level for the missions.
export function plains(patch:Patch){
  const angle=patch.lon*1.1+patch.lat*.83
  const samples=new Map<number,number>()
  function elevation(x:number,z:number){
    const t=smooth((max(abs(x)-45,-z-45,z-12)-1)/39)
    if(!t)return 0
    const ix=Math.floor(x/19),iz=Math.floor(z/19)
    function height(i:number,j:number){
      const key=i+128*j
      let h=samples.get(key)
      if(h===undefined){h=patch.height(i*.079,j*.079);samples.set(key,h)}
      return h
    }
    const a=smooth(x/19-ix),b=smooth(z/19-iz)
    const local=(height(ix,iz)*(1-a)+height(ix+1,iz)*a)*(1-b)+(height(ix,iz+1)*(1-a)+height(ix+1,iz+1)*a)*b
    const open=smooth((max(abs(x)-111,-z-110,z-50))/43)
    const natural=1.18+.65*sin(x*.057+angle)*cos(z*.051)+.42*cos((x+z)*.075)+.44*local
    const verge=x<0&&z>12?smooth((abs(x-highwayX(z))-5-15*smooth((z-48)/36))/16):1
    return t*verge*max(.18,natural)*(1+1.23*open)
  }
  const river=(z:number)=>63.5+5.9*sin(z*.078+.21)+3.6*sin(z*.127+.66)+.95*sin(angle+z*.09)
  const width=(z:number)=>4.86+.68*sin(z*.128)+max(0,z-7)*.34
  function land(x:number,z:number){
    const bay=x<8?10.16+.15*cos(x*.59):x<20?9.19+.23*sin(x*.61):
      10.1+.75*sin(x*.45)+max(0,x-30)*.53+smooth((x-30)/20)*3.2*sin(x*.135+angle)
    const shore=max(bay-z,-10-x+smooth((z-13)/18)*sin(z*.23+angle)*1.61)
    return x<39?shore:min(shore,abs(x-river(z))-width(z))
  }
  return {elevation,land,river,width}
}
export type Plain=ReturnType<typeof plains>

// Intersect the actual shoreline with the terrain triangles. Clamping
// heights at grid vertices alone would leave sawteeth along bends.
type Sample={v:Vec,margin:number}
function shore(m:Builder,a:Sample,b:Sample,c:Sample,tint:string){
  const vertices=[a,b,c],rim:Vec[]=[],land:Vec[]=[]
  for(let i=0;i<3;i++){
    const u=vertices[i],v=vertices[(i+1)%3]
    if(u.margin>=0)land.push(u.v)
    if((u.margin<0)===(v.margin<0))continue
    const t=u.margin/(u.margin-v.margin)
    const p:Vec=[u.v[0]+t*(v.v[0]-u.v[0]),u.v[1]+t*(v.v[1]-u.v[1]),u.v[2]+t*(v.v[2]-u.v[2])]
    land.push(p);rim.push(p)
  }
  for(let i=2;i<land.length;i++)m.tri(land[0],land[i-1],land[i],tint)
  if(rim.length!==2)return
  const [u,v]=rim
  const lower=(p:Vec,y:number):Vec=>[p[0],y,p[2]]
  m.quad(u,v,lower(v,-.19),lower(u,-.19),'#83a1a5')
  m.quad(lower(u,-.19),lower(v,-.19),lower(v,-1.22),lower(u,-1.22),'#587999')
}

function axis(segments:number[][]){
  const out:number[]=[]
  for(const [a,b,step] of segments)for(let i=a;i<b;i+=step)out.push(i)
  out.push(470)
  return out
}
export function landscape(m:Builder,p:Plain,random:()=>number){
  m.animated(20).quad([-470,-1,-470],[-470,-1,470],[470,-1,470],[470,-1,-470],'#16609b')
  const xs=axis([[-470,-190,95],[-190,-136,12],[-136,-18,4],[-18,-6,1],[-6,44,2],[44,85,1],[85,139,3],[139,190,10],[190,470,95]])
  const zs=axis([[-470,-180,95],[-180,-130,10],[-130,-4,3],[-4,33,1],[33,65,2],[65,153,6],[153,470,80]])
  let prev:Sample[]=[]
  const shades=['#588b87','#518885','#4c8584','#518984','#538888']
  for(const z of zs){
    const row:Sample[]=xs.map(x=>({margin:p.land(x,z),v:[x,p.elevation(x,z),z]}))
    for(let i=1;i<xs.length&&prev.length;i++){
      const a=prev[i-1],b=prev[i],c=row[i],d=row[i-1]
      if(max(a.margin,b.margin,c.margin,d.margin)<0)continue
      const x=xs[i]
      const tint=shades[Math.round(2+sin(x*.081-z*.044)+cos(z*.106+x*.058))]
      if(min(a.margin,b.margin,c.margin,d.margin)>=0)m.quad(a.v,b.v,c.v,d.v,tint)
      else{
        shore(m,a,b,c,tint)
        shore(m,a,c,d,tint)
      }
    }
    prev=row
  }
  for(let i=0;i<38;i++){
    const x=random()*39-8
    if(x>=-3&&x<6||x>7&&x<=22)continue
    const z=10.95+p.land(x,10.7),r=.16+random()*.36
    m.ball([x,-.85,z],[r,.94*r,r*.83],i%2?'#6192ac':'#8798bd',6)
  }
}
