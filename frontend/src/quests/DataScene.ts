import {Builder,type Vec} from '../CityMesh'

const {PI,sin,cos,min,max}=Math
const ink='#1c2a52',stone='#5170a1',milk='#ffedb9',wood='#c8783e',crimson='#ec4753',jade='#13ccb2'
const cyan='!#63ffeb',amber='!#ffcf58',pink='!#ff6795',blue='!#82bcff',ivory='!#fff0c1'
const paint=[crimson,'#ffb733',jade,'#8e66dc','#4aa0ff']
const lights=[pink,amber,cyan,blue,ivory]
const both=[-1,1]
const dot=(g:Builder,p:Vec,r:number,c:string)=>g.ball(p,[r,r,r],c,5)
function rim(g:Builder,x:number,y:number,z:number,r:number,c:string,k=12){
  for(let i=0;i<k;i++){
    const a=2*PI*i/k,b=2*PI*(i+1)/k
    g.beam([x+r*cos(a),y+r*sin(a),z],[x+r*cos(b),y+r*sin(b),z],.028,c,3)
  }
}
function counter(g:Builder,w:number,c:string,lit:string){
  g.box([0,.37,0],[w,.74,.96],c,.06)
  g.box([0,.76,0],[w+.08,.09,1.04],milk)
  g.box([0,.56,.487],[w-.15,.05,.024],lit)
}
function awning(g:Builder,w:number,c:string){
  for(const s of both)g.box([s*(w*.5-.19),1.1,-.38],[.09,2.2,.09],milk)
  const roof=g.group([0,2.03,-.08],[.26,0,0])
  for(let i=0;i<9;i++){
    const x=(i-4)*w/9,f=i%2?milk:c
    roof.box([x,0,0],[w/9,.11,1.46],f)
    roof.box([x,-.11,.703],[w/9,.22,.07],f)
  }
}
function festoon(g:Builder,w:number,y:number,z:number,n:number){
  const at=(i:number):Vec=>[w*(i/12-.5),y-.53*sin(i*PI/12),z]
  for(const s of both)g.cyl([s*w/2,y/2+.04,z],.05,.046,y+.08,stone,6)
  for(let i=1;i<=12;i++){
    g.beam(at(i-1),at(i),.021,ink,3)
    const [x,h]=at(i)
    dot(g,[x,h-.076,z],.086,i<=n+2?lights[i%5]:stone)
  }
}
function stools(g:Builder,columns:number,rows:number,gap:number,n:number){
  for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
    const x=(i-(columns-1)/2)*gap+(i<columns/2?-.23:.23),z=j*.65
    g.box([x,.17,z],[.47,.34,.45],ink)
    g.box([x,.38,z+.185],[.48,.5,.13],crimson,.045)
    g.box([x,.353,z-.065],[.46,.08,.39],crimson)
    const k=j*columns+i
    if(k<Math.floor(n*rows*columns/10)){
      g.box([x,.56,z-.035],[.325,.31,.267],paint[k%5],.04)
      dot(g,[x,.802,z-.04],.188,k%2?'#773e38':'#ffb976')
    }
  }
}

