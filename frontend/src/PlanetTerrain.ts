// Elevation is a function of the owner's seed, catalogue ID and direction on a unit sphere.
// Sample once at the same coordinates for every view, including both poles.
const cols=128,rows=cols/2,tau=2*Math.PI
const clamp=(v:number)=>Math.max(0,Math.min(1,v))
const mix=(a:number,b:number,t:number)=>a+(b-a)*t
const smooth=(t:number)=>t*t*(3-2*t)
function generator(seed:number){
  let x=seed
  return ()=>{
    x=(Math.imul(x,1664525)+1013904223)>>>0
    return x/4294967296
  }
}
const random=generator(21)
const values=Float32Array.from({length:65536},()=>random()*2-1)

function plane(i:number,x:number,y:number){
  return mix(mix(values[i&65535],values[(i+1)&65535],x),
             mix(values[(i+97)&65535],values[(i+98)&65535],x),y)
}
function noise(x:number,y:number,z:number){
  const a=Math.floor(x),b=Math.floor(y),c=Math.floor(z)
  const u=smooth(x-a),v=smooth(y-b),w=smooth(z-c)
  const i=a+97*b+937*c
  return mix(plane(i,u,v),plane(i+937,u,v),w)
}

// V1 uses all 128 bits in the sfc32 state. Mixing the catalogue ID before
// warming up gives a different stream per profession, regardless of render order.
function personalGenerator(seed:string,id:number){
  let a=parseInt(seed.slice(0,8),16),b=parseInt(seed.slice(8,16),16)
  let c=parseInt(seed.slice(16,24),16),d=parseInt(seed.slice(24),16)^Math.imul(id,0x9e3779b1)
  const next=()=>{
    const result=(a+b+d)|0
    d=(d+1)|0
    a=b^(b>>>9)
    b=(c+(c<<3))|0
    c=(((c<<21)|(c>>>11))+result)|0
    return (result>>>0)/4294967296
  }
  for(let i=0;i<16;i++)next()
  return next
}

// Pick a starting meridian with both ocean and land near the centre of the
// thumbnail. Rotate whole columns so every resolution gets the same coast.
function faceCoast(heights:Float32Array){
  let offset=0,best=Infinity
  for(let start=0;start<cols;start+=cols/8){
    let land=0
    for(let y=rows/4;y<3*rows/4;y+=2)for(let x=cols*3/8;x<cols*5/8;x+=2){
      if(heights[y*cols+((x+start)%cols)]>0)land++
    }
    const score=Math.abs(land-110) // about 43% of 16 × 16 samples
    if(score<best){best=score;offset=start}
  }
  if(!offset)return heights
  const rotated=new Float32Array(heights.length)
  for(let j=0;j<=rows;j++)for(let i=0;i<cols;i++){
    rotated[j*cols+i]=heights[j*cols+(i+offset)%cols]
  }
  return rotated
}

export function terrain(id:number,seed:string){
  const rng=personalGenerator(seed,id)
  const ox=rng()*500,oy=rng()*500,oz=rng()*500
  const scale=1.65+1.23*rng(),warp=.26+.36*rng()
  const coast=.01+.09*rng(),detail=.16+.12*rng()
  const heights=new Float32Array(cols*(rows+1))
  let sum=0,squares=0,area=0
  for(let j=0;j<=rows;j++){
    const lat=(j/rows-.5)*Math.PI
    const radius=j===0||j===rows?0:Math.cos(lat)
    const y=oy+scale*Math.sin(lat)
    for(let i=0;i<cols;i++){
      const lon=(i/cols-.5)*tau
      const x=ox+scale*radius*Math.sin(lon),z=oz+scale*radius*Math.cos(lon)
      const u=x+warp*noise(y,z,x),v=y+warp*noise(z,x,y),w=z+warp*noise(x,y,z)
      const h=.77*noise(u,v,w)+detail*noise(2.35*u,2.35*v,2.35*w)
        +.078*noise(4.7*u,4.7*v,4.7*w)+.029*noise(9*x,9*y,9*z)
      heights[j*cols+i]=h
      sum+=h*radius;squares+=h*h*radius;area+=radius
    }
  }
  // Area weighting prevents the stretched polar rows from setting the sea level.
  const mean=sum/area,gain=.335/Math.sqrt(squares/area-mean*mean)
  for(let i=0;i<heights.length;i++)heights[i]=(heights[i]-mean)*gain-coast
  return faceCoast(heights)
}

function cubic(a:number,b:number,c:number,d:number,t:number){
  return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
}

// Separable cubic interpolation keeps coastlines smooth when zooming in.
// Longitudes repeat. A sample over a pole returns along the opposite meridian.
function elevations(field:Float32Array,width:number){
  const height=width/2
  const horizontal=new Float32Array((rows+3)*width)
  for(let y=-1;y<=rows+1;y++){
    const over=y<0||y>rows
    const row=(y<0?1:y>rows?rows-1:y)*cols
    for(let x=0;x<width;x++){
      const u=(x+.5)*cols/width+(over?cols/2:0)
      const i=Math.floor(u),mask=cols-1
      horizontal[(y+1)*width+x]=cubic(field[row+((i-1)&mask)],field[row+(i&mask)],
        field[row+((i+1)&mask)],field[row+((i+2)&mask)],u-i)
    }
  }
  const out=new Float32Array(width*height)
  for(let y=0;y<height;y++){
    const v=(y+.5)*rows/height,j=Math.floor(v)
    for(let x=0;x<width;x++){
      const i=j*width+x
      out[y*width+x]=cubic(horizontal[i],horizontal[i+width],horizontal[i+2*width],horizontal[i+3*width],v-j)
    }
  }
  return out
}

