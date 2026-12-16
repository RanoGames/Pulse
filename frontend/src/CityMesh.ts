// Y is up. Units are shared by all the little buildings, roads and camera.
export type Vec=[number,number,number]
type UV=[number,number]
const origin:Vec=[0,0,0]
export const plus=(a:Vec,b:Vec):Vec=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]]
export const sub=(a:Vec,b:Vec):Vec=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const mul=(a:Vec,n:number):Vec=>[a[0]*n,a[1]*n,a[2]*n]
const cross=(a:Vec,b:Vec):Vec=>[a[1]*b[2]-b[1]*a[2],a[2]*b[0]-b[2]*a[0],a[0]*b[1]-b[0]*a[1]]
const unit=(a:Vec)=>mul(a,1/(Math.hypot(...a)||1))
const turn=Math.PI*2
const axes:Vec[]=[[1,0,0],[0,1,0],[0,0,1]]
export const stride=11
const ink=new Map<string,Vec>()
function pigment(hex:string):Vec{
  let color=ink.get(hex)
  if(!color){
    const value=parseInt(hex.slice(-6),16)
    color=[(value>>16)/255,(value>>8&255)/255,(value&255)/255]
    ink.set(hex,color)
  }
  return color
}

// Avoid a large intermediate JS array on phones. A stable prefix holds
// the landscape and outer city while missions rebuild only the centre.
export class VertexData{
  private chunks:Float32Array[]=[]
  private current:Float32Array
  private cursor=0
  length:number
  constructor(private prefix?:Float32Array,vertices=16384){
    this.current=new Float32Array(stride*vertices)
    this.length=prefix?.length??0
  }
  push(x:number,y:number,z:number,nx:number,ny:number,nz:number,r:number,g:number,b:number,u:number,v:number){
    if(this.cursor===this.current.length){
      this.chunks.push(this.current)
      this.current=new Float32Array(this.current.length)
      this.cursor=0
    }
    const dst=this.current,i=this.cursor
    dst[i]=x;dst[i+1]=y;dst[i+2]=z;dst[i+3]=nx;dst[i+4]=ny;dst[i+5]=nz
    dst[i+6]=r;dst[i+7]=g;dst[i+8]=b;dst[i+9]=u;dst[i+10]=v
    this.cursor+=stride;this.length+=stride
  }
  finish(){
    const mesh=new Float32Array(this.length)
    if(this.prefix)mesh.set(this.prefix)
    let start=this.prefix?.length??0
    for(const chunk of this.chunks){mesh.set(chunk,start);start+=chunk.length}
    mesh.set(this.current.subarray(0,this.cursor),start)
    return mesh
  }
}

