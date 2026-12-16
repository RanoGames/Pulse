import {person} from '../CityBusModels'
import {Builder} from '../CityMesh'

const {PI,sin,cos,min}=Math
const dark='#173253',steel='#668eb0',snow='#fff3d3',red='#f35148',sea='#1270ae',wood='#c57c45'
const gold='!#ffcb61',ice='!#adfff2',coral='!#ff6960',mint='!#36ecc9',lilac='!#bf91ff'
const paint=[red,'#ffb83f','#39c69c','#d575fe','#56c4ff']

function guest(g:Builder,x:number,z:number,i:number,y=0){
  const c=g.group([x,y,z])
  for(const s of [-1,1])c.box([s*.07,.12,0],[.09,.24,.14],dark)
  c.cyl([0,.36,0],.16,.14,.3,paint[i%5],7)
  c.ball([0,.62,0],[.19,.18,.18],i%3?'#ffc38b':'#c3845d',6)
  c.ball([0,.728,-.025],[.2,.11,.185],i%2?'#452e41':'#754444',6)
  for(const s of [-1,1])c.box([s*.066,.63,.156],[.037,.044,.032],dark)
}
function bolt(g:Builder,x:number,y:number,z:number,r:number,col:string){
  g.group([x,y,z],[PI/2,0,0]).cyl([0,0,0],r,r,.055,col,12)
}
function star(g:Builder,x:number,y:number,z:number,r:number,c:string){
  for(let i=0;i<5;i++){
    const a=2*PI*i/5
    g.tri([x+sin(a)*r,y+cos(a)*r,z],
      [x+sin(a+1.23)*r*.48,y+cos(a+1.23)*r*.48,z],
      [x+sin(a-1.23)*r*.48,y+cos(a-1.23)*r*.48,z],c)
  }
}
function lightRow(g:Builder,x:number,y:number,z:number,width:number,n:number,hue:string){
  for(let i=0;i<10;i++)g.box([x+width*(i-4.5)/10,y,z],[width*.066,.074,.066],i<n?hue:steel)
}
function cinema(g:Builder,n:number){
  const screen=g.group([0,1.94,-1.92],[-.21,0,0])
  screen.box([0,0,0],[5.65,3,.32],dark,.1)
  screen.box([0,0,.17],[5.25,2.65,.05],n<2?'#071739':'!#204678')
  lightRow(screen,0,1.4,.175,4.7,n,gold)
  for(let j=0;j<20;j++)star(screen,-2.36+4.65*((j*7)%20)/20,-.44+(j*13%19)*.089,.21,j%5?.046:.098,j%3?ice:gold)
  for(let j=0;j<6;j++){
    const x=-2.56+j*.85
    screen.tri([x,-1.31,.22],[x+.43,-.54-j%3*.13,.22],[x+.85,-1.31,.22],'!#083963')
  }
  for(const side of [-1,1]){
    g.box([side*2.56,.36,-1.65],[.24,.72,.24],steel)
    const speaker=g.group([side*3.57,0,-1.53],[0,-side*.25,0])
    speaker.box([0,.96,0],[.99,1.92,.76],dark,.08)
    for(const y of [.57,1.4]){
      bolt(speaker,0,y,.39,.35,n>=3?gold:steel)
      bolt(speaker,0,y,.428,.293,'#101427')
      bolt(speaker,0,y,.465,.141,n>=5?coral:steel)
    }
    for(let i=0;i<3;i++)screen.cyl([side*(2.62-.095*i),0,.23],.104,.094,2.86,i%2?'#b91e46':red,8)
    for(let i=0;i<8;i++){
      const p=i/7
      g.box([side*4.54,.12,1.94-2.67*p],[.13,.24,.13],n>=4?gold:steel)
    }
  }
  // Twenty places per row, divided by a central aisle.
  for(let k=0;k<3;k++)for(let j=0;j<20;j++){
    const x=(j-9.5)*.371+(j<10?-.25:.25),z=.02+k*.87
    g.box([x,.129,z],[.32,.25,.36],n>=6?red:steel)
    g.box([x,.29,z+.16],[.33,.38,.09],n>=6?'#fb7870':dark)
    if(n>=8&&(n===10||j%3===k)){
      g.box([x,.445,z-.03],[.265,.28,.18],paint[(k+j)%5])
      g.ball([x,.65,z-.032],[.158,.158,.15],j%4?'#693c43':'#e29650',5)
    }
  }
}
function movie(g:Builder,n:number,t:number){
  const panel=g.group([0,1.94,-1.92],[-.21,0,0])
  const f=n>=5?(t*(n===10?.16:.076))%1:.46
  const rocket=panel.group([-1.87+3.74*f,-.5+f*1.14+.24*sin(f*PI),.31],[0,0,-1.18])
  rocket.cyl([0,0,0],.163,.153,.56,'!#fff6ce',8)
  rocket.cyl([0,.39,0],.154,0,.24,coral,8)
  bolt(rocket,0,.12,.143,.087,sea)
  rocket.cyl([0,-.37,0],0,.09,.19+.058*sin(t*16),gold,7)
  for(const s of [-1,1])rocket.tri([s*.12,-.05,0],[s*.27,-.32,0],[s*.12,-.29,0],coral)
  for(let i=0;i<4;i++)star(panel,-1.72+i*1.05,.74+.25*cos(i*7),.24,.079+.026*sin(t*3+i),ice)
}

