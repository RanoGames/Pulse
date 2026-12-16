import {Builder} from '../CityMesh'

const {PI,sin,cos}=Math
const ink='#152640',navy='#274370',snow='#fff3d4',wood='#c57c52',sea='#189bbf'
const mint='!#6affda',ice='!#7deaff',sun='!#ffcd59',rose='!#ff649b',milk='!#fff1c6'
const lights=[ice,rose,sun,mint]
const lamp=(n:number,i:number,c:string)=>n>=i?c:'#455576'

// The rim of a real ring, rather than a stack of opaque cylinders.
function hoop(g:Builder,r:number,width:number,color:string,count=20){
  for(let i=0;i<count;i++){
    const a=2*PI*i/count,b=2*PI*(i+1)/count
    g.beam([cos(a)*r,sin(a)*r,0],[cos(b)*r,sin(b)*r,0],width,color,4)
  }
}

function skate(g:Builder){
  g.box([0,0,0],[1.6,.12,.43],ice,.05)
  for(const x of [-.47,.36])g.box([x,.17,0],[.12,.3,.2],snow)
  g.box([0,.46,0],[1.54,.48,.56],snow,.16)
  g.box([-.42,.8,0],[.72,.8,.58],snow,.12)
  g.box([-.42,1.13,0],[.8,.24,.64],rose,.05)
  for(let i=0;i<3;i++)g.box([-.27+.15*i,.86-.12*i,.3],[.35,.055,.05],navy)
}

function rink(g:Builder,n:number){
  const pool=g.group([1.13,0,-.25])
  pool.box([0,.16,0],[7.38,.32,5.1],navy,.14)
  pool.box([0,.34,0],[7.24,.12,4.98],ice,.06)
  pool.box([0,.43,0],[7.06,.1,4.8],'#8eddf6')
  hoop(pool.group([0,.49,0],[PI/2,0,0]),.78,.023,'#fff8e4')
  for(const x of [-1.84,1.84])pool.box([x,.49,0],[.056,.018,4.72],'#e96a97')
  for(let i=0;i<10;i++){
    pool.box([-3.15+.7*i,.72,-2.36],[.66,.47,.12],lamp(n,i+1,lights[i%4]))
    if(i===0||i===9)pool.cyl([-3.15+.7*i,1.67,-2.36],.067,.067,2.48,navy)
    pool.ball([-3.15+.7*i,2+.044*(i-4.5)**2,-2.36],[.12,.12,.12],lights[i%4],6)
    if(i)pool.beam([-3.85+.7*i,2+.044*(i-5.5)**2,-2.36],[-3.15+.7*i,2+.044*(i-4.5)**2,-2.36],.023,wood)
  }
  const shop=g.group([-3.27,0,-1.27])
  shop.box([0,1.01,0],[2.43,2.02,2.24],'#db4b65',.12)
  shop.box([0,2.06,0],[2.74,.25,2.56],snow,.12)
  shop.box([0,1.28,1.13],[2.09,1,.08],ink)
  for(const d of [-1,1]){
    shop.box([d*.49,1.28,1.18],[.88,.75,.05],lamp(n,d<0?1:7,sun))
    shop.box([d*.49,.79,1.28],[1,.1,.4],wood)
  }
  skate(shop.group([0,2.28,0],[0,-.25,0],1.28))
  for(let j=0;j<3;j++){
    const shelf=g.group([-4.39+j*.96,0,1.4])
    shelf.box([0,.21,0],[.87,.42,.7],navy,.07)
    if(n>=j*2)skate(shelf.group([0,.48,0],[0,-.22,0],.47))
  }
}

function skaters(g:Builder,n:number,t:number){
  for(let i=0;i<1+Number(n>=3)+Number(n>=8);i++){
    const a=t*.66+2.1*i
    const p=g.group([1.13+2.65*cos(a),.49,-.25+1.6*sin(a)],[0,Math.atan2(-2.65*sin(a),1.6*cos(a)),0])
    const kick=sin(a*8)
    for(const d of [-1,1]){
      const z=kick*d*.13
      p.box([.095*d,.047,z],[.12,.075,.29],snow)
      p.beam([.095*d,.08,z],[.075*d,.3,0],.063,navy,4)
      p.beam([.12*d,.52,0],[.35*d,.47,-z],.052,lights[i],4)
    }
    p.cyl([0,.405,0],.184,.149,.29,lights[i],7)
    p.ball([0,.706,.04],[.176,.18,.18],'#ffc39a',6)
    p.cyl([0,.83,.04],.208,.12,.15,lights[i],7)
    p.ball([0,.94,.04],[.076,.076,.076],milk,5)
    p.box([0,.6,-.19],[.11,.072,.46],'#fc476b')
  }
}