function concert(g:Builder,n:number){
  g.box([0,.22,-1.23],[7.9,.44,3.38],wood,.075)
  g.box([0,1.72,-2.81],[7.66,3.38,.14],ink)
  for(const s of both){
    for(let i=0;i<5;i++){
      const gap=(n>=4?.25:.41)*i
      g.cyl([s*(3.52-gap),1.91,-2.45],.29,.29,2.99,i%2?crimson:'#b72b5c',8)
    }
    const speaker=g.group([s*3.35,.44,-.07],[0,-s*.3,0])
    speaker.box([0,.67,0],[.82,1.34,.59],ink,.049)
    for(const y of [.36,.96]){
      const cone=speaker.group([0,y,.31],[PI/2,0,0])
      cone.cyl([0,0,0],.254,.26,.04,stone,10)
      cone.cyl([0,.044,0],.139,.189,.061,n>=5?amber:ink,9)
    }
  }
  g.box([0,3.36,-2.47],[7.79,.48,.7],crimson,.078)
  g.box([0,3.143,-2.102],[7.55,.061,.05],amber)
  for(let i=0;i<10;i++)dot(g,[(i-4.5)*.694,3.386,-2.094],.113,i<n?ivory:wood)
  const piano=g.group([-.62,.44,-1.31],[0,.12,0])
  piano.box([0,.65,0],[2.5,1.3,.77],ink,.075)
  piano.box([0,1.31,0],[2.58,.1,.86],wood,.031)
  piano.box([0,.675,.53],[2.41,.2,.44],ink)
  for(let i=0;i<21;i++){
    piano.box([(i-10)*.11,.803,.54],[.103,.058,.401],milk)
    if(i%7!==2&&i%7!==6)piano.box([(i-9.5)*.11,.852,.47],[.071,.066,.247],ink)
  }
  for(const x of [1.31,2.2]){
    g.cyl([x,.92,-1.34],.05,.04,.96,stone,6)
    g.group([x,1.45,-1.34],[-.65,0,0]).box([0,0,0],[.63,.405,.07],n>=3?milk:wood)
  }
  stools(g.group([0,0,.98]),8,2,.77,max(0,2*n-10))
}
function melody(g:Builder,n:number,t:number){
  for(let i=0;i<2+Math.floor(n*.6);i++){
    const u=(t*.35+i*.357)%1,x=-1.85+i*.52+.13*sin(t*2+i)
    const m=g.group([x,1.69+u*1.72,-1.06],[0,0,.15*sin(t+i)],.18+.86*sin(PI*u))
    const c=lights[i%5]
    m.ball([0,0,0],[.144,.101,.079],c,5)
    m.box([.102,.184,0],[.052,.39,.053],c)
    m.box([.194,.36,0],[.22,.068,.071],c)
  }
}

function bakery(g:Builder,n:number){
  const oven=g.group([-2.77,0,-1.25])
  oven.box([0,1.15,0],[3.26,2.3,2.55],crimson,.17)
  oven.box([0,2.3,0],[3.36,.16,2.64],milk,.07)
  oven.cyl([-.94,2.86,-.56],.46,.36,1.14,wood,8)
  oven.cyl([-.94,3.43,-.56],.487,.487,.23,milk,8)
  oven.box([0,1.31,1.29],[2.67,1.62,.16],ink,.064)
  oven.box([0,1.23,1.389],[2.38,.978,.081],n>=2?'!#ff8b38':'#b0492f')
  for(let i=0;i<3;i++)oven.ball([.69*(i-1),.967,1.49],[.325,.199,.354],milk,7)
  const shop=g.group([2.19,0,-1.46])
  counter(shop,3.66,jade,cyan)
  awning(shop,4,crimson)
  for(let i=0;i<10;i++){
    const x=(i-4.5)*.314,h=.23+i%4*.126
    shop.box([x,.806+h/2,.014],[.247,h,.41],i<n?lights[i%3]:stone)
  }
  g.box([0,.33,1.39],[8.65,.66,1.04],ink,.054)
  for(let i=0;i<31;i++)g.box([(i-15)*.273,.683,1.39],[.226,.07,1],stone)
  for(const s of both)g.box([0,.723,1.39+s*.55],[8.62,.11,.08],amber)
}
function loaves(g:Builder,n:number,t:number){
  for(let i=0;i<2+Math.floor(n/3);i++){
    const x=(((t*.116+i/(2+Math.floor(n/3)))%1)-.5)*7.57
    g.box([x,.831,1.39],[.97,.227,.86],wood)
    g.ball([x,1.031,1.39],[.438,.23,.293],'#fcaf43',6)
    for(let j=-1;j<2;j++)g.group([x+j*.163,1.237-.017*j*j,1.39],[0,.47,0]).box([0,0,0],[.047,.034,.211],milk)
  }
}