function planetarium(g:Builder,n:number){
  const dome=g.group([-1.42,0,-.74])
  dome.cyl([0,.4,0],2.08,1.97,.8,snow,24)
  dome.cyl([0,.86,0],2.04,2.04,.16,lilac,24)
  dome.ball([0,.92,0],[1.99,.91,1.99],'#4b4aa9',20)
  for(let j=0;j<18;j++){
    const arc=dome.group([0,0,0],[0,j*PI/9,0])
    arc.box([0,.45,1.988],[.35,.49,.078],j===0?dark:j%3===0?mint:sea)
    arc.beam([0,.96,1.99],[0,1.61,1.3],.035,steel)
    arc.beam([0,1.61,1.3],[0,1.85,0],.035,steel)
  }
  dome.box([0,.51,1.98],[.95,1,.41],dark,.043)
  for(const x of [-.208,.208])dome.box([x,.46,2.2],[.35,.76,.045],n>=3?ice:sea)
  dome.box([0,1.09,2.04],[1.25,.13,.69],gold)
  const wall=g.group([2.35,0,-1.62],[-.17,-.18,0])
  wall.box([0,1.31,0],[3.6,2.57,.28],dark,.11)
  for(let j=0;j<10;j++){
    const x=-1.42+j*.31,y=1.5+.66*sin(j*1.85)
    if(j)wall.beam([x-.31,1.5+.66*sin((j-1)*1.85),.17],[x,y,.17],.016,steel,4)
    star(wall,x,y,.197,.143,j<n?gold:lilac)
  }
  g.cyl([2.24,.13,.58],1.7,1.62,.26,'#956bc4',20)
  g.cyl([2.24,.27,.58],1.54,1.54,.036,'#6666bb',20)
  g.box([2.24,.85,.53],[1.65,.2,.7],wood,.06)
  for(const s of [-1,1])g.box([2.24+s*.61,.53,.53],[.12,.51,.55],dark)
  for(let i=0;i<min(2,Math.floor(n/3));i++)guest(g,1.92+.59*i,-.034,1+i,.295)
  if(n>=8)for(let i=0;i<4;i++)guest(g,1.28+i*.63,1.35,2+i,.295)
}
function orrery(g:Builder,n:number,t:number){
  const saturn=g.group([-1.42,2.71+.078*sin(t*1.65),-.74],[.18,t*.32,.23])
  saturn.ball([0,0,0],[.82,.77,.82],'#ffb33f',14)
  saturn.cyl([0,-.03,0],.84,.846,.16,coral,18)
  for(let j=0;j<22;j++){
    const a=PI*j/11,b=PI*(j+1)/11
    saturn.quad([1.13*sin(a),0,1.13*cos(a)],[1.51*sin(a),0,1.51*cos(a)],[1.51*sin(b),0,1.51*cos(b)],[1.13*sin(b),0,1.13*cos(b)],j%3?gold:ice)
  }
  saturn.ball([1.82,.035,0],[.15,.15,.15],ice,7)
  if(n>=4)saturn.ball([-1.58,.18,.68],[.14,.14,.14],lilac,7)
}

