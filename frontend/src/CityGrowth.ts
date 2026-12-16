import type {Builder,Vec} from './CityMesh'
import type {Plain} from './CityPlains'
import {highwayX,type Place} from './CityDistricts'
import {block,type BlockKind} from './CityBlocks'
import {park} from './CityPark'
import type {Door} from './quests/Footways'

type Point=[number,number]
type Spot={x:number,z:number,r:number}
type Tree=Spot&{v:number,wild?:boolean}
type Strip=Spot&{dx:number,dz:number}
type Lot=Spot&{scale:number,yaw:number,priority:number,walk:number,road:number,at:number,d:number}
const {sin,cos,hypot,abs,min,max}=Math
const wheel:Point=[-62,-5]
// Old trade routes extend existing streets at several angles. Side streets
// join the same spline knots, so the two riverbanks have real connections.
const boulevards:Point[][]=[
  [[-31,-10.65],[-43,-10],[-55,-14],[-71,-11],[-86,-18],[-103,-14],[-116,-22],[-144,-24]],
  [[-31,-37.7],[-48,-36],[-69,-45],[-85,-47],[-105,-40],[-124,-52],[-169,-60]],
  [[-31,-37.7],[-34,-53],[-47,-68],[-54,-84],[-50,-102],[-56,-135],[-89,-182]],
  [[14.55,-37.7],[17,-55],[13,-73],[18,-88],[32,-106],[38,-123],[55,-178]],
  [[-105,-40],[-98,-63],[-81,-78],[-54,-84],[-27,-76],[-8,-75],[13,-73],[39,-78],[60,-70],[83,-72],[103,-56],[127,-46]],
  [[31,-10.65],[42,-12],[56,-7],[76,-8],[93,-15],[111,-12],[146,-17]],
  [[31,-37.7],[44,-40],[60,-47],[84,-46],[103,-56],[112,-80],[127,-94]],
  [[31,-37.7],[32,-52],[39,-78],[49,-93],[72,-102],[88,-96],[112,-80]],
  [[76,-8],[87,9],[102,23],[111,43],[128,54],[174,68]],
  [[-31,5],[-40,17],[-59,24],[-71,33],[-97,34],[-113,22],[-116,-1],[-103,-14]]
]
const streets:Point[][]=[
  [[-31,-1.92],[-47,1],[-62,5],[-76,-1],[-86,-18],[-85,-47],[-98,-63]],
  [[-39,-23.55],[-56,-27],[-69,-23],[-86,-18]],
  [[-76,-1],[-71,-11],[-69,-23],[-69,-45],[-64,-62],[-54,-84],[-67,-100],[-83,-99],[-92,-90],[-81,-78],[-69,-45]],
  [[-31,-37.7],[-27,-49],[-12,-59],[4,-61],[17,-55],[32,-52],[45,-53],[44,-40]],
  [[-14.5,-37.7],[-16,-47],[-12,-59],[-8,-75],[-13,-89],[6,-103],[32,-106]],
  [[-103,-14],[-101,-28],[-105,-40],[-114,-66],[-107,-79],[-92,-90]],
  [[-54,-84],[-28,-98],[-13,-89],[-27,-76],[-34,-53],[-56,-56],[-64,-62]],
  [[-50,-102],[-35,-114],[-12,-108],[6,-103],[18,-88]],
  [[-85,-47],[-90,-58],[-81,-78],[-64,-62]],
  [[-101,-28],[-86,-32],[-69,-23],[-55,-14],[-47,1],[-40,17],[-44,33],[-71,33]],
  [[-40,17],[-30,28],[-30,41],[-44,47],[-60,43],[-71,33]],
  [[-62,5],[-59,24],[-81,16],[-92,5],[-103,-14]],
  [[-113,22],[-99,17],[-81,16],[-76,-1],[-92,5],[-116,-1]],
  [[-85,-47],[-86,-32],[-86,-18]],
  [[-56,-27],[-48,-36],[-47,-68],[-27,-76]],
  [[39,-23.55],[46,-21],[42,-12],[45,3],[31,5]],
  [[31,-1.92],[45,3],[55,12],[56,-7]],
  [[46,-21],[60,-26],[73,-23],[93,-15],[103,-30],[117,-31],[111,-12],[100,2],[102,23]],
  [[46,-21],[51,-34],[44,-40]],
  [[73,-23],[77,-36],[84,-46],[83,-72],[88,-96]],
  [[93,-15],[91,-37],[103,-56],[118,-64],[112,-80]],
  [[31,-37.7],[19,-48],[17,-55]],
  [[45,-53],[48,-64],[39,-78],[26,-87],[18,-88]],
  [[72,-102],[74,-84],[83,-72],[70,-62],[84,-46],[91,-37],[103,-30]],
  [[77,-36],[91,-37],[105,-41],[117,-31]],
  [[87,9],[100,2],[111,-12]],
  [[87,9],[79,21],[88,31],[102,23],[115,12],[100,2]],
  [[-12,-59],[2,-46],[19,-48]],
  [[4,-61],[13,-73],[26,-87],[32,-106],[49,-93],[43,-112],[25,-114],[6,-103]],
  [[-13,-89],[0,-88],[18,-88]],
  [[-48,-36],[-39,-23.55],[-43,-10],[-47,1]],
  [[-86,-32],[-101,-28],[-116,-22]],
  [[-107,-79],[-98,-63],[-114,-66]],
  [[-97,34],[-99,17],[-92,5]],
  [[-27,-49],[-16,-47],[2,-46]]
]