function park(g:Builder,n:number,sketch?:string){
  const p=g.group([-1.89,0,-.8])
  for(const z of [-.47,.47])for(const s of both)p.beam([s*1.31,.115,z],[0,1.96,z],.115,milk,6)
  p.box([0,.131,0],[3.92,.262,1.43],stone,.071)
  const booth=g.group([2.53,0,-1.52])
  counter(booth,3.06,crimson,amber)
  awning(booth,3.38,'#9b69f2')
  for(const s of both){
    booth.box([s*.72,1.12,-.15],[.77,.57,.17],ink)
    booth.box([s*.72,1.13,-.05],[.638,.437,.05],s<0||n>=8?cyan:stone)
  }
  for(const x of [1.11,2.51,3.91]){
    g.beam([x,.61,-.77],[x,.61,1.96],.034,crimson,4)
    for(const z of [-.77,1.96])g.cyl([x,.31,z],.072,.053,.62,milk,6)
  }
  for(let i=0;i<6;i++){
    const x=i<3||n<8?1.81:3.21,z=-.39+(n<8?i:i%3)*.463
    g.box([x,.32,z],[.32,.587,.29],paint[i%5],.053)
    dot(g,[x,.712,z],.185,milk)
  }
  for(let i=0;i<3;i++){
    if(sketch){
      const rows=sketch.split('/')
      rows.forEach((row,j)=>g.box([-3+i*.72,.14+(rows.length-1-j)*.285,1.41],[.533,.23,.532],
        row[i]==='1'?(i===1?pink:cyan):ink))
      continue
    }
    const h=(i===1&&n>=9?7:[6,14,8][i])*.081
    g.box([-3+i*.72,h/2,1.41],[.533,h,.532],n>=5?(h>.81?pink:cyan):paint[i])
  }
}
function wheel(g:Builder,n:number,t:number){
  const p=g.group([-1.89,1.96,-.8]),a=t*(.19+n*.012)
  rim(p,0,0,0,1.482,blue,16)
  for(let i=0;i<8;i++){
    const angle=a+i*PI/4,x=1.48*cos(angle),y=1.48*sin(angle)
    p.beam([0,0,0],[x,y,0],.044,i<=n?amber:stone,4)
    p.box([x,y-.128,.011],[.46,.259,.529],paint[i%5])
    p.box([x,y+.084,.011],[.38,.189,.423],i<=n?lights[i%5]:milk)
    p.box([x,y+.199,.011],[.471,.071,.541],paint[i%5])
  }
  p.cyl([0,0,0],.214,.214,.305,amber,8)
}

function fountain(g:Builder,n:number){
  g.cyl([0,.211,-.296],2.619,2.619,.422,stone,28)
  g.cyl([0,.412,-.296],2.48,2.48,.122,'#229dd2',28)
  for(let i=0;i<24;i++){
    const a=i*PI/12
    dot(g,[2.54*cos(a),.451,-.296+2.54*sin(a)],.074,i<2*n+4?cyan:milk)
  }
  for(let i=-1;i<=1;i++){
    g.cyl([1.62*i,.53,-.57],.468,.389,.24,amber,12)
    g.cyl([1.62*i,.68,-.57],.287,.188,.281,ink,8)
  }
  for(const s of both){
    const p=g.group([s*3.96,0,-.14],[0,-s*.35,0])
    for(let j=-2;j<3;j++){
      const h=2.1-.58*Math.abs(j)
      p.cyl([0,h/2,j*.43],.2,.165,h,stone,7)
      p.cyl([0,h,j*.43],.2,.2,.094,n>j+2?blue:milk,7)
    }
  }
}
function jets(g:Builder,n:number,t:number){
  for(let i=0;i<3;i++){
    const h=[1.8,2,.9][i]*(.69+.26*sin(t*2+i*(n===10?.43:1.75)))*(n>=3?1:.64)
    const x=(i-1)*1.62
    g.cyl([x,.74+h/2,-.57],.144,.055,h,cyan,5)
    for(let j=0;j<4;j++){
      const u=(t*.94+j*.25+i*.12)%1,a=j*2.39+t*.51
      dot(g,[x+.71*u*cos(a),.74+h+.18*sin(u*PI)-u*u*(h+.19),-.57+.71*u*sin(a)],.065,ivory)
    }
    dot(g,[x,.74+h,-.57],.157,blue)
  }
}

