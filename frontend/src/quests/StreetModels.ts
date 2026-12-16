import type {Builder,Vec} from '../CityMesh'
import type {CityLife} from './CityLife'
import {shelter} from './Commute'

type Changes=CityLife['effects'][number]
const {sin,cos,PI}=Math
const teal='#26b99f',clay='#d45b47',ink='#213954',tile='#316182',sand='#f3d9aa'
const path='#c8b699',grass='#6fbd74',gold='!#ffcf68',mint='!#70ffe0',lit='!#ffefb0'
const sides=[-1,1]

function tree(g:Builder,x:number,z:number,size:number,tint:string){
  const p=g.group([x,0,z],[0,x,0],size)
  p.cyl([0,.604,0],.166,.101,1.204,'#945844',7)
  p.ball([0,1.671,0],[.793,1.082,.772],tint,8)
  p.ball([-.514,1.46,.232],[.562,.689,.583],tint,6)
  p.ball([.379,1.458,-.27],[.569,.726,.553],tint,6)
}
function light(g:Builder,x:number,z:number,on:boolean){
  g.cyl([x,.729,z],.07,.044,1.458,ink,6)
  g.cyl([x,1.497,z],.154,.203,.302,on?gold:tile,7)
  g.cyl([x,1.732,z],.243,.031,.173,ink,7)
}
function roof(g:Builder,x:number,y:number,z:number,w:number,d:number,h:number,tint:string){
  for(const s of sides){
    const f=z+s*d/2
    g.tri([x-w/2,y,f],[x+w/2,y,f],[x,y+h,f],sand)
    g.quad([x,y+h,z-d/2],[x+s*w/2,y,z-d/2],[x+s*w/2,y,z+d/2],[x,y+h,z+d/2],tint)
    g.beam([x,y+h,z+d/2],[x+s*w/2,y,z+d/2],.067,sand,4)
  }
  g.beam([x,y+h,z-d/2],[x,y+h,z+d/2],.088,tint,6)
}
function windows(g:Builder,x:number,y:number,z:number,on:boolean){
  g.box([x,y,z],[.617,.814,.089],ink)
  g.box([x,y,z+.059],[.511,.703,.039],on?lit:'#518bab')
  g.box([x,y,z+.09],[.04,.723,.049],sand)
  g.box([x,y+.089,z+.091],[.541,.037,.053],sand)
  g.box([x,y-.399,z+.046],[.693,.092,.238],sand)
}
function porch(g:Builder,on:boolean){
  g.box([0,.779,.075],[1.465,1.558,.092],ink)
  for(const s of sides){
    g.box([s*.551,.732,.145],[.263,1.462,.063],teal)
    g.box([s*.711,.821,.166],[.083,1.642,.111],sand)
    g.box([s*.402,.694,.165],[.029,1.338,.062],on?mint:tile)
  }
  g.box([0,1.599,.229],[1.679,.179,.551],sand,.032)
  g.box([0,1.581,.506],[1.36,.063,.034],on?gold:tile)
}
function park(g:Builder,n:number){
  g.box([0,.015,-.439],[10.78,.03,5.934],grass,.014)
  g.box([0,.035,-1.471],[1.626,.01,3.717],path)
  g.box([0,.034,-1.516],[7.141,.01,.954],path)
  for(const s of sides){
    tree(g,4.611*s,-2.496,1.13,s>0?'#62be75':'#67c677')
    tree(g,4.667*s,.283,.773,s>0?'#eb8d80':'#52bc8d')
    for(let i=0;i<2;i++)light(g,s*1.076,1.873-i*3.989,n>=3)
    const b=g.group([s*2.816,0,1.111])
    for(const dir of sides)b.box([dir*.558,.206,0],[.117,.397,.407],ink)
    b.box([0,.395,0],[1.583,.106,.47],'#eba75e')
    b.box([0,.597,-.208],[1.582,.342,.078],'#c37943')
    for(let i=0;i<4;i++){
      const x=2.151+.48*i
      g.ball([s*x,.237,1.983],[.305,.236,.261],'#429263',6)
      g.ball([s*x,.451,1.963],[.086,.072,.089],i%2?'#ff8b67':'#ffce45',5)
    }
  }
  const pond=g.group([-2.684,0,-1.277])
  pond.cyl([0,.165,0],1.27,1.315,.331,sand,20)
  pond.cyl([0,.345,0],1.179,1.184,.06,'#36aed2',20)
  pond.cyl([0,.676,0],.264,.177,.736,sand,9)
  pond.cyl([0,1.065,0],.326,.663,.225,sand,12)
  pond.cyl([0,1.177,0],.575,.576,.051,'#36aed2',12)
  const pavilion=g.group([2.709,0,-1.478])
  pavilion.cyl([0,.119,0],1.268,1.203,.239,sand,8)
  for(let i=0;i<6;i++){
    const a=PI*i/3
    pavilion.cyl([.999*cos(a),1.187,.999*sin(a)],.074,.063,2.053,clay,6)
  }
  pavilion.cyl([0,2.251,0],1.519,1.541,.172,sand,8)
  pavilion.cyl([0,2.777,0],1.523,.206,.898,tile,8)
  pavilion.ball([0,3.312,0],[.129,.151,.129],gold,6)
  pavilion.cyl([0,1.767,0],.214,.289,.422,n>=1?gold:clay,8)
  for(const s of sides)g.cyl([s*.994,1.134,.25],.121,.102,2.244,sand,7)
  g.box([0,2.217,.25],[2.566,.459,.386],ink,.077)
  for(let i=-3;i<=3;i++)g.ball([i*.297,2.237,.447],[.084,.092,.069],n>=1?gold:sand,6)
}