function cable(g:Builder,n:number){
  for(const s of [-1,1]){
    const p=g.group([4.1*s,0,-1.57])
    p.box([0,.22,0],[1.18,.44,1.85],dark,.06)
    for(const d of [-1,1])p.beam([.42*d,.38,0],[.13*d,3.54,0],.13,snow,7)
    p.box([0,3.64,0],[1.28,.19,2.23],red,.08)
    p.box([0,3.75,0],[.94,.09,2.06],n>=5?gold:steel)
    g.beam([-4.1,3.48,-1.57+s*.77],[4.1,3.48,-1.57+s*.77],.042,steel)
  }
  for(let i=0;i<3;i++){
    const p=g.group([-.75+i*1.54,0,.66])
    for(const s of [-1,1]){
      p.box([s*.59,.42,0],[.22,.84,1.4],snow,.063)
      p.box([s*.59,.85,0],[.18,.07,1.21],n>=4+i?mint:coral)
    }
    if(n<10){
      p.box([0,.54,0],[1.05,.14,.075],n>=9?mint:steel)
      if(i<n/3)guest(p,0,1.16,i)
    }
  }
  const phone=g.group([-3.14,.08,1.25],[-.42,.19,0])
  phone.box([0,1.34,0],[1.61,2.74,.22],dark,.1)
  phone.box([0,1.31,.12],[1.39,2.41,.054],'!#315493')
  phone.box([0,2.39,.16],[.49,.082,.03],dark)
  for(let i=0;i<3;i++){
    phone.box([0,1.87-.434*i,.17],[1.14,.33,.041],n>=i+2?ice:steel)
    phone.box([-.15,1.87-.434*i,.2],[.55,.059,.02],dark)
    if(n===1){
      for(let j=0;j<[4,0,1][i];j++)phone.box([.43-.255*j,1.87-.434*i,.22],[.19,.18,.04],i===0?coral:gold)
    }else phone.box([.4,1.87-.434*i,.2],[.13,.13,.018],i===1?red:sea)
  }
  if(n>=8){
    phone.box([0,2.185,.18],[1.15,.095,.044],gold)
    for(const s of [-1,1])phone.box([s*.614,1.32,.19],[.04,1.96,.053],mint)
  }
  phone.box([0,.43,.17],[1.09,.27,.046],n>=7?mint:gold)
}
function cabin(g:Builder,n:number,t:number){
  if(n===10)for(let i=0;i<3;i++){
    const x=-.75+i*1.54,f=(t*.26+i*.33)%1
    const openness=Math.min(1,Math.max(0,(.245-Math.abs(f-.46))*11))
    const gate=g.group([x-.51,.54,.66],[0,openness*1.54,0])
    gate.box([.51,0,0],[1.02,.12,.08],mint)
    person(g.group([x,0,2.18-2.98*f],[0,PI,0]),i,sin(t*10+i))
  }
  for(const s of [-1,1]){
    const x=3.24*s*sin(t*(n===10?.56:.35))
    const c=g.group([x,3.47,-1.57+s*.77],[0,0,.046*sin(t*2)])
    c.beam([0,0,0],[0,-.49,0],.052,dark)
    c.box([0,-1.14,0],[1.31,1.41,.92],s===1?red:'#ffc040',.115)
    c.box([0,-.99,0],[1.34,.69,.952],n>=5?ice:'!#5184b5',.067)
    for(const x of [-.515,0,.515])c.box([x,-.99,.48],[.055,.69,.03],dark)
    c.box([0,-.405,0],[1.31,.105,.92],snow)
    c.box([0,-1.62,.47],[.85,.087,.033],gold)
  }
}