function cycle(p:Builder,c:string){
  for(const z of [-.547,.547])rim(p,0,.321,z,.313,ink,8)
  const axle:Vec=[0,.314,0],seat:Vec=[0,.718,-.205],bars:Vec=[0,.78,.4]
  for(const [a,b] of [[axle,seat],[seat,bars],[bars,axle]] as const)p.beam(a,b,.042,c,4)
  for(const a of [axle,seat])p.beam(a,[0,.318,-.547],.033,c,4)
  p.beam([0,.31,.547],bars,.042,milk,4)
  p.box([0,.748,-.205],[.197,.084,.257],ink)
  p.box([0,.797,.4],[.435,.053,.058],ink)
  dot(p,[0,.735,.511],.053,amber)
}
function bikes(g:Builder,n:number){
  festoon(g,8.61,3.54,-2.46,n)
  g.box([0,.26,-1.782],[8.93,.516,1.435],ink,.077)
  for(let i=0;i<15;i++){
    const x=(i-7)*.529,h=.33+.24*(1+sin(i*1.52))
    g.box([x,.516+h/2,-1.5],[.4,h,.44],i<(n>=9?14:n>=5?10:6)?lights[i%4]:stone)
  }
  g.box([0,.086,.847],[9.516,.172,2.38],stone,.056)
  for(let i=0;i<10;i++){
    const x=(i-4.5)*.903
    g.box([x,.422,.003],[.177,.544,.267],ink)
    g.box([x,.674,.003],[.192,.048,.29],i<n?cyan:amber)
    if(i<4+Math.floor(.6*n))cycle(g.group([x,.175,.984],[0,.32,0]),paint[i%5])
  }
}
function concertBeats(g:Builder,n:number,t:number){
  for(let i=0;i<15;i++){
    const h=.172+(.48+.48*cos(t*3+i*1.23))*(n>=5?1.23:.68)
    g.box([(i-7)*.529,1.722+h*.5,-1.943],[.35,h,.107],lights[i%5])
  }
}

function exchange(g:Builder,n:number){
  const crane=g.group([-3.59,0,-.669])
  crane.box([0,.244,0],[1.55,.49,1.51],stone,.085)
  for(const s of both)crane.box([s*.31,1.87,0],[.14,3.41,.51],'#ffbc36')
  for(let i=0;i<5;i++)crane.beam([-.291,.504+i*.593,.224],[.296,1.07+i*.593,.224],.065,wood,4)
  crane.box([1.62,3.542,0],[5.277,.296,.57],'#ffc13a')
  crane.box([-.517,3.375,0],[.933,.614,.788],crimson)
  crane.box([.296,2.65,.352],[.851,.721,.8],ink,.044)
  crane.box([.344,2.687,.761],[.642,.421,.037],blue)
  crane.box([1.77,3.54,.293],[3.772,.05,.024],amber)
  const board=g.group([2.586,0,-2.31],[-.16,0,0])
  board.box([0,1.557,0],[3.891,2.963,.334],ink,.08)
  for(let i=0;i<10;i++)board.box([(i-4.5)*.343,.362,.184],[.253,.083,.051],i<n?cyan:stone)
  const points:Vec[]=[10,12,9,11].map((p,i)=>[(i-1.5)*.903,.889+(p-9)*.499,.23])
  points.forEach((v,i)=>{
    dot(board,v,.114,n>=8?amber:stone)
    if(i)board.beam(points[i-1],v,.056,n>=8?(i===2?pink:cyan):stone,5)
  })
  for(let i=0;i<5;i++){
    const x=(i-2)*1.642
    g.box([x,.145,1.3],[1.522,.29,1.411],wood,.049)
    g.box([x,.32,1.3],[1.448,.118,1.331],i<min(5,max(0,n-1))?lights[i]:stone,.048)
  }
  for(let j=0;j<4;j++)g.box([2.667,.105+.216*j,-.54],[2.013,.191,1.103],paint[j],.047)
}
function hoist(g:Builder,n:number,t:number){
  const x=-1.145+1.092*sin(.72*t),y=1.289+.68*cos(1.44*t)
  for(const s of both)g.beam([x+s*.43,y,-.669],[x+s*.12,3.48,-.669],.019,ink,4)
  g.box([x,3.331,-.669],[.589,.249,.776],stone)
  g.box([x,y,-.669],[1.224,.359,1.068],n>=4?jade:crimson,.068)
  for(const s of both)g.box([x+s*.421,y,-.669],[.066,.379,1.083],amber)
}