// Neighbour search for the street setbacks, building footprints and trees.
class Sites<T extends Spot>{
  private grid=new Map<number,T[]>()
  add(obj:T){
    const key=Math.floor(obj.x/10)+128*Math.floor(obj.z/10)
    const cell=this.grid.get(key)
    if(cell)cell.push(obj)
    else this.grid.set(key,[obj])
  }
  intersects(x:number,z:number,r:number){
    const key=Math.floor(x/10)+128*Math.floor(z/10)
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const cell=this.grid.get(key+i+128*j)
      if(cell)for(const p of cell)if((p.x-x)**2+(p.z-z)**2<(p.r+r)**2)return true
    }
    return false
  }
}

function curve(nodes:Point[],width:number){
  const path:Strip[]=[]
  for(let i=1;i<nodes.length;i++){
    const a=nodes[max(0,i-2)],b=nodes[i-1],c=nodes[i],d=nodes[min(nodes.length-1,i+1)]
    const n=Math.ceil(hypot(c[0]-b[0],c[1]-b[1])/1.5)
    for(let j=i===1?0:1;j<=n;j++){
      const t=j/n
      const coordinate=(k:number)=>b[k]+.5*t*(c[k]-a[k]+t*(2*a[k]-5*b[k]+4*c[k]-d[k]+t*(3*(b[k]-c[k])+d[k]-a[k])))
      path.push({x:coordinate(0),z:coordinate(1),r:width,dx:0,dz:0})
    }
  }
  path.forEach((s,i)=>{
    const l=path[max(0,i-1)],r=path[min(path.length-1,i+1)]
    const dist=hypot(r.x-l.x,r.z-l.z)
    s.dx=(r.x-l.x)/dist;s.dz=(r.z-l.z)/dist
  })
  return path
}
function side(s:Strip,offset:number):Point{return [s.x-s.dz*offset,s.z+s.dx*offset]}

// Sample the same boulevard the road mesh is built from, including its bends.
export function parkRoad(){
  const path=curve(boulevards[0],1.64)
  return path.slice(0,path.findIndex(p=>p.x===-71)+1)
}