function flats(g:Builder,n:number){
  const colors=['#f27958','#5ac0ac','#e9a64a']
  for(let i=-1;i<=1;i++){
    const x=3.352*i,y=i===1?2.798:3.913,z=i===0?.025:-.409
    g.box([x,y/2,z-1.536],[3.176,y,3.072],colors[i+1],.066)
    g.box([x,y,z-1.509],[3.296,.166,3.269],sand,.033)
    roof(g,x,y+.074,z-1.509,3.296,3.269,.936,i===0?clay:tile)
    g.box([x+.803,y+.532,z-2.139],[.417,.907,.423],ink)
    g.box([x+.803,y+1.013,z-2.139],[.511,.117,.503],sand)
    for(let j=0;j<(i===1?2:3);j++){
      const level=.778+1.206*j
      for(const s of sides){
        windows(g,x+s*.986,level,z+.021,n>=2||i===s&&j===0)
        if(j>0){
          g.box([x+s*.986,level-.395,z+.335],[.862,.117,.484],sand)
          g.box([x+s*.986,level-.265,z+.516],[.811,.237,.128],teal)
          for(const d of sides)g.ball([x+s*.986+.195*d,level-.114,z+.517],[.151,.147,.128],'#fc957f',6)
        }
      }
    }
    if(i===0)porch(g,n>=2)
    else{
      g.box([x,.701,z+.049],[.937,1.403,.132],ink)
      g.box([x,.784,z+.118],[.757,1.23,.044],tile)
      g.box([x,1.489,z+.294],[1.244,.149,.807],sand)
      g.box([x,.019,1.063],[1.016,.038,3.011],path)
    }
  }
  for(const s of sides){
    tree(g,s*4.454,1.34,.863,'#5daf73')
    light(g,s*1.408,1.411,n>=2)
  }
}
function campus(g:Builder,n:number){
  g.box([0,1.888,-1.465],[3.833,3.775,2.93],clay,.055)
  for(const s of sides){
    const x=s*3.396
    g.box([x,1.489,-1.871],[2.974,2.98,2.527],'#c87257',.079)
    g.box([x,3.014,-1.842],[3.147,.167,2.794],sand)
    g.box([x,3.135,-1.881],[2.974,.142,2.45],tile)
    for(const d of sides)for(const y of [.889,2.114])windows(g,x+.684*d,y,-.594,n>=2||d===s)
    for(const u of [.968,1.619]){
      g.cyl([s*u,1.401,.614],.106,.094,2.772,sand,9)
      for(const y of [.119,2.657])g.cyl([s*u,y,.614],.169,.168,.218,sand,8)
    }
    tree(g,4.335*s,1.168,.854,s<0?'#eb9a69':'#5cb879')
    light(g,s*2.487,1.547,n>=4)
  }
  g.box([0,2.811,.275],[3.918,.223,1.456],sand,.046)
  roof(g,0,3.791,-1.218,4.138,3.883,.978,tile)
  g.box([0,3.237,.053],[3.815,.688,.175],clay)
  const face=g.group([0,3.756,.452],[PI/2,0,0])
  face.cyl([0,0,0],.664,.664,.218,ink,16)
  face.cyl([0,.115,0],.534,.534,.043,lit,16)
  g.box([0,3.949,.605],[.061,.426,.032],ink)
  g.beam([0,3.748,.605],[.293,3.856,.605],.037,ink,5)
  porch(g,n>=2)
  for(const s of sides){
    const banner=g.group([s*1.293,2.175,.032])
    banner.box([0,0,0],[.724,.964,.067],tile)
    banner.tri([-.364,-.48,.034],[.364,-.48,.034],[0,-.725,.034],tile)
    banner.box([0,.165,.053],[.521,.067,.027],n>=10?gold:sand)
  }
}