function library(g:Builder,n:number){
  for(const s of [-1,1]){
    const bookcase=g.group([s*3.59,0,-1.34],[0,-s*.25,0])
    bookcase.box([0,1.34,0],[2.25,2.68,.74],wood,.065)
    bookcase.box([0,1.34,.381],[2.08,2.42,.045],dark)
    for(let i=0;i<4;i++){
      bookcase.box([0,.17+i*.588,.58],[2.18,.081,.52],wood)
      for(let j=0;j<8;j++){
        const h=.31+.061*((j+i)%4),x=-.85+j*.24,y=.21+i*.588
        bookcase.box([x,y+h/2,.618],[.205,h,.38],paint[(i+j+(s+1))%5])
        bookcase.box([x,y+h*.68,.814],[.16,.031,.023],snow)
      }
    }
    bookcase.box([0,2.72,0],[2.42,.14,.95],n>=3?gold:snow,.056)
    const desk=g.group([s*3.5,0,1.21],[0,-s*.3,0])
    desk.box([0,.35,0],[1.68,.69,.97],dark,.1)
    desk.box([0,.73,0],[1.81,.12,1.14],wood,.042)
    for(const d of [-1,1]){
      const page=desk.group([d*.35,.88,0],[0,0,d*.21])
      page.box([0,0,0],[.71,.091,.87],snow)
      for(let i=0;i<5;i++)page.box([0,.052,-.31+.143*i],[.52,.012,.05],n>i?sea:steel)
    }
  }
  g.cyl([0,.137,-.3],1.76,1.83,.27,dark,20)
  g.cyl([0,.286,-.3],1.72,1.72,.049,n>=6?mint:lilac,20)
  g.cyl([0,.33,-.3],1.6,1.6,.06,steel,20)
  for(let i=0;i<3;i++){
    const leg=g.group([0,0,-.3],[0,2*i*PI/3,0])
    leg.beam([0,1.92,0],[0,.35,1.33],.09,wood)
    leg.beam([0,1.92,0],[0,1.42,.425],.125,gold)
  }
  g.ball([0,1.96,-.3],[.33,.33,.33],dark,9)
  if(n>=4)guest(g,-1.27,1.63,2)
  if(n>=8)guest(g,1.27,1.63,4)
}
function lens(g:Builder,n:number,t:number){
  const axis=g.group([0,2.32,-.3],[0,0,.39+.12*sin(t*.71)])
  const tube=axis.group([0,0,0],[0,0,-PI/2])
  tube.cyl([0,.13,0],.22,.47,2.95,'#ffd175',12)
  tube.cyl([0,1.49,0],.5,.51,.36,dark,12)
  tube.cyl([0,1.68,0],.423,.423,.047,n>=6?ice:sea,12)
  tube.cyl([0,-1.42,0],.146,.146,.49,dark,8)
  for(let i=0;i<3;i++)tube.cyl([0,.88-i*.75,0],.462-i*.063,.462-i*.063,.11,i===1?lilac:dark,12)
  for(let i=0;i<min(5,1+n);i++)star(g,-1.68+.72*i,3.21+.23*sin(t*2+i),-1.96,.14,ice)
}

