import type {cityPatch} from './CitySite'
import {planetRelief} from './PlanetPalette'
import {project} from './SphericalView'

type Patch=ReturnType<typeof cityPatch>
type Vec=ReturnType<typeof project>
type XY={x:number,y:number}
type Lot=XY&{level:number,shore:boolean,style:number,floors:number,w:number,d:number,spire:boolean,shift:number}
const {sin,cos,hypot,min,max,PI}=Math
const pitch=32, radius=216, half=128
const gold='#ffd070',mint='#84ffef',cream='#fff5ca',ink='#0d2145'
const clamp=(v:number)=>max(0,min(1,v))
const tint=(rgb:number[],base:number[],f:number)=>
  'rgb('+rgb.map((v,i)=>Math.round(v*f+base[i]*(1-f))).join(',')+')'

// Grow out from the actual plateau. Prefer flat, connected land and build
// raised waterfront lots on narrow peninsulas. A new stage only extends
// the existing street plan; it never rearranges the previous neighbourhood.
function layout(patch:Patch,seed:string){
  let bits=patch.tone+41
  for(const char of seed)bits=Math.imul(bits^char.charCodeAt(0),16777619)
  const random=()=>((bits=Math.imul(bits,1664525)+1013904223|0)>>>0)/4294967296
  const angle=(.42+random()*.35)*(random()<.5?1:-1)
  const c=cos(angle),s=sin(angle)
  const elevation=(x:number,y:number)=>patch.height((x*c-y*s)/radius,(y*c+x*s)/radius)
  const plots=[]
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
    if(Math.abs(i)+Math.abs(j)>3)continue
    const x=i*pitch,y=j*pitch
    const h=elevation(x,y)
    const floor=min(h,elevation(x-10,y),elevation(x+10,y),elevation(x,y+10),elevation(x,y-10))
    const quality=3*min(.32,h)+min(.25,floor)-hypot(i,j)*.56+random()*.34
    plots.push({x,y,h,quality})
  }
  const lots:Lot[]=[]
  const streets=new Map<string,{x:number,y:number,dx:number,dy:number,level:number,traffic:number}>()
  const stages=[0,1,2,2,3,4,4,5,5,6,6,7,7,8,8,9,10,10]
  for(const [index,level] of stages.entries()){
    const candidates=plots.filter(p=>index===0?!p.x&&!p.y:lots.some(q=>hypot(q.x-p.x,q.y-p.y)===pitch))
    const plot=candidates.sort((a,b)=>b.quality-a.quality)[0]
    plots.splice(plots.indexOf(plot),1)
    const {x,y,h}=plot
    const inner=hypot(x,y)<pitch*1.6
    const floors=index===0?2:inner?3+Math.floor(random()*4):2+Math.floor(random()*2)
    const style=random()
    lots.push({x,y,level,shore:h<=0,style,floors,
      w:index===0?10:7+random()*3,d:index===0?9:6+random()*3,
      spire:index===0||inner&&style>.62,
      shift:Math.max(-2,min(h*6,3))})
    // Shared boundaries become a single road, not two overlapping lights.
    for(const dy of [0,pitch])for(const offset of [0,pitch]){
      const dx=pitch-dy,u=x-pitch/2+(dy?offset:0),v=y-pitch/2+(dx?offset:0)
      const key=[u,v,dy].join('/')
      if(!streets.has(key))streets.set(key,{x:u,y:v,dx,dy,level,traffic:random()})
    }
  }
  const roads=Array.from(streets.values())
  // The initial depot already has four access roads. They widen into the
  // actual adjacent streets as new blocks open, keeping the site recognisable.
  const access=roads.filter(({x,y,dx,dy,level})=>level>0&&(
    (dx&&Math.abs(x+dx/2)===pitch&&y===Math.sign(x)*pitch/2)||
    (dy&&Math.abs(y+dy/2)===pitch&&x===-Math.sign(y)*pitch/2)))
  return {c,s,lots,roads,access}
}

// Cache tiny radial lights instead of applying an expensive CSS filter to
// the entire globe every frame (notably on WebKitGTK software compositors).
function halo(color:string){
  const sprite=document.createElement('canvas')
  sprite.width=sprite.height=48
  const ctx=sprite.getContext('2d')!
  const gradient=ctx.createRadialGradient(24,24,0,24,24,24)
  gradient.addColorStop(0,color)
  gradient.addColorStop(.38,color+'7a')
  gradient.addColorStop(1,color+'00')
  ctx.fillStyle=gradient;ctx.fillRect(0,0,48,48)
  return sprite
}

