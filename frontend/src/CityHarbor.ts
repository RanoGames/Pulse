import type {Builder,Vec} from './CityMesh'

const navy='#1b3c64',blue='#2689d9',cream='#fff0cc',gold='#ecaa43',red='#f4563d'
const rope='#e7b778',wood='#a36548'

function pierLight(m:Builder,x:number,z:number,lit:boolean){
  // The tops of the existing timber piles are 0.475 above the town plane.
  m.cyl([x,.546,z],.13,.094,.16,navy,8)
  m.cyl([x,.653,z],.13,.185,.092,gold,8)
  m.cyl([x,.86,z],.14,.167,.33,lit?'!#ffe896':'#87a0ae',8)
  m.cyl([x,1.079,z],.226,.075,.127,navy,8)
  m.ball([x,1.15,z],[.063,.078,.063],gold,6)
}

function lifebuoy(m:Builder){
  // A continuous tube with four canvas bands on a low rack at the pier end.
  for(const x of [-.2,.2])m.box([x,-.044,-.126],[.083,.837,.09],wood)
  m.box([0,.323,-.126],[.55,.105,.115],cream,.014)
  function point(i:number,j:number):Vec{
    const a=2*Math.PI*i/16,b=2*Math.PI*j/6
    const r=.302+.096*Math.cos(b)
    return [r*Math.cos(a),r*Math.sin(a),.096*Math.sin(b)]
  }
  for(let i=0;i<16;i++)for(let j=0;j<6;j++){
    m.quad(point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1),i%4?red:cream)
  }
}

function hull(m:Builder){
  // Sections from the flat transom to the pointed, upturned bow. Each row
  // holds longitudinal position, half beam and the rise of the sheer line.
  const sections=[[-1.49,.47,.02],[-1.28,.661,0],[-.83,.73,0],[.41,.74,0],
    [.95,.571,.056],[1.35,.299,.138],[1.615,.024,.218]]
  const bands=[navy,blue,cream,blue,cream]
  function ribs(side:number){
    return sections.map(([z,w,rise]):Vec[]=>[
      [w*side*.57,-.23,z*.93],[w*side*.88,.123,z*.977],
      [w*side*.983,.365+rise*.66,z],[w*side,.445+rise*.79,z],
      [w*side,.526+rise,z],[w*side*1.022,.593+rise,z]
    ])
  }
  const left=ribs(-1),right=ribs(1),last=sections.length-1
  for(let j=0;j<bands.length;j++){
    const ink=bands[j],k=j+1
    for(let i=0;i<last;i++){
      m.quad(right[i][j],right[i][k],right[i+1][k],right[i+1][j],ink)
      m.quad(left[i][j],left[i+1][j],left[i+1][k],left[i][k],ink)
    }
    m.quad(left[0][j],left[0][k],right[0][k],right[0][j],ink)
    m.quad(left[last][j],right[last][j],right[last][k],left[last][k],ink)
  }
  for(let i=0;i<last;i++){
    const j=bands.length
    m.quad(left[i][j],left[i+1][j],right[i+1][j],right[i][j],'#e7a964')
    m.quad(left[i][0],right[i][0],right[i+1][0],left[i+1][0],navy)
  }
  // Fenders and short lines hang from both gunwales.
  for(const side of [-1,1])for(const z of [-.807,.297]){
    m.beam([side*.66,.59,z],[side*.79,.462,z],.021,rope,5)
    m.ball([side*.787,.331,z],[.077,.177,.084],z<0?cream:red,6)
  }
}

function cabin(m:Builder,lit:boolean){
  const glass=lit?'!#ffdc84':'#27537b'
  m.box([0,.913,-.119],[1.034,.71,1.08],cream,.064)
  for(const side of [-1,1]){
    m.box([side*.519,1.024,-.119],[.025,.309,.824],glass)
    m.box([side*.541,1.024,-.119],[.034,.332,.06],cream)
    m.box([side*.216,1.024,.421],[.37,.31,.028],glass)
    m.box([side*.224,.942,-.659],[.323,.272,.029],glass)
  }
  m.box([0,1.297,-.119],[1.228,.155,1.282],navy,.051)
  m.box([0,1.369,-.119],[1.15,.077,1.22],blue,.03)
  // Open aft deck with a wooden fish crate and a small exhaust stack.
  m.box([.046,.721,-1.046],[.692,.263,.431],wood,.036)
  m.box([.046,.838,-1.046],[.735,.068,.466],gold)
  m.box([.046,.874,-1.046],[.588,.02,.312],'#764336')
  m.cyl([-.348,1.543,-.473],.109,.106,.315,red,8)
  m.cyl([-.348,1.713,-.473],.136,.136,.083,navy,8)
}

function rig(m:Builder,lit:boolean){
  m.cyl([0,1.898,0],.053,.038,1.053,cream,7)
  m.beam([-.391,2.093,0],[.391,2.093,0],.039,navy,6)
  m.cyl([0,2.396,0],.115,.091,.073,navy,7)
  m.ball([0,2.48,0],[.078,.084,.078],'!#ff3931',7)
  if(!lit)return
  m.ball([-.39,2.102,0],[.063,.063,.063],'!#ff6953',6)
  m.ball([.39,2.102,0],[.063,.063,.063],'!#54ffb3',6)
  for(const end of [-1.333,1.29]){
    m.cyl([0,.902,end],.034,.026,.677,cream,6)
    let prev:Vec=[0,2.327,0]
    for(let i=1;i<=5;i++){
      const t=i/5,point:Vec=[0,2.327-1.097*t-.163*Math.sin(Math.PI*t),end*t]
      m.beam(prev,point,.014,navy,4)
      m.ball(point,[.052,.063,.052],i%2?'!#ffda67':'!#fff7ca',5)
      prev=point
    }
  }
}

export function harbor(m:Builder,stage:number):void{
  const lit=stage===4
  for(const side of [-1,1]){
    for(const z of [11.49,13.81])pierLight(m.powered(z<12?3.23:3.52),side*1.8,z,lit)
    m.cyl([side*1.342,.227,12.257],.118,.099,.242,navy,8)
    m.cyl([side*1.342,.365,12.257],.157,.157,.081,gold,8)
  }
  lifebuoy(m.group([-1.079,.568,13.586]))
  const boat=m.animated(12).group([4.25,-1,12.65],[0,-.91,0])
  hull(boat)
  cabin(boat.powered(3.66),lit)
  rig(boat.powered(lit?3.8:0),lit)
  // The fixed line meets the tall bow cleat halfway up, leaving room for
  // the hull to bob without the line cutting through the deck.
  boat.cyl([-.498,.777,.905],.059,.063,.293,navy,7)
  boat.cyl([-.498,.923,.905],.091,.091,.055,cream,7)
  const a:Vec=[1.837,.354,12.65],b=boat.world([-.498,.777,.905])
  let prev=a
  for(let i=1;i<=6;i++){
    const t=i/6,point:Vec=[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])-.182*Math.sin(Math.PI*t),a[2]+t*(b[2]-a[2])]
    m.beam(prev,point,.027,rope,5)
    prev=point
  }
}
