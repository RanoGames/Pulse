import type {Builder,Vec} from '../CityMesh'
import {person} from '../CityBusModels'

const {sin,cos,PI}=Math
const teal='!#70ffe1',gold='!#ffcf6a',red='!#ff6590',ice='!#9ebeff'
const ink='#152946',rim='#346080',wood='#c36c4b',paper='#fff1cc',coral='#e94e65',mint='#15b399',blue='#475ac1'
const paint=[mint,coral,blue,wood,'#eeb436']
const lights=[teal,red,ice,gold]
const sides=[-1,1]
const dot=(g:Builder,p:Vec,c:string,r=.085)=>g.ball(p,[r,r,r],c,5)
function kiosk(g:Builder,c:string,on:boolean){
  g.box([0,.45,0],[1.84,.9,1.08],c,.08)
  g.box([0,.89,.23],[2,.095,1.04],paper)
  g.box([0,1.3,-.47],[1.8,.89,.1],ink)
  for(const s of sides)g.box([s*.87,1.38,.42],[.096,1.15,.095],paper)
  for(let i=0;i<7;i++)g.box([(i-3)*.295,1.94,0],[.29,.21,1.54],i%2?paper:c)
  g.box([0,1.29,-.4],[1.43,.57,.07],on?teal:rim)
  g.box([0,.38,.55],[1.13,.23,.06],on?gold:ink)
}
function board(g:Builder,x:number,z:number,n:number){
  const k=g.group([x,0,z])
  for(const s of sides)k.box([s*1.52,.98,0],[.13,1.96,.14],rim)
  const panel=k.group([0,2.1,0],[-.31,0,0])
  panel.box([0,0,0],[4.13,2.44,.26],ink,.12)
  panel.box([0,.99,.14],[3.62,.057,.04],gold)
  for(let j=0;j<10;j++)panel.box([(j-4.5)*.37,-1,.14],[.27,.1,.04],j<n?teal:rim)
  return panel
}
export function boat(g:Builder,index:number,ferry=false){
  const c=paint[index%5]
  g.box([0,.19,0],[1.18,.29,.63],c,.124)
  g.box([0,.33,0],[1,.09,.55],paper)
  if(ferry){
    g.box([0,.54,0],[.86,.36,.48],paper)
    g.box([0,.73,0],[.94,.07,.53],coral)
    g.cyl([-.26,.851,0],.065,.065,.22,ink)
    for(let i=0;i<4;i++)g.box([(i-1.5)*.19,.56,.25],[.13,.15,.035],ice)
  }else{
    g.box([0,.82,0],[.037,1,.04],ink)
    g.tri([.04,.46,.02],[.48,.46,.02],[.04,1.37,.02],paper)
    g.tri([-.36,.46,.02],[-.03,.46,.02],[-.03,1.15,.02],lights[index%4])
  }
}
function pool(g:Builder,depth:number,n:number){
  g.box([0,.065,2.32-depth*.5],[9.89,.13,depth],ink,.06)
  g.box([0,.14,2.32-depth*.5],[9.62,.04,depth-.22],'#137fb4')
  for(let j=0;j<23;j++){
    const z=2.04-((j*7)%23)/23*(depth-.51)
    g.box([4.41*sin(j*4),.17,z],[.28,.018,.048],j<n?teal:'#66b6ce')
  }
}
function archive(g:Builder,x:number,n:number,c:string){
  const shelf=g.group([x,0,-1.62])
  shelf.box([0,1.3,0],[2.51,2.6,.81],wood,.075)
  shelf.box([0,2.64,0],[2.67,.11,.99],n>=9?teal:paper)
  for(let i=0;i<3;i++){
    shelf.box([0,.52+i*.78,.41],[2.28,.69,.07],ink)
    for(let j=0;j<7;j++){
      const h=.38+.21*((j+3*i)%3)/2
      shelf.box([(j-3)*.30,.19+h/2+i*.78,.49],[.23,h,.19],i*2+j<=n?(j%2?paint[(i+j)%5]:c):rim)
    }
  }
}