function workshop(g:Builder,n:number){
  const stall=g.group([-2.726,0,-1.33])
  counter(stall,3.2,'#9b69f2',pink)
  awning(stall,3.65,'#fe6c41')
  for(let i=0;i<6;i++)stall.cyl([.403*(i-2.5),1.045,0],.172,.163,.479,paint[i%5],7)
  const bench=g.group([1.012,0,.734])
  bench.box([0,.367,0],[3.647,.731,1.546],wood,.062)
  bench.box([0,.749,0],[3.789,.124,1.679],milk,.039)
  for(let i=0;i<10;i++){
    const x=(i-4.5)*.325
    bench.cyl([x,.836,0],.141,.134,.07,i<n?amber:stone,5)
  }
  for(let j=0;j<4;j++)g.box([-3.248,.074+j*.147,1.108],[1.977,.132,.934],paint[j],.023)
}
function kites(g:Builder,n:number,t:number){
  const k=n===10?4:n>=5?3:2
  for(let i=0;i<k;i++){
    const x=.034+1.22*i+.18*sin(t+i),y=2.118+.327*(i%2)+.235*sin(1.846*t+i*2)+n*.038
    const z=-1.689+.389*sin(.84*t+i*4)
    const p=g.group([x,y,z],[-.42,.15*cos(i+t),.23*sin(t+i)])
    const v:Vec[]=[[0,.591,0],[.56,0,0],[0,-.809,0],[-.56,0,0]]
    for(let j=0;j<4;j++)p.tri(v[j],v[(j+1)%4],[0,0,.133],j%2?paint[i]:lights[i])
    p.beam(v[0],v[2],.018,milk,3)
    p.beam(v[1],v[3],.018,milk,3)
    g.beam([.139+i*.59,.829,.304],[x,y,z],.011,milk,3)
    for(let j=0;j<3;j++){
      const u=.12*sin(3*t+i-j),w=-.835-j*.206
      p.tri([u-.085,w,0],[u+.085,w,0],[u,w-.192,0],lights[i])
    }
  }
}

function lockers(g:Builder,n:number){
  for(const s of both){
    const wall=g.group([s*2.841,0,-1.734],[0,-s*.145,0])
    wall.box([0,1.508,0],[3.79,3.016,1.1],ink,.076)
    wall.box([0,3.012,0],[3.89,.144,1.188],s<0?jade:'#fb9346',.062)
    for(let j=0;j<3;j++)for(let i=0;i<4;i++){
      const x=(i-1.5)*.911,y=.53+j*.96
      const d=wall.group([x-.423,y,.568],[0,(s<0&&j===1&&i===2&&n>=2&&n<8)?-1.14:0,0])
      d.box([.42,0,0],[.838,.897,.083],s<0?'#62c6ca':'#d88365',.036)
      d.box([.644,.101,.056],[.24,.139,.034],ink)
      d.box([.644,.101,.081],[.151,.053,.022],i+j*4<n+2?cyan:amber)
    }
  }
  g.box([0,.766,-1.387],[1.311,1.532,1.054],stone,.074)
  g.box([0,1.097,-.839],[1.078,.675,.087],n>=4?cyan:ink,.04)
  g.box([0,.529,-.807],[.714,.123,.097],ink)
  g.cyl([0,2.119,-1.623],.078,.074,1.186,ink,7)
  const clock=g.group([0,2.813,-1.625],[PI/2-.229,0,0])
  clock.cyl([0,0,0],.747,.747,.185,ink,16)
  clock.cyl([0,.102,0],.637,.637,.04,ivory,16)
  g.box([0,.271,1.268],[8.974,.542,1.34],stone,.061)
  for(let i=-13;i<=13;i++)g.box([i*.318,.559,1.268],[.279,.049,1.26],ink)
}
function bags(g:Builder,n:number,t:number){
  const count=2+Math.floor(n/3)
  for(let i=0;i<count;i++){
    const x=(((t*.153+i/count)%1)-.5)*7.785
    g.box([x,.84,1.268],[.873,.527,.677],paint[i],.065)
    g.box([x,1.119,1.268],[.391,.116,.107],ink)
    for(const s of both)g.box([x+s*.267,.841,1.268],[.053,.541,.689],milk)
  }
  const clock=g.group([0,2.813,-1.625],[-.229,0,0])
  for(const f of [.33,1])clock.beam([0,0,.141],[.521*f*sin(t*f),.521*f*cos(t*f),.141],.042,ink,5)
}