function pave(m:Builder,p:Plain,path:Strip[],major:boolean,id:number){
  const width=path[0].r
  const crown=.106+id*.0013
  const isBridge=(s:Strip)=>abs(s.x-p.river(s.z))<p.width(s.z)+.49
  const vertex=(s:Strip,off:number,h:number):Vec=>{
    const [x,z]=side(s,off)
    return [x,p.elevation(x,z)+h,z]
  }
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i]
    const strip=(u:number,v:number,h:number,color:string)=>m.quad(vertex(a,u,h),vertex(a,v,h),vertex(b,v,h),vertex(b,u,h),color)
    strip(-width,width,.058+id*.0008,'#a9b5b4')
    strip(-width+.32,width-.32,crown,major?'#647390':'#727d90')
    if(major&&i%2)strip(-.047,.047,crown+.015,'#ffe7ae')
    if(!isBridge(a)&&!isBridge(b))continue
    for(const d of [-1,1]){
      const x=d*(width-.09)
      m.quad(vertex(a,x,crown),vertex(b,x,crown),vertex(b,x,-.36),vertex(a,x,-.36),'#819cb8')
      m.powered(2.4).beam(vertex(a,x,.63),vertex(b,x,.63),.064,'!#8cdffd',4)
      m.beam(vertex(a,x,.1),vertex(a,x,.64),.068,'#35678e',4)
      if(i%3===0){
        const [u,v]=side(a,d*(width-.36))
        const h=p.elevation(u,v)
        m.cyl([u,(h-1.3)/2,v],.34,.27,h+1.4,'#7595af',6)
        m.powered(2.3).ball(vertex(a,x,.7),[.14,.16,.14],'!#ffcd72',6)
      }
    }
  }
}

// Around the old centre there are three other taller clusters. Density falls
// gradually towards the countryside, independently of street boundaries.
function useOfLot(x:number,z:number,r:number):BlockKind{
  const d=min(hypot(x+9,z+38),hypot(x-85,z+22)*1.6,hypot(x+76,z+51)*1.4,hypot(x-29,z+82)*1.55)
  const density=max(.09,1-d/49)
  if(r<.127)return 'shop'
  if(r<.127+density**2*.3)return 'tower'
  if(r<.16+density*.66)return 'tenement'
  return r>.82?'villa':'home'
}
const names:Record<BlockKind,string>={
  home:'Частный дом',shop:'Магазин',tenement:'Жилой дом',tower:'Высотка',villa:'Особняк'
}
function oldCity(x:number,z:number,r:number){
  return abs(x)<32.76+r&&z> -39.5-r&&z<10+r||
    abs(x)<15.65+r&&z>=-44-r&&z< -37||
    abs(abs(x)-39.62)<5.55+r&&abs(z+27.98)<3.8+r||
    z>9&&abs(x-highwayX(z))<3.12+r
}
function plant(m:Builder,p:Plain,x:number,z:number,k:number,v:number){
  const y=p.elevation(x,z)-.13
  const conifer=v%3===0
  if(conifer){
    m.cyl([x,y+k*.95,z],.94*k,0,k*2.15,v%2?'#1f695e':'#247a78',5)
    m.cyl([x,y+1.83*k,z],.68*k,0,k*1.89,'#409382',5)
  }else{
    m.cyl([x,y+k*.61,z],k*.12,k*.11,k*1.18,'#815648',4)
    const color=['#72af5d','#659965','#4e917a','#97ac69','#498d71'][v%5]
    const bottom:Vec=[x,y+k*.78,z],top:Vec=[x,y+k*2.83,z]
    const rim=(i:number):Vec=>[x+cos(i*Math.PI/3)*k,y+k*1.58,z+sin(i*Math.PI/3)*k]
    for(let i=0;i<6;i++){
      m.tri(top,rim(i+1),rim(i),color)
      m.tri(bottom,rim(i),rim(i+1),color)
    }
  }
}

// Follow the outermost streets, including the recesses at the inlet and the
// highway. The existing city gardens keep their own layout and spacing.
const north:Point[]=[[-117,-37],[-113,-67],[-91,-90],[-79,-100],[-54,-97],[-35,-114],[-8,-106],
  [6,-103],[27,-114],[44,-111],[72,-102],[88,-96],[112,-80],[117,-42]]
