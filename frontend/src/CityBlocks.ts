import type {Builder,Vec} from './CityMesh'

export type BlockKind='home'|'shop'|'tenement'|'tower'|'villa'

const stucco=['#ffda9d','#ffd7c3','#f4e3ba','#abdac8','#ffe6c5','#fda77e','#bacee0','#deaaa7']
const tiles=['#df5147','#377ebe','#358785','#9660a3','#fe8955','#34746f','#6679be','#ba465a']
const glass=['#3c5a93','#336e8e','#5c5b99','#276a76']
const trim='#fff0cc',ink='#294069',gold='!#ffcf72',ice='!#83e6ff'

// Coordinates on a wall are relative to its centre line and to street level.
function panel(m:Builder,x:number,y:number,w:number,h:number,color:string,z=.018){
  const l=x-w/2,r=x+w/2
  m.quad([l,y,z],[r,y,z],[r,y+h,z],[l,y+h,z],color)
}

// Omit the underside of solid forms. A zero top width or depth produces
// a ridge, and zero in both directions produces a pointed roof.
function cap(m:Builder,y:number,h:number,a:number,b:number,u:number,v:number,color:string,end=color){
  for(const s of [-1,1]){
    const p:Vec=[-s*a,y,s*b],q:Vec=[s*a,y,s*b],r:Vec=[s*u,y+h,s*v],t:Vec=[-s*u,y+h,s*v]
    if(u)m.quad(p,q,r,t,color)
    else m.tri(p,q,r,end)
    if(v)m.quad(q,[s*a,y,-s*b],[s*u,y+h,-s*v],r,color)
    else m.tri(q,[s*a,y,-s*b],r,end)
  }
  if(u&&v)m.quad([-u,y+h,v],[u,y+h,v],[u,y+h,-v],[-u,y+h,-v],color)
}

function awning(m:Builder,accent:string){
  for(let i=0;i<7;i++){
    const l=(i-3.5)*.37,r=l+.37,c=i%2?trim:accent
    m.quad([l,1.34,.4],[r,1.34,.4],[r,1.57,0],[l,1.57,0],c)
    panel(m,(l+r)/2,1.18,.37,.16,c,.4)
  }
}

function turret(m:Builder,y:number,roof:string){
  // A corner bay with a steep octagonal roof.
  const tip=y+1.23
  const at=(i:number,h:number,r:number):Vec=>[Math.cos(i*Math.PI/4)*r,h,Math.sin(i*Math.PI/4)*r]
  for(let i=0;i<8;i++){
    const a=at(i,y+.39,.51),b=at(i+1,y+.39,.51)
    m.quad(at(i,0,.51),a,b,at(i+1,0,.51),trim)
    m.tri(at(i,y+.39,.6),[0,tip,0],at(i+1,y+.39,.6),roof)
    if(i<4||i===7)m.quad(at(i,y-.22,.529),at(i,y+.18,.529),at(i+.68,y+.18,.529),at(i+.68,y-.22,.529),gold)
  }
  return tip
}