function screening(g:Builder,n:number){
  const screen=g.group([0,.329,-2.051],[-.176,0,0])
  screen.box([0,1.624,0],[7.24,3.267,.246],milk,.07)
  screen.box([0,1.627,.131],[6.909,3.012,.059],'#42388d')
  for(let i=0;i<22;i++)dot(screen,[-3.14+(i*1.663)%6.32,1.63+(i*.713)%1.3,.178],.039,i<n*2?ivory:blue)
  const moon=screen.group([-2.016,2.33,.183],[PI/2,0,0])
  moon.cyl([0,0,0],.48,.48,.056,amber,16)
  for(let i=-8;i<=8;i++){
    const h=.476+.876*(.5+.5*sin(i*7.89))
    screen.box([i*.398,.149+h*.5,.204],[.383,h,.046],ink)
    for(let j=0;j<h-.283;j+=.265)screen.box([i*.398,.313+j,.241],[.195,.078,.028],(i+8)%5<=n?amber:stone)
  }
  for(const s of both){
    g.box([s*2.717,.172,-2.043],[.287,.344,.271],ink)
    g.box([s*4.095,.69,-1.728],[.849,1.378,.769],ink,.065)
    for(const h of [.391,.972])g.group([s*4.095,h,-1.321],[PI/2,0,0]).cyl([0,0,0],.223,.248,.082,blue,10)
  }
  stools(g.group([0,0,.147]),10,3,.714,n)
  g.box([0,.783,1.837],[.552,1.566,.581],stone)
  g.box([0,1.608,1.837],[.839,.416,.805],ink,.045)
  g.box([0,1.622,1.402],[.223,.185,.146],ivory)
}
function stars(g:Builder,n:number,t:number){
  const screen=g.group([0,.329,-2.051],[-.176,0,0])
  for(let i=0;i<1+Math.floor(n/4);i++){
    const u=(t*.206+i*.34)%1
    for(let j=0;j<6;j++){
      const x=-3.172+6.164*u-j*.129
      if(x< -3.252)continue
      dot(screen,[x,2.689-.976*u+.029*j+.097*i,.286],.094-j*.013,j===0?ivory:cyan)
    }
  }
}

const plays:Record<number,[(g:Builder,n:number)=>void,(g:Builder,n:number,t:number)=>void]>={
  1:[concert,melody],2:[bakery,loaves],3:[park,wheel],4:[fountain,jets],5:[bikes,concertBeats],
  11:[exchange,hoist],25:[workshop,kites],35:[lockers,bags],36:[screening,stars]
}
export function dataScene(g:Builder,id:number,n:number,sketch?:string){
  if(id===3&&sketch)return park(g,n,sketch)
  plays[id]?.[0](g,n)
}
export function dataMotion(g:Builder,id:number,n:number,t:number){
  plays[id]?.[1](g,n,t)
}