export function fish(g:Builder,c:string){
  g.ball([0,0,0],[.88,.53,.42],c,10)
  g.tri([.54,0,0],[1.26,.55,0],[1.26,-.55,0],gold)
  g.tri([-.3,.38,0],[.41,.4,0],[.41,.81,0],coral)
  g.tri([-.3,.05,.445],[.31,.15,.44],[.3,-.24,.47],gold)
  bolt(g,-.47,.117,.36,.15,'!#fff9ce')
  bolt(g,-.47,.117,.397,.079,dark)
}
function parade(g:Builder,n:number){
  g.box([0,.13,0],[9.32,.26,4.42],'#2076a9',.09)
  for(const s of [-1,1]){
    g.box([s*4.32,.33,0],[.84,.4,4.52],wood,.045)
    for(let i=0;i<5;i++){
      const p=g.group([4.32*s,.5,-1.82+i*.89])
      p.cyl([0,.42,0],.068,.068,.84,dark,6)
      p.ball([0,.99,0],[.22,.25,.22],i+(s>0?5:0)<n?coral:gold,8)
    }
  }
  for(const s of [-1,1]){
    g.cyl([s*3.38,1.91,-1.78],.15,.12,3.3,red,8)
    g.box([s*3.38,3.59,-1.78],[.4,.15,.4],gold)
  }
  g.box([0,3.26,-1.78],[7.49,.22,.33],red,.06)
  for(let i=0;i<9;i++){
    const x=(i-4)*.69,h=.44+.18*cos(x)
    g.beam([x,3.2,-1.78],[x,3.2-h,-1.78],.022,dark,5)
    g.ball([x,3.14-h,-1.78],[.19,.25,.19],i<n?mint:coral,8)
  }
  for(let i=0;i<5;i++)g.box([(i-2)*1.46,.27,1.94],[.62,.016,.034],ice)
}
function boats(g:Builder,n:number,t:number){
  for(let i=0;i<3;i++){
    if(i===2&&n<5)continue
    const a=t*.53+i*2*PI/3
    const boat=g.group([2.35*sin(a),.52+.045*sin(a*7),.38+1.073*cos(a)],[0,.25*sin(a),.037*sin(a*7)],i===0?1.05:.68)
    boat.box([0,0,0],[1.72,.26,.69],wood)
    boat.box([0,.14,0],[1.86,.064,.78],ice)
    fish(boat.group([-.08,.84,0]),i===0?coral:i===1?mint:lilac)
  }
}
function depot(g:Builder,n:number){
  const bank=g.group([.39,0,-1.69])
  bank.box([0,1.43,0],[6.23,2.86,1.42],dark,.12)
  for(let i=0;i<10;i++)for(let row=0;row<4;row++){
    const x=(i-4.5)*.597,y=.46+.64*row
    const open=(i===3&&row===1&&n<9)||(i===8&&row===2&&n===8)
    bank.box([x,y,.735],[.551,.58,.092],open?dark:row===3?'#ffc13a':'#fd853e')
    bank.box([x+.166,y,.79],[.115,.083,.045],i<n?mint:steel)
    if(open)bank.box([x-.25,y,1.015],[.061,.58,.5],'#ffc13a')
  }
  bank.box([0,2.91,0],[6.54,.18,1.66],snow,.075)
  lightRow(bank,0,2.94,.851,5.7,n,mint)
  const station=g.group([-3.87,0,-1.42])
  station.box([0,1.01,0],[1.05,2,.75],steel,.071)
  station.box([0,1.48,.384],[.84,.79,.07],mint)
  station.box([0,.89,.41],[.58,.11,.07],dark)
  for(let i=0;i<3;i++)station.box([0,1.25+i*.21,.436],[.61,.045,.02],sea)
  g.box([0,.021,1.14],[9.53,.042,2.14],steel)
  for(let i=-5;i<=5;i++)g.box([i*.88,.053,1.97],[.48,.02,.093],snow)
  if(n>1)guest(g,-3.83,-.53,3)
  if(n>=8)guest(g,4.07,-.85,4)
}
function van(g:Builder,n:number,t:number){
  // The courier backs up to the loading bay, then heads for the station.
  const x=(n>=4?3.19:.65)*sin(t*.72)
  const v=g.group([x,.32,1.075],[0,0,0])
  v.box([-.34,.55,0],[1.45,1.2,1.09],'#ffc43c',.098)
  v.box([.75,.28,0],[.84,.71,1.07],red,.074)
  v.box([.72,.78,0],[.78,.41,1.02],ice,.083)
  v.box([.72,1.027,0],[.86,.1,1.08],red)
  for(const s of [-1,1]){
    v.box([-.3,.59,s*.55],[.54,.46,.04],snow)
    v.box([-.3,.61,s*.58],[.09,.46,.025],wood)
    v.box([1.173,.37,s*.34],[.051,.15,.2],gold)
    for(const x of [-.68,.73]){
      bolt(v,x,0,s*.542,.246,dark)
      bolt(v,x,0,s*.58,.114,snow)
    }
  }
}