// A single deterministic variant controls massing, colours and which rooms
// have lights on. Buildings fit inside a 3.2 × 3.2 plot, including projections.
export function block(m:Builder,kind:BlockKind,v:number):number{
  const tower=kind==='tower',flats=kind==='tenement',shop=kind==='shop',villa=kind==='villa'
  const rows=tower?6+v%6:flats?3+v%3:villa?2:shop?1:1+((v>>5)&1)
  const storey=tower?.82:flats?.98:shop?1.66:1.28
  const a=1.21+((v>>8)&3)*.07,b=1.05+((v>>11)&3)*(shop?.045:.09)
  const h=storey*rows+.12,sign=v&1?1:-1
  const paint=tower?glass[(v>>4)&3]:stucco[(v>>3)&7],roof=tiles[(v>>7)&7]
  const stripe=tower?['!#79e5fc','!#91a7ff','!#65f2cd','!#ffd588'][(v>>12)&3]:roof
  let seed=Math.imul(v+1,0x9e3779b1)
  const room=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const light=seed>>>24
    if(light<(tower?107:74))return ink
    return light<(tower?154:226)?(v&4?gold:'!#ffe29b'):ice
  }
  for(let side=0;side<4;side++){
    const yaw=side*Math.PI/2,r=side%2?a:b,w=side%2?b:a
    const wall=m.group([Math.sin(yaw)*r,0,Math.cos(yaw)*r],[0,yaw,0])
    panel(wall,0,0,2*w,h,paint,0)
    panel(wall,0,h-.108,2*w,.108,tower?stripe:trim)
    if(!tower)panel(wall,0,0,2*w,.14,roof)
    if(!side){
      const door=shop?-.84:0
      panel(wall,door,0,.51,.86,ink,.032)
      panel(wall,door,.34,.34,.41,shop?ice:gold,.049)
      if(shop){
        for(const x of [-.135,.65])panel(wall,x,.24,.73,.85,gold)
        awning(wall,roof)
      }else if(!villa){
        for(const s of [-1,1])panel(wall,s*w*.62,.28,w*.38,.48,room())
        wall.quad([-.46,.91,.26],[.46,.91,.26],[.46,.99,0],[-.46,.99,0],tower?stripe:roof)
      }else panel(wall,-sign*.77,.32,.6,.62,gold)
    }
    for(let i=side?0:1;i<rows;i++){
      const y=(i+.28)*storey
      if(tower)panel(wall,0,y,1.72*w,.54,room())
      else if(flats&&side%2)panel(wall,sign*.15,y,1.21*w,.47,room())
      else{
        for(const s of [-1,1])panel(wall,s*w*.49,y,w*(shop?.78:.54),storey*.54,room())
        if(flats&&!side){
          const x=w*.49*(i%2?sign:-sign)
          panel(wall,x,y-.14,1.03,.31,roof,.208)
          wall.quad([x-.515,y+.17,.208],[x+.515,y+.17,.208],[x+.515,y+.17,0],[x-.515,y+.17,0],trim)
        }
      }
    }
    if(tower){
      panel(wall,-w+.059,.09,.118,h-.2,v&8?stripe:'#b3cde4',.038)
      if(!side)panel(wall,sign*w*.33,1,.09,h-1.11,paint,.039)
    }
  }

  const style=(v>>13)&3
  if(tower){
    cap(m,h,.16,a+.09,b+.09,a+.09,b+.09,paint)
    cap(m,h+.16,.49,a-.18,b-.18,style===0?0:a-.32,style===1?0:b-.32,'#7f98c8')
    if(style<=1)return h+.65
    cap(m,h+.65,.28,.66,.6,.52,.46,stripe)
    cap(m,h+.93,style===3?.92:.28,.54,.48,0,0,paint)
    return h+.93+(style===3?.92:.28)
  }
  if(villa){
    cap(m,h,.83,a+.12,b+.12,a*.53,b*.41,roof)
    return turret(m.group([sign*.96,0,.92]),h,roof)
  }
  if((shop||flats)&&style<2){
    cap(m,h,.14,a+.1,b+.1,a+.1,b+.1,roof)
    cap(m.group([sign*.55,0,-.39]),h+.14,.37,.52,.46,.49,.43,paint)
    for(const z of [-.52,0,.52]){
      const x=-sign*.57
      m.quad([x-.5,h+.16,z+.2],[x+.5,h+.16,z+.2],[x+.5,h+.27,z-.2],[x-.5,h+.27,z-.2],'#528cb0')
    }
    return h+.51
  }
  const rise=(flats?.48:.73)+.08*((v>>1)&3)
  if(style===0||style===2){
    cap(m,h,rise,a+.13,b+.13,0,b+.13,roof,paint)
    for(const s of [-1,1]){
      const z=s*(b+.15),y=h+rise*.36
      m.quad([0,y-.16,z],[.16,y,z],[0,y+.16,z],[-.16,y,z],gold)
    }
  }else if(style===1)cap(m,h,rise,a+.13,b+.13,a+.13,0,roof,paint)
  else cap(m,h,rise,a+.13,b+.13,a*.42,b*.37,roof)
  if(v&64){
    const pipe=m.group([sign*.66,0,-.51])
    cap(pipe,h,rise+.07,.155,.16,.155,.16,'#ba695d')
    cap(pipe,h+rise+.07,.12,.21,.21,.21,.21,trim)
    return h+rise+.19
  }
  return h+rise
}