function tiles(g:Builder,n:number,picture?:string){
  const wall=g.group([0,1.85,-1.54],[-.25,0,0])
  wall.box([0,0,0],[6.46,3.54,.46],navy,.2)
  wall.box([0,0,.24],[6.13,3.22,.09],ink)
  for(let i=0;i<12;i++){
    const x=(i%4-1.5)*1.48,y=(1-Math.floor(i/4))*1.02
    const cross=[1,4,5,6,9].includes(i)
    const color=picture?(picture[i]==='1'?sun:'#254389'):n===10?(cross?sun:'#254389'):i<=n?lights[(i+2)%4]:'#38638d'
    wall.box([x,y,.33],[1.33,.89,.16],color,.077)
    wall.box([x-.38,y+.29,.42],[.38,.034,.02],snow)
  }
  for(const d of [-1,1]){
    const pod=g.group([4.04*d,0,-1.1])
    pod.box([0,1.25,0],[1.13,2.5,1.1],ink,.14)
    for(const y of [.64,1.85]){
      const speaker=pod.group([0,y,.56],[PI/2,0,0])
      speaker.cyl([0,0,0],.47,.42,.15,navy)
      speaker.cyl([0,.09,0],.32,.19,.09,d<0?rose:mint)
    }
  }
  g.box([0,.155,.74],[6,.31,2.54],navy,.13)
  for(let i=0;i<12;i++){
    g.box([(i%4-1.5)*1.4,.336,.05+Math.floor(i/4)*.69],[1.33,.065,.63],lamp(n,i-1,lights[i%4]))
  }
}

function fish(g:Builder,color:string,scale=1){
  const body=g.group([0,0,0],undefined,scale)
  body.ball([0,0,0],[.55,.29,.22],color,7)
  body.cyl([0,0,0],.135,.135,.58,snow,6)
  body.tri([-.39,0,0],[-.84,-.25,0],[-.84,.29,0],color)
  for(const d of [-1,1]){
    body.ball([.31,.064,.163*d],[.064,.064,.05],ink,5)
    body.tri([-.08,0,.18*d],[.12,0,.18*d],[-.2,-.18,.39*d],snow)
  }
}

function aquarium(g:Builder,n:number){
  g.box([0,.24,-.25],[9.36,.48,4.9],navy,.18)
  g.box([0,.5,-.25],[9,.11,4.58],sea)
  g.box([0,1.79,-2.54],[9.2,3.05,.31],'#214a80',.13)
  for(let i=0;i<12;i++){
    const x=-4.05+.736*i
    g.box([x,.74,-2.32],[.56,.52,.16],lamp(n,i<2?0:i-1,ice))
    g.box([x,.27,2.21],[.49,.18,.08],lamp(n,i<2?0:i-1,mint))
  }
  for(const d of [-1,1]){
    g.box([d*4.44,1.9,-2.2],[.4,3.26,.68],mint,.13)
    for(let i=0;i<4;i++){
      const x=d*(3.46+.33*sin(i*2)),z=-1.52+i*.94
      g.ball([x,.67,z],[.63,.37,.45],'#6775ac',6)
      const coral=g.group([x,.8,z],undefined,.55+.19*i)
      for(let j=-1;j<2;j++){
        coral.beam([0,0,0],[j*.38,.59,0],.088,i%2?rose:'#ee6949')
        coral.cyl([j*.38,.76,0],.09,.065,.38,i%2?rose:'#ee6949',6)
        coral.ball([j*.38,.95,0],[.087,.097,.087],sun,5)
      }
    }
  }
  g.box([0,3.19,-2.28],[8.49,.09,.19],ice)
  fish(g.group([0,2.12,-2.12]),sun,1.55)
  for(const s of [-1,1])hoop(g.group([s*2.39,1.91,-2.18]),.69,.06,ice,12)
}