export function opsScene(g:Builder,id:number,n:number){
  if(id===6){
    for(const s of sides)kiosk(g.group([s*3.65,0,-1.46]),s<0?coral:blue,n>=(s<0?1:7))
    const b=board(g,0,-1.98,n)
    for(let j=0;j<10;j++){
      const c=j<=(n===10?9:n>=7?1:n?0:-1)?teal:rim
      b.box([(j%5-2)*.71,.41-Math.floor(j/5)*.82,.16],[.58,.69,.07],c)
      b.box([(j%5-2)*.71,.32-Math.floor(j/5)*.82,.204],[.4,.11,.05],ink)
    }
    g.box([0,.29,1.02],[8.6,.52,1.23],ink,.1)
    for(let i=0;i<26;i++)g.box([(i-12.5)*.322,.57,1.02],[.25,.06,1],rim)
    for(const x of [-3,0,3]){
      for(const s of sides)g.box([x,1.06,1.02+s*.61],[.12,1.9,.12],blue)
      g.box([x,2.04,1.02],[.27,.17,1.44],n>=5?teal:gold)
    }
  }else if(id===12){
    pool(g,3.54,n)
    const b=board(g,-1.2,-2.14,n)
    for(let i=0;i<5;i++){
      const y=(i-2)*.35
      b.box([0,y,.15],[3.68,.04,.03],rim)
      if(n>0)dot(b,[1.34*sin(i*7+n*.18),y,.22],n<2?teal:lights[i%4])
    }
    for(const x of [-4.25,4.27]){
      g.cyl([x,1,-1.89],.36,.19,2,paper,8)
      for(let j=0;j<3;j++)g.cyl([x,.36+.56*j,-1.89],.34-j*.048,.335-j*.048,.17,coral,8)
      g.cyl([x,2,-1.89],.43,.39,.17,ink,8)
      dot(g,[x,2.28,-1.89],n>=7?teal:gold,.26)
    }
  }else if(id===13){
    // A museum portico, two gates and the training kiosk.
    g.box([0,1.36,-1.92],[6.02,2.72,1.31],ink)
    g.box([0,2.8,-1.64],[6.4,.24,2.23],paper)
    g.tri([-3.2,2.91,-.52],[3.2,2.91,-.52],[0,3.88,-.52],wood)
    for(const x of [-2.7,-1.78,1.78,2.7])g.cyl([x,1.35,-.84],.22,.21,2.68,paper)
    for(const s of sides){
      g.box([s*.65,1.1,-1.22],[1.23,2.2,.12],n===10?gold:rim)
      g.box([s*.96,.56,1.08],[.48,1.12,1.21],rim,.09)
      g.box([s*.96,1.15,1.08],[.35,.09,.82],n>=9?teal:red)
      if(n!==10)g.box([s*.4,.66,1.12],[.73,.11,.14],coral)
    }
    kiosk(g.group([-3.65,0,.82]),mint,n>0)
    if(n>=2)person(g.group([-2.36,0,1.28]),5,0)
    if(n>=3)g.cyl([3.56,.64,.59],.7,.67,1.28,blue)
    if(n>=5)dot(g,[3.55,1.34,.59],n>=9?teal:red,.24)
  }else if(id===19){
    pool(g,1.84,n)
    for(const s of sides){
      kiosk(g.group([s*3.7,0,-1.51]),s<0?blue:mint,n>=(s<0?1:7))
      for(let j=0;j<(n>=8?3:s<0?5:1);j++)person(g.group([s*(3.52+(j%2)*.52)-s*j*.23,0,-.58+.18*j]),j+2,0)
    }
    const b=board(g,0,-1.97,n)
    for(let i=0;i<10;i++){
      const h=i===4?1.52:i>6&&n>6?.44:.56+.19*(i%3)
      b.box([(i-4.5)*.36,h/2-.82,.17],[.24,h,.045],n<1?rim:i===4&&n<9?red:teal)
    }
    if(n>1)b.box([0,-.24,.21],[3.8,.046,.026],gold)
  }else if(id===20){
    for(let i=0;i<3;i++)archive(g,(i-1)*3.2,Math.max(0,n-i),paint[i])
    for(const s of sides){
      g.box([s*3,.45,1.2],[2.25,.9,1.15],mint,.07)
      g.box([s*3,.93,1.2],[2.42,.09,1.21],paper)
      for(let i=0;i<Math.min(n,6);i++)g.box([s*3,1.04+i*.13,1.26],[.71,.12,.87],paint[(i+2)%5])
    }
  }else if(id===21){
    for(const s of sides){
      kiosk(g.group([s*3.86,0,-1.49]),s>0?blue:coral,n>=2)
      g.box([s*2.35,1.76,-1.25],[.17,3.52,.17],ink)
      for(let i=0;i<4;i++)dot(g,[s*2.35,.62+i*.72,-1.13],n>i?lights[i]:rim,.144)
    }
    g.box([0,.24,-1.16],[4.66,.48,2.23],ink)
    g.box([0,3.47,-1.25],[4.92,.17,.22],gold)
    for(let i=0;i<9;i++){
      const x=(i-4)*.5
      g.tri([x,2.95,-1.24],[x+.22,3.44,-1.24],[x-.22,3.44,-1.24],lights[i%4])
    }
    for(let i=0;i<(n===10?14:Math.min(10,n+2));i++)person(g.group([3.93*sin(2.4*i),0,.68+(i%3)*.57],[0,PI,0]),i%10,0)
  }else{
    g.cyl([0,.53,-1],1.89,1.91,1.06,blue,18)
    g.ball([0,1.08,-1],[1.86,1.82,1.86],ink,14)
    g.cyl([0,1.11,-1],1.97,1.97,.1,n>=3?teal:rim,20)
    for(let i=0;i<3;i++){
      const x=(i-1)*3.66,z=i===1?1.76:-.31
      const b=board(g.group([x,0,z],[0,(1-i)*.32,0],.61),0,0,n)
      for(let j=0;j<3;j++)dot(b,[(j-1)*1.13,.01,.23],n===0||n>=2&&n<10&&j===2?rim:n>=8?teal:gold,.19)
    }
  }
}