// Contour steps from deep ocean through shallow water, beach and uplands.
// Each row gives elevation, land fraction, brightness and highlight.
const levels=[
  [-1.6,0,.49,0],[-.59,0,.73,0],[-.37,0,.90,0],[-.22,0,1,0],
  [-.125,.05,1,.12],[-.065,.16,1,.24],[-.025,.32,1,.46],
  [0,.83,1,.6],[.035,1,1,.28],[.117,1,1,.10],[.22,1,.97,0],
  [.345,1,.87,0],[.47,1,.76,0],[.63,1,.65,0],[1.6,1,.55,0]
]
function ramp(sea:number[],land:number[]){
  const colors=new Float32Array(2048*4)
  let band=0
  for(let i=0;i<2048;i++){
    const h=(i-1024)/900
    while(levels[band+1][0]<=h)band++
    const a=levels[band],b=levels[band+1]
    const t=.52*(h-a[0])/(b[0]-a[0])
    for(let k=0;k<3;k++){
      const from=mix(mix(sea[k],land[k],a[1])*a[2],255,a[3])
      const to=mix(mix(sea[k],land[k],b[1])*b[2],255,b[3])
      colors[4*i+k]=mix(from,to,t)
    }
    colors[4*i+3]=band
  }
  return colors
}

export function paintTerrain(field:Float32Array,id:number,colors:number[][],width:number){
  const heights=elevations(field,width)
  const data=new Uint8ClampedArray(heights.length*4)
  const lookup=ramp(colors[0],colors[1])
  const grain=generator(1471+id)
  const step=Math.max(1,width/1024),mask=width-1
  const last=width/2-1
  for(let y=0;y<=last;y++){
    const above=Math.max(0,y-step)*width,below=Math.min(last,y+step)*width
    const far=Math.max(0,y-3*step)*width
    for(let x=0;x<width;x++){
      const index=y*width+x,h=heights[index]
      const entry=Math.max(0,Math.min(2047,Math.round(h*900)+1024))*4
      const band=lookup[entry+3]
      const edge=levels[band][0],next=levels[band+1][0]
      const nw=heights[above+((x-step)&mask)],se=heights[below+((x+step)&mask)]
      const up=heights[far+((x-3*step)&mask)]
      const bevel=nw<edge ? .14 : 0
      const shadow=((se<edge ? .085 : 0)+(nw>next ? .15 : up>next ? .085 : 0))*(width===256 ? .48 : 1)
      const shade=1-shadow
      const fleck=(grain()-.5)*5
      for(let k=0;k<3;k++)data[4*index+k]=mix(lookup[entry+k]*shade,255,bevel)+fleck
      data[4*index+3]=255
    }
  }
  return data
}

// Still images use the same zero-angle view and lighting as the interactive map.
// The projection is shared by all 36 icons and their satellites.
export const iconSize=160
let rays:Float32Array|undefined
function iconProjection(){
  if(rays)return rays
  const n=iconSize
  rays=new Float32Array(n*n*8)
  for(let i=0;i<n*n;i++){
    const x=(i%n+.5)*2/n-1,y=(Math.floor(i/n)+.5)*2/n-1
    const depth=1-x*x-y*y
    if(depth<=0)continue
    const z=Math.sqrt(depth),j=i*8
    const u=(Math.atan2(x,z)/tau+.5)*256-.5
    const v=(Math.asin(y)/Math.PI+.5)*128-.5
    const sun=-.48*x-.65*y+.55*z
    rays[j]=(Math.floor(v)*256+Math.floor(u))*4
    rays[j+1]=u-Math.floor(u);rays[j+2]=v-Math.floor(v)
    rays[j+3]=.53+.51*clamp((sun+.42)/1.28)
    rays[j+4]=.13*clamp(-.32*x-.45*y+.833*z)**12
    rays[j+5]=.27*clamp(.47-sun)**2
    rays[j+6]=.65*(1-z)**3
    rays[j+7]=255*clamp(depth*n/4)
  }
  return rays
}

export function projectIcon(atlas:Uint8ClampedArray,offset=0,image=new ImageData(iconSize,iconSize)){
  const projection=iconProjection()
  const shadow=[12,54,112],rim=[102,240,247]
  for(let i=0;i<image.data.length;i+=4){
    const j=i*2
    if(!projection[j+7])continue
    // Interpolate across the wrapped longitude, never into the next latitude.
    const row=projection[j]&~1023
    const longitude=(projection[j]-row)/4+projection[j+1]-offset
    const x=Math.floor(longitude)
    const a=row+4*(x&255),b=row+4*((x+1)&255)
    const u=longitude-x,v=projection[j+2],light=projection[j+3]
    for(let k=0;k<3;k++){
      const value=mix(mix(atlas[a+k],atlas[b+k],u),mix(atlas[a+k+1024],atlas[b+k+1024],u),v)
      const lit=mix(value*light+24*k*(1-light),255,projection[j+4])
      image.data[i+k]=mix(mix(lit,shadow[k],projection[j+5]),rim[k],projection[j+6])
    }
    image.data[i+3]=projection[j+7]
  }
  return image
}