function school(g:Builder,n:number,t:number){
  for(let i=0;i<2+Math.floor(n/5);i++){
    const a=t*.7+PI*i/2
    fish(g.group([2.35*sin(a),1.55+.28*cos(a*3)+.19*i,.23+1.11*cos(a)],[.05,a,.08*sin(a*3)]),lights[(i+1)%4],.76+.08*i)
  }
  for(let i=0;i<8;i++){
    const y=(t*.66+.7*i)%2.5
    g.ball([(i%2?3:-3)+.15*sin(3*y+i),.86+y,-.8+.28*(i%4)],[.06,.08,.06],ice,5)
  }
}

function bike(g:Builder,color:string){
  for(const x of [-.47,.47]){
    const tyre=g.group([x,.335,0])
    hoop(tyre,.302,.038,ink,11)
    tyre.beam([0,0,-.07],[0,0,.07],.065,snow)
    for(let i=0;i<3;i++){
      const a=i*PI/3
      tyre.beam([-.284*cos(a),-.284*sin(a),0],[.284*cos(a),.284*sin(a),0],.011,ice,4)
    }
  }
  g.beam([-.47,.335,0],[0,.32,0],.044,color)
  g.beam([-.47,.335,0],[-.1,.71,0],.044,color)
  g.beam([0,.32,0],[-.15,.85,0],.044,color)
  g.beam([-.1,.71,0],[.32,.75,0],.044,color)
  g.beam([0,.32,0],[.32,.75,0],.044,color)
  g.beam([.47,.335,0],[.262,.977,0],.042,snow)
  g.box([.262,.977,0],[.056,.056,.55],ink)
  g.box([-.15,.86,0],[.31,.089,.2],ink)
}

function dock(g:Builder,n:number){
  const sign=g.group([-2.58,0,-1.53])
  sign.box([0,1.55,0],[3.77,3.1,.52],'#159987',.19)
  sign.box([0,1.72,.22],[3.44,2.43,.2],mint,.092)
  bike(sign.group([0,.74,.43],undefined,1.97),'#d33468')
  g.box([1.91,2.6,-1.28],[5.29,.21,2.49],'#159c86',.1)
  g.box([1.91,2.49,-.05],[5.22,.092,.1],mint)
  for(const x of [-.45,4.15])g.box([x,1.28,-2.18],[.16,2.56,.17],navy)
  for(let i=0;i<3;i++){
    const x=.25+1.55*i
    bike(g.group([x,.02,-.94],[0,-.89,0]),lights[i])
    g.box([x-.43,.39,-1.25],[.24,.75,.26],navy)
    g.box([x-.43,.82,-1.25],[.29,.11,.34],lamp(n,1+i*3,mint))
  }
  g.box([0,.028,1.34],[9.74,.056,1.63],'#11797f')
  for(let i=0;i<10;i++)g.box([-4.33+.96*i,.061,1.89],[.49,.018,.07],lamp(n,i+1,sun))
}

function boat(g:Builder,color:string){
  g.box([0,.16,0],[1.68,.34,.63],color,.135)
  g.box([0,.36,0],[1.27,.1,.61],snow)
  g.cyl([0,1.05,0],.04,.03,1.62,wood,5)
  g.tri([-.037,.5,0],[-.037,1.74,0],[-.73,.5,0],milk)
  g.tri([.04,.5,0],[.73,.5,0],[.04,1.49,0],color)
  g.tri([0,1.76,0],[0,1.98,0],[-.45,1.87,0],rose)
}

function port(g:Builder,n:number){
  const tower=g.group([-2.4,0,-.52])
  tower.cyl([0,.15,0],1.81,1.69,.3,navy,14)
  for(let i=0;i<5;i++){
    tower.cyl([0,.532+i*.464,0],1.08-.11*i,.97-.11*i,.464,i%2?'#ee5350':snow,12)
    tower.box([0,.51+i*.464,1.05-.11*i],[.19,.28,.13],lamp(n,1+i*2,sun))
  }
  tower.cyl([0,2.72,0],.92,.94,.25,navy,12)
  tower.cyl([0,3.148,0],.55,.55,.63,milk,12)
  tower.cyl([0,3.675,0],.79,.084,.45,'#ff6150',12)
  for(let i=0;i<8;i++)tower.cyl([.57*sin(i*PI/4),3.12,.57*cos(i*PI/4)],.043,.043,.66,navy,5)
  for(const x of [.84,3.45]){
    g.cyl([x,.32,-1.37],1.18,1.18,.64,wood,12)
    g.cyl([x,.66,-1.37],1.12,1.09,.08,ice,12)
  }
  boat(g.group([.84,.71,-1.37],[0,.35,0]),'#ef5a39')
  const phones=g.group([3.45,1.52,-1.37])
  hoop(phones,.77,.14,navy)
  phones.box([0,-.52,0],[1.22,.84,.49],wood)
  for(const d of [-1,1])phones.box([d*.77,-.17,0],[.38,.8,.67],rose,.18)
  g.box([2.07,.2,1.14],[5.16,.4,1.44],navy,.14)
}