function radio(g:Builder,n:number){
  const tower=g.group([-2.63,0,-.47])
  tower.cyl([0,.17,0],1.53,1.43,.34,steel,16)
  for(let i=0;i<5;i++)tower.cyl([0,.555+i*.43,0],.99-i*.079,.911-i*.079,.43,i%2?red:snow,14)
  tower.box([0,.777,.92],[.49,.86,.14],dark,.041)
  tower.box([0,1.94,.76],[.32,.37,.11],gold)
  tower.cyl([0,2.52,0],.91,.91,.16,dark,14)
  tower.cyl([0,2.925,0],.52,.52,.73,n>=2?gold:ice,12)
  for(let i=0;i<8;i++){
    const p=tower.group([0,0,0],[0,i*PI/4,0])
    p.box([0,2.93,.55],[.067,.78,.073],dark)
  }
  tower.cyl([0,3.54,0],.83,0,.54,red,16)
  tower.ball([0,3.84,0],[.086,.096,.086],gold)
  const studio=g.group([1.54,0,-.85])
  studio.box([0,1.26,0],[5.35,2.52,1.29],dark,.122)
  studio.box([0,1.31,.66],[3.11,1.67,.08],'#0e1842')
  for(const s of [-1,1])for(const y of [.72,1.91]){
    bolt(studio,2.061*s,y,.66,.474,lilac)
    bolt(studio,2.061*s,y,.7,.405,dark)
    bolt(studio,2.061*s,y,.739,.23,steel)
    bolt(studio,2.061*s,y,.78,.141,ice)
  }
  const mixer=g.group([1.42,.51,1.11],[-.26,0,0])
  mixer.box([0,0,0],[3.7,.74,1.21],steel,.087)
  for(let i=0;i<10;i++){
    const x=(i-4.5)*.331
    mixer.box([x,.379,0],[.059,.024,.72],dark)
    mixer.box([x,.42,.29*sin(i*2.7)],[.18,.08,.134],i<n?mint:snow)
  }
}
function broadcast(g:Builder,n:number,t:number){
  const top=g.group([-2.63,2.94,-.47],[0,t,0])
  top.box([0,0,.635],[.47,.454,.13],ice)
  for(let i=0;i<13;i++){
    const a=sin(5*t+i*.88)*.5+.5,h=.18+a*(.35+.082*n)
    g.box([1.54+(i-6)*.214,1.31,-.119],[.143,h,.046],i%4?mint:gold)
  }
  for(let i=0;i<3;i++){
    const bird=g.group([-.08+i*1.72+.35*sin(t+i),3.22+.27*sin(t*1.42+i),-.44],[0,.23,0])
    for(const s of [-1,1])bird.tri([0,0,-.12],[s*.38,.24*sin(t*5+i),0],[0,0,.19],snow)
  }
}