const south:Point[]=[[-117,1],[-112,22],[-96,34],[-71,33],[-44,47],[-30,41],[-28,9],
  [31,6],[44,3],[55,10],[66,-5],[76,-3],[79,20],[90,30],[111,42],[117,-11]]
function edge(line:Point[],x:number){
  for(let i=1;i<line.length;i++){
    const [u,v]=line[i]
    if(x>u)continue
    const [a,b]=line[i-1]
    return b+(v-b)*(x-a)/(u-a)
  }
  return line[line.length-1][1]
}

function woodland(p:Plain,random:()=>number,roads:Sites<Spot>,objects:Sites<Spot>,lots:Lot[],trees:Tree[]){
  const forest=new Sites<Spot>(),homes=new Sites<Spot>()
  for(const lot of lots)homes.add(lot)
  // Jittered patches, then smaller trees fill the remaining clearings.
  // The crowns may overlap one another, but leave buildings and roads clear.
  function scatter(step:number,size:number,left=-166,right=166,top=-167,bottom=126){
    for(let i=left;i<right;i+=step)for(let j=top;j<bottom;j+=step){
      const x=i+random()*step,z=j+random()*step
      const grove=sin(.177*x-.067*z)+cos(.152*z+.082*x)
      if(abs(x)<117&&z>edge(north,x)+grove&&z<edge(south,x)+grove)continue
      const r=size+random()*.83+grove*.095
      const land=p.land(x,z)
      if(land<r+.19||land<r*3&&min(p.land(x-r*.74,z+r*.67),p.land(x+r*.74,z+r*.67))<.12)continue
      if(roads.intersects(x,z,r+.21)||homes.intersects(x,z,r+.45)||objects.intersects(x,z,r*.56))continue
      if(z>9&&z<138&&abs(x-highwayX(z))<3+r*hypot(1,.022*max(0,z-19)))continue
      // Avoid cutting through the approach arch and the original port.
      if(z>0&&z<10+r&&abs(x)<33+r||abs(x+14.5)<4.4+r&&abs(z-12)<1.5+r)continue
      const gap=r*.47
      if(forest.intersects(x,z,gap))continue
      forest.add({x,z,r:gap})
      const pine=random()<.62+.19*grove
      trees.push({x,z,r,v:Math.floor(random()*256)+(pine?256:0),wild:true})
    }
  }
  scatter(2.03,1.08)
  scatter(2.43,.79)
  scatter(2.73,.63)
  // Saplings take root on narrow strips between the highway and the bay.
  scatter(1.33,.46,-36,131,10,57)
}

// Each outer canopy uses just 8–10 triangles. Its lower point or skirt sinks
// into the hillside, avoiding floating crowns on the coarser distant terrain.
const pines=['#236362','#216865','#226d72','#277265']
const leaves=['#529366','#6aa459','#548e71','#81a865']
function wildTree(m:Builder,p:Plain,{x,z,r,v}:Tree){
  const y=p.elevation(x,z),pine=v>=256
  const n=pine&&v%3?4:5,angle=(v%64)*Math.PI/32
  const h=r*((pine?2.54:1.75)+((v>>3)&7)*.093)
  const tip:Vec=[x,y+h,z],root:Vec=[x,y-.53,z]
  const shade=(pine?pines:leaves)[v%4]
  const rim=(i:number,k:number,e:number):Vec=>[x+cos(angle+2*Math.PI*i/n)*k,y+e,z+sin(angle+2*Math.PI*i/n)*k]
  const bottom=pine?-.38:h*.52
  const shoulder:Vec=[x,y+h*.68,z]
  for(let i=0;i<n;i++){
    const a=rim(i,r,bottom),b=rim(i+1,r,bottom)
    if(pine){
      m.tri(shoulder,b,a,shade)
      m.tri(tip,rim(i+1,r*.775,h*.31),rim(i,r*.775,h*.31),v%2?'#34927d':'#388989')
    }else{
      m.tri(root,a,b,'#347663')
      m.tri(tip,b,a,shade)
    }
  }
}