function race(g:Builder,n:number){
  g.box([0,.13,.08],[9.69,.26,4.35],navy,.13)
  g.box([0,.29,.08],[9.46,.096,4.21],sea)
  for(let i=0;i<19;i++)for(const z of [-.61,.78,2.09]){
    g.ball([(i-9)*.49,.34,z],[.086,.096,.086],i%2?milk:rose,5)
  }
  for(const d of [-1,1]){
    g.box([d*4.29,1.72,-2.36],[.21,3.44,.21],snow)
    g.box([d*4.29,3.47,-2.36],[.23,.14,.23],rose)
  }
  g.box([0,1.88,-2.47],[8.65,2.42,.43],navy,.17)
  for(let i=0;i<10;i++){
    const h=.38+.21*((i*3)%7)
    g.box([-3.64+.81*i,.97+h/2,-2.2],[.54,h,.15],lamp(n,i+1,h>1.3?rose:mint),.07)
  }
  for(const x of [-4.16,4.16])for(let i=0;i<10;i++)
    g.box([x,.348,-1.73+.374*i],[.24,.015,.37],i%2?snow:ink)
}

function garden(g:Builder,n:number){
  for(const x of [-4.5,-1.5,1.5,4.5]){
    for(const s of [-1,1]){
      g.beam([x,0,-.27+2.3*s],[x,2.14,-.27+2.3*s],.065,snow)
      g.beam([x,2.14,-.27+2.3*s],[x,3.34,-.27],.058,mint)
    }
  }
  g.beam([-4.59,3.34,-.27],[4.59,3.34,-.27],.08,snow)
  for(let j=0;j<2;j++){
    const z=-1.42+2.3*j
    g.beam([-4.5,2.73,z],[4.5,2.73,z],.05,navy)
    g.box([0,.39,z],[8.43,.78,1.68],wood,.12)
    g.box([0,.8,z],[8.19,.12,1.48],'#613746')
    for(let i=0;i<5;i++){
      const x=-3.27+i*1.63
      g.cyl([x,2.68,z],.092,.056,.129,ice,6)
      const plant=g.group([x,.85,z],undefined,.7+.13*((i+j)%3))
      plant.cyl([0,.51,0],.061,.042,1.04,'#38d371',6)
      for(const d of [-1,1]){
        plant.group([d*.29,.49,0],[0,0,d*.63]).ball([0,0,0],[.39,.14,.21],'#52e78e',6)
      }
      if(n>=i+1+j*5||i===2){
        for(let k=0;k<6;k++){
          const a=k*PI/3
          plant.ball([.27*sin(a),1.04,.27*cos(a)],[.2,.15,.2],j?rose:'#9b83ff',6)
        }
        plant.ball([0,1.2,0],[.22,.22,.22],sun,6)
      }else plant.cyl([0,1,0],.21,.04,.39,'#97e84d')
      g.box([x,.43,z+.85],[.84,.17,.08],lamp(n,i+1+j*5,ice))
    }
  }
}