// Compose transforms once per group. Emit one interleaved buffer for the entire town.
export class Builder{
  constructor(public data=new VertexData(),private o:Vec=origin,private basis:Vec[]=axes,private effect=0,private ignition=0){}
  private direction([x,y,z]:Vec):Vec{
    const [a,b,c]=this.basis
    return [x*a[0]+y*b[0]+z*c[0],x*a[1]+y*b[1]+z*c[1],x*a[2]+y*b[2]+z*c[2]]
  }
  world(p:Vec){return plus(this.o,this.direction(p))}
  group(offset:Vec,[x,y,z]:Vec=origin,scale=1){
    const a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),e=Math.cos(z),f=Math.sin(z)
    const basis=axes.map(([u,v,w])=>{
      const h=v*a-w*b,t=v*b+w*a,k=u*c+t*d
      return mul(this.direction([k*e-h*f,k*f+h*e,t*c-u*d]),scale)
    })
    return new Builder(this.data,this.world(offset),basis,this.effect,this.ignition)
  }
  animated(id:number){return new Builder(this.data,this.o,this.basis,id,this.ignition)}
  powered(at:number){return new Builder(this.data,this.o,this.basis,this.effect,at)}
  tri(a:Vec,b:Vec,c:Vec,color:string,uv?:UV[]){
    const p=this.world(a),q=this.world(b),r=this.world(c)
    const n=unit(cross(sub(q,p),sub(r,p)))
    const rgb=pigment(color)
    const tag=color[0]==='!'?-2-this.ignition:-1
    let i=0
    for(const v of [p,q,r]){
      this.data.push(v[0],v[1],v[2],n[0],n[1],n[2],rgb[0],rgb[1],rgb[2],uv?uv[i][0]:tag,uv?uv[i][1]:this.effect)
      i++
    }
  }
  quad(a:Vec,b:Vec,c:Vec,d:Vec,color:string){this.tri(a,b,c,color);this.tri(a,c,d,color)}
  sign(a:Vec,b:Vec,c:Vec,d:Vec){
    this.tri(a,b,c,'#ffffff',[[0,1],[1,1],[1,0]])
    this.tri(a,c,d,'#ffffff',[[0,1],[1,0],[0,0]])
  }
  box(center:Vec,size:Vec,color:string,bevel=0){
    const half=mul(size,.5)
    const t=Math.max(0,Math.min(bevel,...half)*.999)
    // Each corner of a chamfered cuboid has one point on each adjacent face.
    const vertex=(i:number,axis:number):Vec=>[
      center[0]+(i&1?1:-1)*(half[0]-(axis===0?0:t)),
      center[1]+(i&2?1:-1)*(half[1]-(axis===1?0:t)),
      center[2]+(i&4?1:-1)*(half[2]-(axis===2?0:t))]
    for(let k=0;k<3;k++){
      const u=(k+1)%3,v=(k+2)%3
      for(const i of [0,1<<k]){
        const a=i?u:v,b=i?v:u
        this.quad(vertex(i,k),vertex(i|1<<a,k),vertex(i|1<<a|1<<b,k),vertex(i|1<<b,k),color)
      }
      if(!t)continue
      for(let j=0;j<4;j++){
        const i=((j&1)<<u)|((j>>1)<<v)
        const m=i|1<<k
        const a=j===0||j===3?u:v,b=a===u?v:u
        this.quad(vertex(i,a),vertex(i,b),vertex(m,b),vertex(m,a),color)
      }
    }
    if(t)for(let i=0;i<8;i++){
      const odd=!!((i^(i>>1)^(i>>2))&1)
      this.tri(vertex(i,0),vertex(i,odd?1:2),vertex(i,odd?2:1),color)
    }
  }
  cyl(center:Vec,rb:number,rt:number,h:number,color:string,sides=10){
    const lo=plus(center,[0,-h/2,0]),hi=plus(center,[0,h/2,0])
    let p=plus(lo,[rb,0,0]),q=plus(hi,[rt,0,0])
    for(let i=1;i<=sides;i++){
      const a=i*turn/sides,v:Vec=[Math.cos(a),0,Math.sin(a)]
      const b=plus(lo,mul(v,rb)),t=plus(hi,mul(v,rt))
      if(rb){this.tri(lo,p,b,color);this.tri(p,t,b,color)}
      if(rt){this.tri(hi,t,q,color);this.tri(p,q,t,color)}
      p=b;q=t
    }
  }
  ball(center:Vec,radius:Vec,color:string,sides=8){
    const rings=Math.max(3,Math.round(sides*.5))
    const pt=(i:number,j:number):Vec=>{
      const u=i*turn/sides,h=(j/rings-.5)*Math.PI
      return plus(center,[radius[0]*Math.cos(h)*Math.cos(u),radius[1]*Math.sin(h),radius[2]*Math.cos(h)*Math.sin(u)])
    }
    for(let j=0;j<rings;j++)for(let i=0;i<sides;i++){
      const a=pt(i,j),b=pt(i,j+1),c=pt(i+1,j+1),d=pt(i+1,j)
      if(j<rings-1)this.tri(a,b,c,color)
      if(j)this.tri(a,c,d,color)
    }
  }
  beam(from:Vec,to:Vec,radius:number,color:string,sides=6){
    const dir=sub(to,from),h=Math.hypot(...dir)
    if(!h)return
    const y=unit(dir),x=unit(cross(y,Math.abs(y[2])<.9?axes[2]:axes[0])),z=cross(x,y)
    const child=new Builder(this.data,this.world(mul(plus(from,to),.5)),[x,y,z].map(v=>this.direction(v)),this.effect,this.ignition)
    child.cyl(origin,radius,radius,h,color,sides)
  }
}