export const streetCurves=[...boulevards,...streets].map((points,i)=>curve(points,i<boulevards.length?1.64:1.13))

export function grow(m:Builder,p:Plain,random:()=>number,place:Place,sites:{x:number,z:number,yaw:number}[]=[],doors:Door[]=[]){
  const roads=new Sites<Spot>(),objects=new Sites<Spot>(),lots:Lot[]=[]
  const paths=streetCurves
  for(const s of sites){
    // Leave room for the urban project before distributing the 630 ordinary lots.
    for(const u of [-4,0,4])for(const v of [-1.6,1.52,7.8]){
      objects.add({x:s.x+u*cos(s.yaw)+v*sin(s.yaw),z:s.z-u*sin(s.yaw)+v*cos(s.yaw),r:v>5?2.45:3.18})
    }
  }
  for(const [i,path] of paths.entries()){
    pave(m,p,path,i<boulevards.length,i)
    for(const s of path)roads.add(s)
  }
  const [wx,wz]=wheel,wy=p.elevation(wx,wz)
  // Keep the turning circle and the passenger platform clear of buildings.
  objects.add({x:-71,z:-11,r:3.17})
  objects.add({x:-59,z:-11.1,r:2.85})
  objects.add({x:wx,z:wz,r:6.16})
  place('Колесо обозрения',[wx,wy+3.9,wz],.18,1.3,()=>park(m.powered(1.71).group([wx,wy+.17,wz])),false)

  // Register setbacks against all roads first. A house faces the local
  // tangent, including at a bend. Neither power plants nor bridges get lots.
  const candidates:Lot[]=[]
  for(const [road,path] of paths.entries()){
    for(const d of [-1,1])for(const inner of [0,1]){
      let dist=random()*3
      for(let j=1;j<path.length;j++){
        const s=path[j],a=path[j-1]
        dist-=hypot(s.x-a.x,s.z-a.z)
        if(dist>0)continue
        const scale=.72+random()*.31,r=scale*1.92
        dist+=1.17+random()*.64
        const walk=r+.24+random()*.63+inner*4.12
        const [x,z]=side(s,d*(s.r+walk))
        if(abs(x)>117||z< -114||z>47||oldCity(x,z,r)||p.land(x,z)<r+1.12||roads.intersects(x,z,r+.06))continue
        const yaw=Math.atan2(d*s.dz,-d*s.dx)+(random()-.5)*.15
        const fringe=max(abs(x)/119,abs(z+31)/88)
        const priority=random()+inner*.53+.21*fringe+.17*cos(x*.158+z*.089)*sin(z*.24)
        candidates.push({x,z,r,scale,yaw,priority,walk,road,at:j,d})
      }
    }
  }
  candidates.sort((a,b)=>a.priority-b.priority)
  for(const lot of candidates){
    if(objects.intersects(lot.x,lot.z,lot.r))continue
    objects.add(lot)
    lots.push(lot)
    if(lots.length===630)break
  }

  const key=({x,z}:Spot)=>Math.floor(x/16)+64*Math.floor(z/16)
  lots.sort((a,b)=>key(a)-key(b))
  for(const lot of lots){
    const {x,z,scale,yaw}=lot
    const kind=useOfLot(x,z,random()),variant=Math.floor(random()*65536)
    const h=p.elevation(x,z)+.159
    const centre:Vec=[x,h,z]
    const delay=1.19+min(.63,hypot(x,z+27)*.0046+random()*.119)
    place(names[kind],centre,yaw+.25,kind==='tower'?1.61:2.35,()=>{
      const g=m.powered(delay).group([x,h,z],[0,yaw,0],scale)
      g.box([0,-.224,0],[3.32,.448,3.32],kind==='villa'?'#9aa886':'#a7acb3')
      // Front stoop and a sloped path leading to the pavement. Rear
      // gardens have a short walk, keeping it off neighbours' plots.
      const offset=kind==='shop'?-.84:0
      const end=min(lot.walk+.09,3.35)/scale
      const foot=(d:number):Vec=>{
        const pt=g.world([offset+d,0,end])
        pt[1]=p.elevation(pt[0],pt[2])+.084
        return pt
      }
      m.quad(g.world([offset-.41,.01,1.52]),foot(-.41),foot(.41),g.world([offset+.41,.01,1.52]),'#c6bab3')
      // Only a front-row dwelling has a continuous path to the pavement.
      if(lot.walk<3.35&&kind!=='shop'&&kind!=='tower'){
        const point=([x,y,z]:Vec)=>({x,y,z})
        const facade=1.05+((variant>>11)&3)*.09 // same front wall as CityBlocks.block
        doors.push({door:point(g.world([0,.01,facade+.032])),yaw,road:lot.road,at:lot.at,side:lot.d,
          stoop:point(g.world([0,.01,1.52])),foot:point(foot(0))})
      }
      if(kind==='villa'||kind==='home'&&variant%3===0){
        for(const s of [-1,1])g.box([s*1.04,.15,1.55],[.94,.3,.25],s<0?'#62ae76':'#72ad63')
      }
      const height=block(g,kind,variant)
      centre[1]+=height*scale*.49
    })
  }
  // Lit marker posts trace the older through-roads; leave crossings clear.
  for(const [id,path] of paths.entries()){
    const step=id<boulevards.length?4:7
    for(let i=1;i<path.length;i+=step){
      const s=path[i],d=(i-1)/step%2===0?1:-1
      const [x,z]=side(s,d*(s.r-.16))
      if(sites.some(a=>hypot(a.x-x,a.z-z)<7.8))continue
      if(p.land(x,z)<.7||oldCity(x,z,.1)||roads.intersects(x,z,-.49)||abs(x+59)<3&&abs(z+12)<3||hypot(x+71,z+11)<3.15)continue
      const h=p.elevation(x,z)
      m.cyl([x,h+.91,z],.074,.057,1.7,'#355270',4)
      m.animated(21).powered(2.1+min(.69,hypot(x,z+18)*.0056)).box([x,h+1.82,z],[.24,.29,.24],'!#ffcd72')
    }
  }

  // Trees gather in small loose groves and in gaps left by the streets.
  const trees:Tree[]=[]
  function canopy(x:number,z:number,r:number){
    if(oldCity(x,z,r)||p.land(x,z)<1.02||objects.intersects(x,z,r)||roads.intersects(x,z,r*.84))return
    const tree={x,z,r,v:Math.floor(random()*30)}
    objects.add(tree)
    trees.push(tree)
  }
  for(let i=0;i<380;i++){
    const x=random()*309-154,z=random()*222-150
    for(let j=0;j<7;j++)canopy(x+random()*11-5,z+random()*10-5,.74+random()*.76)
  }
  for(const {x,z,yaw} of lots)if(random()<.63){
    canopy(x+cos(yaw)*2.65,z-sin(yaw)*2.65,.53+random()*.36)
  }
  // Mature gardens fill the gaps behind homes rather than forming a
  // continuous tree wall at the edge of town.
  for(let i=0;i<2450;i++){
    const x=random()*230-115,z=random()*156-111
    if(sin(x*.227-z*.16)+cos(z*.24)<-.93)continue
    canopy(x,z,.49+random()*.68)
  }
  for(let i=0;i<75;i++){
    const z=12+random()*54
    canopy(highwayX(z)-(5.1+random()*6.5),z,.7+random()*.84)
  }
  woodland(p,random,roads,objects,lots,trees)
  trees.sort((a,b)=>key(a)-key(b))
  for(const tree of trees){
    if(tree.wild)wildTree(m,p,tree)
    else plant(m,p,tree.x,tree.z,tree.r,tree.v)
  }
}