function bay(g:Builder,n:number){
  g.box([0,.11,-.26],[9.56,.22,4.96],sea,.1)
  for(let i=0;i<21;i++)g.box([2.87*sin(i*1.26),.226,-2.23+(i%6)*.79],[.43,.011,.04],ice)
  for(let i=0;i<7;i++){
    const h=.49+.47*(i%3)
    const p=g.group([-3.8+.54*i,0,-1.45+.56*sin(i*2)])
    p.cyl([0,h/2,0],.77,.5,h,'#66749e',6)
    p.cyl([0,h,0],.5,.49,.1,'#58d8a1',6)
  }
  const lens=g.group([3.24,.24,.21])
  lens.cyl([0,.12,0],1.28,1.23,.24,navy,12)
  for(let i=0;i<3;i++)lens.beam([sin(i*2.094),.22,cos(i*2.094)],[0,1.57,0],.101,snow)
  const camera=lens.group([0,1.91,0],[-.28,-.85,0])
  camera.box([0,0,0],[1.2,1,1.16],sun,.14)
  const glass=camera.group([0,0,.81],[PI/2,0,0])
  glass.cyl([0,0,0],.37,.48,.68,ink)
  glass.cyl([0,.366,0],.35,.35,.069,ice)
  for(let i=0;i<10;i++)g.box([-3.86+i*.84,.27,2.11],[.62,.08,.092],lamp(n,i+1,mint))
}

function library(g:Builder,n:number){
  for(let i=0;i<3;i++){
    const s=g.group([(i-1)*3.02,0,-1.49])
    s.box([0,1.47,0],[2.97,2.94,1.65],wood,.12)
    for(let j=0;j<3;j++){
      const y=.21+j*.91
      s.box([0,y+.38,.82],[2.68,.79,.06],ink)
      for(let k=0;k<9;k++){
        const h=.42+.101*((k+j+i*2)%4)
        s.box([-1.16+k*.29,y+h/2,.99],[.245,h,.47],['#ff7564','#7b8dff','#ffe061','#52e8cb'][(k+j+i)%4])
        s.box([-1.16+k*.29,y+.15,1.24],[.201,.051,.02],snow)
      }
    }
    s.box([0,2.99,0],[2.98,.125,1.69],lamp(n,1+4*i,i===0?rose:mint))
  }
  for(let i=0;i<10;i++)g.box([-4+.88*i,.01,1.16],[.58,.018,.11],lamp(n,i+1,sun))
}

function suitcase(g:Builder,c:string){
  g.box([0,.39,0],[.78,.78,.42],c,.108)
  g.box([0,.272,.218],[.55,.3,.089],navy,.03)
  g.box([0,.34,.27],[.45,.039,.023],sun)
  g.box([0,.795,0],[.34,.126,.136],ink)
}

function lost(g:Builder,n:number){
  g.box([0,.34,1.21],[9.38,.68,1.57],navy,.15)
  for(let i=0;i<18;i++)g.box([-4.25+.5*i,.69,1.21],[.46,.057,1.37],i%2?'#476595':'#5579a0')
  for(let i=0;i<3;i++){
    const u=g.group([-3.07+3.07*i,0,-1.39])
    u.cyl([0,1.34,0],.073,.063,2.68,wood)
    u.cyl([0,.17,0],.53,.39,.34,navy)
    for(let j=0;j<12;j++){
      const a=j*PI/6,b=a+PI/6,c=j%2?snow:['#338cff','#ff4469','#09c5ad'][i]
      u.tri([0,3.1,0],[1.39*cos(b),2.37,1.39*sin(b)],[1.39*cos(a),2.37,1.39*sin(a)],c)
      u.ball([1.37*cos(a),2.35,1.37*sin(a)],[.081,.11,.081],lamp(n,j-1,sun),5)
    }
    u.ball([0,3.1,0],[.14,.15,.14],sun,6)
    for(const d of [-1,1])suitcase(u.group([d*.68,.02,.44]),d>0?'#ffa431':'#ed3c66')
  }
}

export function techScene(g:Builder,id:number,n:number,sketch?:string){
  switch(id){
    case 9:return rink(g,n)
    case 10:return tiles(g,n,sketch?.replaceAll('/',''))
    case 15:return aquarium(g,n)
    case 27:return dock(g,n)
    case 28:return port(g,n)
    case 29:return race(g,n)
    case 31:return garden(g,n)
    case 32:return bay(g,n)
    case 33:return library(g,n)
    case 34:return lost(g,n)
  }
}