export function opsMotion(g:Builder,id:number,n:number,t:number){
  if(id===6){
    const x=n>=5?(t*1.36%8)-4:-3.7
    if(n>=3){
      g.box([x,.96,1.02],[.8,.75,.77],wood,.054)
      g.box([x,.96,1.02],[.12,.77,.79],gold)
    }
    const k=g.group([x+.35+.17*cos(t*1.6),.084+.071*sin(t*3),2.12],[0,.25*sin(t*2),0])
    k.box([0,.38,0],[.55,.65,.42],paper,.08)
    k.box([0,.82,0],[.68,.39,.48],ink,.065)
    for(const s of sides)dot(k,[s*.14,.83,.24],teal,.071)
  }else if(id===12){
    for(let i=0;i<5;i++){
      const x=4*sin(.46*t+i*.82),z=-.78+i*.62
      boat(g.group([x,.17+.018*sin(3*t+i),z],[0,cos(.46*t+i*.82)>0?0:PI,0],.77),i)
    }
    if(n>=9)boat(g.group([3.8*cos(.51*t),.17,1.93],[0,0,0],.75),3,true)
  }else if(id===13){
    // The museum clock overlooks the ticket gates, even before the lab opens.
    const clock=g.group([0,3.21,-.47],[-.17,0,0])
    clock.group([0,0,0],[PI/2,0,0]).cyl([0,0,0],.28,.28,.14,ink,12)
    clock.group([0,0,.088],[0,0,-t*.47]).box([0,.104,0],[.039,.208,.024],gold)
    clock.group([0,0,.089],[0,0,-1.7-t*.04]).box([0,.062,0],[.048,.124,.026],teal)
    if(n>=4){
      const k=g.group([3.54,2.28+.11*sin(t*2),.59],[-.58,.34*sin(t),0])
      k.box([0,0,0],[1.96,1.17,.09],paper,.035)
      k.box([-.61,0,.06],[.42,.89,.06],n>=9?teal:red)
      for(let i=0;i<3;i++)k.box([.25,(i-1)*.25,.07],[.89,.1,.06],ink)
    }
    if(n===10)person(g.group([0,0,2.23-(t%3.25)],[0,PI,0]),7,sin(9*t))
  }else if(id===19){
    const x=n===10?2.89*sin(.45*t):1.81
    boat(g.group([x,.16+.038*sin(2*t),1.42],[0,0,.024*sin(3*t)],2.3),2,true)
  }else if(id===20){
    const a=sin(.91*t)
    const k=g.group([n>=4?1.79*a:0,1.13+.09*sin(t*2),.88],[0,.32*a,0])
    for(const s of sides){
      const page=k.group([0,0,0],[0,0,s*(.42+.2*sin(t*3))])
      page.box([s*.46,0,0],[.93,.16,1.18],coral)
      page.box([s*.44,.114,0],[.85,.13,1.09],paper)
      for(let j=0;j<4;j++)page.box([s*.44,.187,j*.16-.28],[.56,.01,.044],rim)
    }
  }else if(id===21){
    for(let i=0;i<11;i++){
      const h=.24+(n>=3?1.11:.36)*(1+.79*sin(t*4+i))
      g.box([.37*(i-5),.51+h/2,-1.34],[.24,h,.32],lights[i%4])
    }
  }else{
    for(let i=0;i<6+n;i++){
      const a=i*2.39+t*.53
      const y=.18+1.6*((i*7)%16)/16,r=Math.sqrt(3.75-y*y)
      dot(g,[r*sin(a),1.08+y,-1+r*cos(a)],lights[i%4],.087)
    }
    if(n>=5)for(const s of sides)g.beam([s*3.65,1.95,-.31],[.6*sin(t),3.24,-1],.035,ice,4)
  }
}