export function pythonLot(g:Builder,site:number,n:number){
  g.box([0,-.687,-.056],[11.16,1.36,7.124],'#486072')
  g.box([0,-.08,-.476],[11.163,.16,6.419],site===0?grass:'#a2abb8')
  g.box([0,-.062,3.042],[11.163,.124,.882],'#b4bdce')
  g.box([0,-.085,3.532],[11.163,.17,.138],sand)
  if(site===0)park(g,n)
  else if(site===1)flats(g,n)
  else campus(g,n)
  g.box([0,.027,1.377],[1.659,.037,2.482],path)
  for(let i=0;i<6;i++)g.box([0,.048,.314+.407*i],[1.506,.014,.346],sand)
}
export function parkMotion(g:Builder,t:number){
  for(let i=0;i<6;i++){
    const a=i*PI/3
    const u=(t*.724+i*.467)%1
    const k=.129+.741*u,x=-2.684+k*cos(a),z=-1.277+k*sin(a)
    const h=1.204+1.153*sin(PI*u)-.762*u*u
    g.ball([x,h,z],[.062,.121,.062],mint,5)
  }
}

// Keep the path on the centre line unobstructed. The queue reaches the two
// short posts at the edge of a workshop, or the actual door in the Python lots.
export function streetFurniture(g:Builder,change:Changes,python:boolean){
  const open=change.transit>0,lit=open||change.walk>0||change.service>0
  shelter(g.group([4.15,0,2.74]),open,lit)
  if(!python){
    const spread=change.access>0?1.496:.981
    for(const s of sides){
      const x=spread*s
      g.cyl([x,.282,2.453],.087,.076,.565,ink,7)
      g.cyl([x,.585,2.453],.106,.102,.136,change.service?mint:gold,8)
      if(change.demand>0){
        g.cyl([x,.953,2.453],.024,.024,.604,ink,5)
        g.tri([x,1.227,2.46],[x+.409*s,1.127,2.46],[x,.963,2.46],teal)
      }
    }
    g.box([0,.021,2.444],[spread*1.86,.042,.095],change.access?mint:sand)
  }
  if(change.walk)for(const d of sides)for(let k=0;k<4;k++){
    g.box([d*(1.134+.413*k),.028,3.376],[.25,.04,.067],mint)
  }
  if(change.transit){
    g.box([2.641,.106,2.651],[.512,.213,.447],ink)
    g.box([2.641,.543,2.651],[.082,.783,.077],ink)
    g.box([2.641,.988,2.651],[.59,.424,.115],teal,.049)
    g.box([2.641,.988,2.714],[.486,.231,.031],mint)
  }
}

// Rings are made from flat quads so even the far marker has a small vertex budget.
export function focusRing(g:Builder,vehicle:boolean){
  const rx=vehicle?.918:.404,rz=vehicle?1.946:.404
  const p=(a:number,r:number,h=.064):Vec=>[rx*cos(a)*r,h,rz*sin(a)*r]
  for(let i=0;i<36;i++){
    const a=PI*i/18,b=PI*(i+1)/18
    g.quad(p(a,.83),p(a,1.045),p(b,1.045),p(b,.83),ink)
    g.quad(p(a,.89,.074),p(a,1,.074),p(b,1,.074),p(b,.89,.074),i%9<2?gold:mint)
  }
}

export function distantWalker(g:Builder,id:number){
  const colors=['#ffc041','#ed635c','#41e8b3','#9a84ff','#ff862f','#50bdff','#ff8ecc','#d1ef56','#fff4da','#50e7ee']
  g.box([0,.162,0],[.231,.324,.153],ink)
  g.box([0,.384,0],[.334,.301,.238],colors[id%10])
  g.box([0,.664,.02],[.314,.289,.294],sand)
}

export function distantCoach(g:Builder,mode:'bus'|'tram'|'taxi',parked:boolean){
  const cab=mode==='taxi',half=cab?1.171:1.817
  const c=cab?'#ffbf35':mode==='tram'?clay:teal
  g.box([0,.453,0],[1.174,.694,2*half],c,.072)
  g.box([0,.996,0],[1.074,.527,cab?1.321:3.433],ink)
  g.box([0,1.253,0],[1.157,.13,cab?1.364:3.497],cab?gold:sand)
  for(const s of sides){
    g.box([s*.542,1.013,0],[.044,.194,cab?1.116:3.107],parked?mint:lit)
    g.box([s*.36,.534,half],[.197,.12,.064],lit)
    g.box([s*.36,.534,-half],[.178,.106,.064],'!#ff6751')
  }
}