export function techMotion(g:Builder,id:number,n:number,t:number){
  switch(id){
    case 9:return skaters(g,n,t)
    case 10:
      for(let i=0;i<8;i++){
        const h=.14+(.43+n*.096)*(1+sin(t*3+i*1.22))*.5
        g.cyl([(i-3.5)*.8,.31+h/2,1.8],.07,.043,h,lights[i%4],5)
      }
      break
    case 15:return school(g,n,t)
    case 27:{
      const a=t*(.48+.018*n)
      const b=g.group([3.94*sin(a),.067,1.32-.33*cos(a)],[0,-Math.atan2(.33*sin(a),3.94*cos(a)),0],.78)
      bike(b,sun)
      b.box([-.106,1.068,0],[.31,.45,.37],'#58dfb5')
      b.ball([-.032,1.46,0],[.198,.214,.2],'#ffbb90',6)
      b.cyl([-.032,1.589,0],.248,.169,.175,rose,7)
      for(const d of [-1,1]){
        b.beam([-.12,1.2,d*.16],[.27,.987,d*.205],.075,navy,4)
        const leg=b.group([.139,.62+d*.078*sin(7*a),.16*d])
        leg.beam([-.28,.26,0],[.039,0,0],.082,navy,4)
        leg.beam([.039,0,0],[-.103,-.24,0],.067,navy,4)
      }
      break
    }
    case 28:{
      g.group([-2.4,3.15,-.52],[0,t,0]).box([0,0,.98],[.136,.14,.95],sun)
      for(let i=0;i<14;i++){
        const h=.11+(.61+n*.026)*(.5+.5*sin(t*4+i*1.82))
        g.box([-.16+i*.342,.41+h/2,1.14],[.18,h,.18],i%2?mint:ice)
      }
      break
    }
    case 29:
      for(let i=0;i<3;i++){
        const a=t*(.45+.045*i+.012*n)+i*2.08
        boat(g.group([3.84*sin(a),.35,-1.23+i*1.36+.19*cos(a)],[0,Math.atan2(.19*sin(a),3.84*cos(a)),.04*sin(t*3+i)],.83),lights[i+1])
      }
      break
    case 31:
      for(let i=0;i<10;i++){
        const y=2.59-((t*1.4+.41*i)%1.72)
        g.ball([-3.27+i%5*1.63,y,i>=5?.88:-1.42],[.052,.124,.052],ice,5)
      }
      break
    case 32:
      for(let i=0;i<3;i++){
        const a=.56*t+2.094*i
        const bird=g.group([-1.08+2.57*sin(a),2.65+.27*sin(a*4),-.49+1.54*cos(a)],[0,a,0])
        bird.ball([0,0,0],[.33,.16,.15],milk,6)
        bird.ball([.27,.09,0],[.149,.141,.15],milk,6)
        bird.box([.449,.061,0],[.22,.067,.11],sun)
        for(const s of [-1,1]){
          const wing=bird.group([0,0,s*.08],[s*(.22+.48*sin(t*4+i)),0,0])
          wing.tri([-.19,0,0],[.18,0,0],[-.24,0,.79*s],snow)
          wing.tri([-.24,0,.79*s],[.18,0,0],[-.19,0,0],snow)
          wing.box([.311,.121,.046*s],[.041,.051,.041],ink)
        }
      }
      g.box([4.3*sin(t*.71),.243,1.03],[.059,.028,1.93],mint)
      break
    case 33:{
      const x=3.22*sin(t*(.51+.009*n))
      const bot=g.group([x,0,1.11])
      for(const d of [-1,1])bot.group([d*.49,.214,0],[PI/2,0,0]).cyl([0,0,0],.204,.204,.96,ink,8)
      bot.box([0,.654,0],[1.5,.87,1.1],'#ffab31',.124)
      bot.box([0,.694,.55],[1.12,.51,.09],ink,.032)
      for(const d of [-1,1])bot.box([.29*d,.69,.616],[.106,.198,.04],ice)
      bot.box([0,1.112,0],[1.69,.13,1.16],snow)
      for(let i=0;i<1+Math.floor(n/3);i++)bot.box([.13*sin(i*3),1.27+.18*i,0],[.99,.16,.78],lights[i])
      break
    }
    case 34:
      for(let i=0;i<4;i++){
        const a=t*.59+i*PI/2
        suitcase(g.group([4.09*sin(a),.73,1.21-.35*cos(a)],[0,.18*sin(a),0],.92),['#ff375e','#42bbeb','#fdc251','#9e77fb'][i])
      }
      break
  }
}