export function surfaceCity(canvas:HTMLCanvasElement,patch:Patch,seed:string,chapterCount:number){
  const ctx=canvas.getContext('2d')!
  const {c,s,lots,roads,access}=layout(patch,seed)
  const [sea,ground]=planetRelief(patch.tone)
  const wall=tint(sea,[28,58,102],.38),roof=tint(ground,[221,251,255],.46)
  const shade=tint(sea,[7,20,48],.17),plaza=tint(sea,[26,57,79],.29)
  const amber=halo(gold),aqua=halo(mint),shadow=halo('#061b40')
  function polygon(points:XY[],fill:string){
    ctx.beginPath();ctx.moveTo(points[0].x,points[0].y)
    for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y)
    ctx.closePath();ctx.fillStyle=fill;ctx.fill()
  }
  function line(a:XY,b:XY,color:string,width:number){
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y)
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()
  }
  function spark(p:XY,r:number,color:string){
    ctx.beginPath();ctx.arc(p.x,p.y,r,0,2*PI)
    ctx.fillStyle=color;ctx.fill()
  }
  function light(p:XY,r:number,source:HTMLCanvasElement){
    ctx.drawImage(source,p.x-r,p.y-r,2*r,2*r)
  }
  const between=(a:XY,b:XY,f:number)=>({x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f})
  const add=(a:XY,b:XY,f=1)=>({x:a.x+b.x*f,y:a.y+b.y*f})
  let lastTime=-Infinity,lastAngle='',stage=-1,from=0,start=-Infinity,settled=false,lastMoving=false
  return (value:number,view:number[],spin:number,center:Vec,moving:boolean)=>{
    const level=max(0,min(chapterCount,Math.floor(value)||0))
    const now=performance.now()
    const {lon,lat}=patch
    // East and south form the rotating tangent basis, including at the poles.
    // Spin must also turn the grid when the city centre hardly moves.
    const east=project(view,spin,lon+PI/2,0),south=project(view,spin,lon,lat+PI/2)
    const orientation=[center.x,center.y,east.x,east.y,south.x,south.y].map(n=>Math.round(n*260)).join(',')
    const changed=stage!==level
    if(changed){
      from=stage
      start=moving&&stage>=0&&stage<level?now:-Infinity
      stage=level
    }
    if(!moving)start=-Infinity
    const progress=clamp((now-start)/910)
    if(!changed&&settled&&progress===1&&moving===lastMoving&&orientation===lastAngle&&(!moving||now-lastTime<88))return
    lastTime=now;lastAngle=orientation;settled=progress===1;lastMoving=moving
    const reveal=(at:number)=>{
      if(at<=from||progress===1)return 1
      const delay=.43*(at-from-1)/max(1,stage-from-1)
      return 1-(1-clamp((progress-delay)/(1-delay)))**3
    }
    // Same exponential map as patch.height(), projected in planet radii.
    function at(u:number,v:number):Vec{
      const distance=hypot(u,v),angle=distance/radius
      const k=distance?sin(angle)/distance:0
      const a=(u*c-v*s)*k,b=(v*c+u*s)*k,z=cos(angle)
      return {x:radius*(east.x*a+south.x*b+center.x*(z-1)),
        y:radius*(east.y*a+south.y*b+center.y*(z-1)),
        depth:east.depth*a+south.depth*b+center.depth*z}
    }
    const active=lots.filter(l=>l.level<=stage)
    const towers=active.map(l=>({...l,base:at(l.x,l.y),growth:reveal(l.level)}))
    const seconds=moving?now*.001:0
    ctx.clearRect(0,0,canvas.width,canvas.height)
    ctx.save()
    ctx.translate(half,half)
    ctx.lineJoin='round';ctx.lineCap='round'
    ctx.beginPath();ctx.arc(-center.x*radius,-center.y*radius,radius-1,0,2*PI);ctx.clip()
    // Each lot casts a local shadow. The areas between districts stay
    // transparent, showing the owner's land and water through the network.
    for(const tower of towers){
      const {x,y,base,growth,shore}=tower
      if(base.depth<=0)continue
      ctx.globalAlpha=growth*clamp(base.depth*6)
      light({x:base.x+2,y:base.y+3},39,shadow)
      const block=[at(x-13,y-13),at(x+13,y-13),at(x+13,y+13),at(x-13,y+13)]
      polygon(block,shore?'#196982':plaza)
      if(shore){
        line(block[0],block[1],'#7deaff',1.8)
        line(block[0],block[3],'#55a3c6',1.8)
      }
    }
    for(const {x,y,dx,dy,level} of access){
      if(level<=stage&&reveal(level)===1)continue
      const a=at(x,y),b=at(x+dx,y+dy)
      const depth=min(a.depth,b.depth)
      if(depth<0)continue
      ctx.globalAlpha=clamp(depth*6)*(level>stage?1:1-reveal(level))
      const end=x*dx+y*dy>0?b:a
      line(a,b,ink,5.4)
      line(a,b,'#c7e5ef',1.45)
      light(end,9,amber)
      spark(end,2.4,gold)
    }
    const visibleRoads=[]
    for(const road of roads){
      if(road.level>stage)break
      const {x,y,dx,dy}=road
      const a=at(x,y),b=at(x+dx,y+dy)
      const depth=min(a.depth,b.depth)
      if(depth<0)continue
      const growth=reveal(road.level)
      const end=between(a,b,growth)
      const weight=.52+.48*depth
      ctx.globalAlpha=growth*clamp(depth*7)
      line(a,end,'#152442',7*weight)
      line(a,end,'#536684',4.6*weight)
      visibleRoads.push({a,b:end,weight,opacity:ctx.globalAlpha,traffic:road.traffic})
    }
    for(const {a,b,weight,opacity,traffic} of visibleRoads){
      ctx.globalAlpha=opacity
      line(a,b,stage>=3?'#ffc574':'#96c0de',1.4*weight)
      if(stage>=2&&traffic<.53){
        light(a,7,amber)
        spark(a,1.35*weight,cream)
      }
      if(stage&&traffic<.22){
        const car=between(a,b,(traffic*11+seconds*.43)%1)
        light(car,6,aqua)
        spark(car,1.8,mint)
      }
    }

    // Sort in the viewing direction before drawing the near facades. A
    // gentle oblique rise keeps the windows visible even directly overhead.
    const order=(p:Vec)=>p.y+p.depth*radius*.65
    towers.sort((a,b)=>order(a.base)-order(b.base))
    const grown=progress===1?stage:from+(stage-from)*(1-(1-progress)**3)
    const hubFloors=2+Math.floor(stage*.6)
    for(const {x,y,w,d,base,growth,level:opened,style,floors,shift,spire} of towers){
      if(base.depth<=0||!growth)continue
      const hub=opened===0
      const rows=hub?hubFloors:floors
      const height=(hub?13+grown*4.4:5+floors*5+shift)*growth
      const rise={x:.52*(center.x+base.x/radius),y:-.7+.3*(center.y+base.y/radius)}
      const corners=[at(x-w,y-d),at(x+w,y-d),at(x+w,y+d),at(x-w,y+d)]
      const top=corners.map(p=>add(p,rise,height))
      const faceColor=style>.48?wall:'#205380'
      const glass=hub||style>.65?mint:gold
      const lit=hub||style>.65?aqua:amber
      ctx.globalAlpha=growth*clamp(base.depth*7)
      for(let j=0;j<4;j++){
        const k=(j+1)%4,a=corners[j],b=corners[k]
        const width=hypot(b.x-a.x,b.y-a.y)
        if((b.x-a.x)*rise.y-(b.y-a.y)*rise.x<=0)continue
        polygon([a,b,top[k],top[j]],j%2?shade:faceColor)
        line(a,top[j],ink,1.45)
        if(width<4)continue
        for(let r=0;r<rows;r++){
          const z=height*(r+.54)/rows
          const left=add(a,rise,z),right=add(b,rise,z)
          const accent=(r+j+opened)%4===0
          const color=stage===0?'#84b9d1':accent?cream:glass
          if(style<.36||hub){
            line(between(left,right,.15),between(left,right,.85),color,hub?2.45:1.9)
          }else{
            for(let col=0;col<3;col++){
              const window=between(left,right,.22+col*.28)
              spark(window,1.36,(col+r+j)%5===0?'#496284':color)
            }
          }
        }
      }
      polygon(top,hub?'#edffff':style>.8?'#ffd3a0':roof)
      line(top[0],top[1],cream,1.45)
      const apex=add(base,rise,height)
      if(spire||hub){
        polygon(top.map(p=>between(apex,p,.62)),wall)
        const crown=add(apex,rise,hub?5:3)
        polygon(top.map(p=>add(between(apex,p,.52),rise,hub?5:3)),glass)
        const tip=add(crown,rise,hub?11+grown*.62:8)
        line(crown,tip,ink,3.8)
        line(crown,tip,'#bcf9ff',1.8)
        const wave=.5+.5*sin(seconds*2.6+opened)
        light(tip,(hub?13:7)+wave*4,stage?lit:amber)
        spark(tip,hub?3.2:2.3,stage?cream:'#ffad54')
      }else if(style>.48){
        polygon(top.map(p=>between(apex,p,.62)),shade)
        line(between(apex,top[3],.3),between(apex,top[1],.3),glass,1.7)
      }else{
        const tree=at(x+10.3,y+10.3)
        spark(tree,3.5,'#0f453e')
        spark(add(tree,rise,3),3.2,'#44af87')
        spark(add(tree,rise,5),2.2,'#92ecb1')
      }
      if(stage>=3&&style>.6)light(add(apex,rise,-2),9,lit)
    }
    ctx.restore()
    if(changed){
      canvas.dataset.stage=String(stage)
      canvas.dataset.buildings=String(active.length)
      canvas.dataset.lights=String(active.reduce((sum,l)=>sum+(l.spire?1:0)+
        (stage?(l.level===0?hubFloors:l.floors)*4:0),0))
    }
  }
}