function printer(g:Builder,n:number){
  g.box([0,.315,-.36],[4.66,.63,3.63],dark,.11)
  g.box([0,.68,-.36],[4.39,.14,3.35],mint,.041)
  g.box([0,.77,-.36],[4.14,.087,3.12],steel)
  for(let i=-5;i<=5;i++){
    g.box([i*.367,.817,-.36],[.013,.01,2.98],snow)
    g.box([0,.817,-.36+i*.29],[4.05,.01,.014],snow)
  }
  for(const s of [-1,1]){
    const p=g.group([s*2.09,0,-.48])
    p.box([0,2.08,0],[.31,2.91,.48],dark,.06)
    p.box([0,2.08,.24],[.084,2.63,.036],mint)
    const display=g.group([s*3.63,0,-.71])
    display.box([0,1.13,0],[1.84,2.26,1.68],dark,.067)
    display.box([0,2.26,0],[1.91,.153,1.77],snow)
    for(let i=0;i<5;i++){
      display.box([-.57+i*.283,1.26,.862],[.19,.91+.51*sin(i*1.1),.064],i+(s>0?5:0)<n?mint:steel)
    }
    const spool=display.group([0,2.967,0],[PI/2,0,0])
    spool.cyl([0,0,0],.538,.538,1.1,s<0?red:sea,14)
    for(const z of [-.541,.541])spool.cyl([0,z,0],.62,.62,.094,steel,14)
    spool.cyl([0,0,0],.16,.16,1.31,gold)
  }
  g.box([0,3.48,-.48],[4.53,.27,.54],snow,.059)
  g.box([0,2.93,-.48],[4.14,.13,.11],steel)
  lightRow(g,0,.36,1.481,3.45,n,ice)
  // Layer by layer the printed charm acquires a luminous five-point star.
  for(let i=0;i<=n;i++)g.cyl([0,.847+.052*i,-.41],1.12,1.12,.052,i%3?sea:'#4aafea',20)
  if(n>=4)star(g.group([0,.881+.052*n,-.41],[-PI/2,0,0]),0,0,0,.91,gold)
}
function nozzle(g:Builder,n:number,t:number){
  const p=g.group([.98*sin(t*1.88),0,-.41+.36*cos(t*2.57)])
  p.box([0,2.81,0],[.73,.8,.93],red,.07)
  p.box([0,2.86,.47],[.46,.32,.052],dark)
  p.box([0,2.86,.501],[.25,.126,.023],gold)
  const bottom=1.18+n*.052
  p.cyl([0,(bottom+2.42)/2,0],.154,.154,2.42-bottom,steel,8)
  p.cyl([0,bottom-.144,0],.021,.18,.293,gold,9)
}
function museum(g:Builder,n:number){
  g.box([0,1.47,-1.58],[7.74,2.85,2.28],snow,.087)
  g.box([0,1.54,-.411],[6.84,2.34,.1],dark)
  for(let i=0;i<3;i++)g.box([0,.093+i*.185,.027],[8.93-.29*i,.186,2.1-.56*i],steel,.044)
  for(const s of [-1,1]){
    for(let j=0;j<2;j++){
      const p=g.group([s*(3.03+.698*j),0,.085])
      p.cyl([0,1.63,0],.24,.19,2.31,snow,10)
      for(const y of [.632,2.681])p.cyl([0,y,0],.3,.3,.19,'#ffb04e',9)
    }
    const projector=g.group([s*2.62,0,1.866])
    projector.cyl([0,.242,0],.39,.29,.48,dark,10)
    projector.box([0,.621,0],[.77,.41,.69],steel,.072)
    projector.box([0,.65,.353],[.48,.078,.045],n>=6?mint:gold)
  }
  g.box([0,2.911,-1.17],[8.32,.247,3.01],snow,.043)
  g.tri([-4.15,3,.32],[4.15,3,.32],[0,3.93,.32],sea)
  for(const s of [-1,1]){
    g.quad([0,3.93,.32],[4.15*s,3,.32],[4.15*s,3,-2.69],[0,3.93,-2.69],sea)
    g.beam([0,3.93,.32],[4.15*s,3,.32],.062,gold,5)
  }
  lightRow(g,0,2.9,.36,6.85,n,ice)
  star(g,0,3.34,.361,.29,gold)
}
function aurora(g:Builder,n:number,t:number){
  for(let i=0;i<45;i++){
    const x=(i-22)*.119,h=(.63+.31*sin(x*2+t)+.17*sin(x*3.7-t))*(.36+.098*n)
    const y=1.35+.33*sin(t*.71+x*1.8)
    const top=y+.67*h,base=y-.33*h
    g.quad([x-.056,base,-.289],[x+.056,base,-.289],[x+.056,top,-.289],[x-.056,top,-.289],i%8<4?mint:i%8<6?lilac:ice)
    g.quad([x-.054,base,-.236],[x+.054,base,-.236],[x+.054,base+.045,-.236],[x-.054,base+.045,-.236],gold)
  }
}

export function artsScene(g:Builder,id:number,n:number){
  switch(id){
    case 7:return cinema(g,n)
    case 8:return planetarium(g,n)
    case 16:return cable(g,n)
    case 17:return library(g,n)
    case 18:return parade(g,n)
    case 23:return depot(g,n)
    case 24:return radio(g,n)
    case 26:return printer(g,n)
    case 30:return museum(g,n)
  }
}
export function artsMotion(g:Builder,id:number,n:number,t:number){
  switch(id){
    case 7:return movie(g,n,t)
    case 8:return orrery(g,n,t)
    case 16:return cabin(g,n,t)
    case 17:return lens(g,n,t)
    case 18:return boats(g,n,t)
    case 23:return van(g,n,t)
    case 24:return broadcast(g,n,t)
    case 26:return nozzle(g,n,t)
    case 30:return aurora(g,n,t)
  }
}
