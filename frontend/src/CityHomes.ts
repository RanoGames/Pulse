import type {Builder,Vec} from './CityMesh'

const pi=Math.PI
const ivory='#fff3d4',wood='#754142',brass='#ffb946'
const styles=[
  {wall:'#ffe3ae',base:'#cd8761',roof:'#f26351',edge:'#ad4145',ridge:'#ff9562',door:'#20868a'},
  {wall:'#ffbd99',base:'#c17052',roof:'#4886d4',edge:'#315794',ridge:'#85bcf0',door:'#a64345'},
  {wall:'#ffdc83',base:'#dd8761',roof:'#38c1a0',edge:'#227d7d',ridge:'#8de5bc',door:'#156d74'}
]
type Style=typeof styles[number]
const pane=(lit:boolean)=>lit?'!#ffcf74':'#28537a'

// Each façade has its own local frame with Z pointing out of the wall.
function facade(m:Builder,yaw:number,distance:number){
  return m.group([distance*Math.sin(yaw),0,distance*Math.cos(yaw)],[0,yaw,0])
}
function disc(m:Builder,x:number,y:number,z:number,r:number,depth:number,color:string){
  m.group([x,y,z],[pi/2,0,0]).cyl([0,0,0],r,r,depth,color,12)
}
function windowBox(m:Builder,x:number,w:number,lit:boolean,sill=true){
  m.box([x,1.03,.034],[w,.88,.09],ivory)
  m.box([x,1.03,.083],[w-.14,.73,.045],pane(lit))
  m.box([x,1.03,.115],[.06,.76,.035],ivory)
  if(sill)m.box([x,.585,.09],[w+.12,.09,.22],ivory)
}
function flowers(m:Builder,x:number,w:number){
  m.box([x,.505,.15],[w,.21,.28],'#aa5446',.035)
  for(let i=-1;i<=1;i++){
    const u=x+i*w*.31
    m.ball([u,.635,.21],[w*.215,.115,.15],'#359a59',6)
    m.ball([u,.719,.255],[.08,.085,.075],i?'#ff6469':'#ffce46',5)
  }
}
function door(m:Builder,x:number,style:Style,lit:boolean){
  m.box([x,.8,.07],[.86,1.43,.16],ivory,.055)
  m.box([x,.77,.15],[.69,1.32,.08],style.door,.025)
  m.box([x,1.145,.197],[.43,.34,.036],pane(lit))
  m.ball([x+.224,.68,.216],[.055,.055,.055],brass,6)
  m.box([x,.085,.21],[1,.17,.48],'#efc697',.036)
}

// The two roof boards meet along the local Z axis. Their darker undersides
// form a continuous fascia, also visible on the overhang at either gable.
function pitchedRoof(m:Builder,style:Style,span:number,depth:number,eave:number,rise:number){
  const run=span/2+.21,len=Math.hypot(run,rise),slope=Math.atan2(rise,run)
  for(const side of [-1,1]){
    const end=facade(m,side===1?0:pi,depth/2)
    end.tri([-span/2,eave-.035,0],[span/2,eave-.035,0],[0,eave+rise-.04,0],style.wall)
    const board=m.group([side*run/2,eave+rise/2,0],[0,0,-side*slope])
    board.box([0,-.068,0],[len+.025,.154,depth+.34],style.edge)
    board.box([0,.045,0],[len+.036,.123,depth+.37],style.roof,.035)
  }
  m.box([0,eave+rise+.068,0],[.22,.19,depth+.41],style.ridge,.05)
}

// A slim brick chimney and small round attic windows give the house a
// recognisable silhouette on the opposite side of the orbit too.
function cottageRoof(m:Builder,style:Style,span:number,depth:number,lit:boolean){
  pitchedRoof(m,style,span,depth,1.82,1.11)
  for(const side of [-1,1]){
    const end=facade(m,side===1?0:pi,depth/2)
    disc(end,0,2.14,.033,.237,.10,ivory)
    disc(end,0,2.14,.086,.164,.037,pane(lit))
    const run=span/2+.21,len=Math.hypot(run,1.11)
    const panel=m.group([side*run/2,2.375,0],[0,0,-side*Math.atan2(1.11,run)])
    for(const z of [-depth*.31,0,depth*.31]){
      panel.box([0,.11,z],[len-.11,.048,.069],style.ridge)
    }
  }
  const x=span*.296,z=-depth*.19
  m.box([x,2.526,z],[.36,1.03,.37],'#cd6651',.022)
  m.box([x,3.051,z],[.47,.16,.48],'#ffb37d',.03)
  m.box([x,3.135,z],[.28,.018,.29],wood)
}

function shop(m:Builder,style:Style,lit:boolean,accent:string){
  door(m,-.91,style,lit)
  windowBox(m,.505,1.49,lit)
  m.box([.505,.994,.12],[1.35,.065,.044],ivory)
  // Seven fabric strips and their hanging valance form one sloped canopy.
  const awning=m.group([0,1.59,.204],[.36,0,0])
  for(let i=-3;i<=3;i++){
    const fabric=i%2?accent:'#fff4d8'
    awning.box([i*.41,0,0],[.41,.10,.55],fabric)
    m.box([i*.41,1.435,.455],[.41,.194,.095],fabric)
  }
  m.box([.505,.448,.17],[1.47,.22,.33],wood)
  for(let i=0;i<5;i++){
    m.ball([.005+i*.25,.597,.233],[.127,.124,.116],['#ffb940','#a8d83a','#ec5940'][i%3],6)
  }
}

export function cottage(m:Builder,variant:number,lit:boolean,store=0):void{
  const kind=((variant%3)+3)%3
  const style=kind===2?styles[[2,1,0,2][store]]:styles[kind]
  m.box([0,.127,0],[3.14,.254,2.60],style.base,.058)
  m.box([0,1.01,0],[3.04,1.63,2.5],style.wall,.05)
  m.box([0,1.76,0],[3.12,.126,2.58],ivory)
  const front=facade(m,0,1.25)
  if(kind===1){
    cottageRoof(m.group([0,0,0],[0,pi/2,0]),style,2.5,3.04,lit)
    door(front,.899,style,lit)
    windowBox(front,-.526,1.378,lit)
    flowers(front,-.526,1.385)
    for(const x of [.397,1.401])front.cyl([x,.825,.292],.063,.061,1.49,ivory,6)
    front.group([.899,1.597,.192],[.283,0,0]).box([0,0,0],[1.243,.141,.56],style.roof,.036)
  }else{
    cottageRoof(m,style,3.04,2.5,lit)
    if(kind===2)shop(front,style,lit,['#f05047','#429ffc','#ffa538','#db4987'][store])
    else{
      door(front,0,style,lit)
      for(const side of [-1,1]){
        windowBox(front,side*.971,.683,lit)
        flowers(front,side*.971,.687)
        front.box([side*1.381,1.063,.053],[.131,.819,.088],style.door)
      }
    }
  }
  const rear=facade(m,pi,1.25)
  for(const x of [-.746,.746])windowBox(rear,x,.79,lit)
  for(const side of [-1,1]){
    const wall=facade(m,side*pi/2,1.52)
    for(const x of [-.592,.592])windowBox(wall,x,.665,lit)
  }
}

function clock(m:Builder,lit:boolean){
  disc(m,0,3.237,.03,.454,.105,'#1c5168')
  disc(m,0,3.237,.089,.37,.036,lit?'!#fff0ba':'#fff4cf')
  const hub:Vec=[0,3.237,.126]
  m.beam(hub,[-.17,3.37,.126],.037,'#263957')
  m.beam(hub,[.19,3.445,.126],.032,'#263957')
}

export function townHall(m:Builder,lit:boolean):void{
  const stone='#ffdc9c',turquoise='#187d83'
  m.box([0,.124,0],[3.93,.248,2.718],'#c07b5a',.046)
  m.box([0,1.066,0],[3.76,1.71,2.55],stone,.04)
  m.box([0,1.837,0],[3.86,.152,2.62],ivory)
  pitchedRoof(m.group([0,0,0],[0,pi/2,0]),{...styles[0],wall:stone},2.55,3.76,1.91,.775)
  const front=facade(m,0,1.275),rear=facade(m,pi,1.275)
  for(const side of [-1,1]){
    windowBox(front,side*1.285,.686,lit)
    windowBox(facade(m,side*pi/2,1.88),0,1.172,lit)
    front.box([side*.671,.98,.158],[.172,1.67,.334],ivory,.023)
  }
  for(const x of [-1.235,0,1.235])windowBox(rear,x,.746,lit,false)
  front.box([0,.084,.257],[1.82,.168,.616],'#dfae7f',.041)
  front.box([0,.19,.207],[1.56,.171,.465],ivory,.022)
  disc(front,0,1.172,.057,.551,.19,ivory)
  disc(front,0,1.172,.166,.437,.056,pane(lit))
  front.box([0,.728,.094],[1.1,.95,.227],ivory)
  front.box([0,.728,.193],[.88,.937,.107],turquoise)
  front.box([0,.728,.247],[.047,.931,.036],brass)
  front.box([0,1.809,.148],[1.763,.184,.491],ivory,.034)

  // The four faces of the clock stay legible from any street.
  const tower=m.group([0,0,.49])
  tower.box([0,2.795,0],[1.325,1.785,1.325],ivory,.048)
  tower.box([0,2.733,0],[1.48,.117,1.48],brass,.025)
  tower.box([0,3.753,0],[1.66,.19,1.66],turquoise,.035)
  for(let side=0;side<4;side++){
    const wall=facade(tower,side*pi/2,.6625)
    clock(wall,lit)
    const roof=tower.group([0,0,0],[0,side*pi/2,0])
    roof.quad([-.815,3.84,.815],[.815,3.84,.815],[.136,4.553,.136],[-.136,4.553,.136],'#32b39b')
  }
  tower.box([0,4.544,0],[.315,.085,.315],brass,.012)
  tower.cyl([0,4.846,0],.035,.035,.61,wood,6)
  tower.ball([0,4.551,0],[.164,.144,.164],brass)
  tower.ball([0,5.156,0],[.06,.06,.06],brass)
  tower.quad([0,4.767,0],[.38,4.729,.10],[.38,5.044,.10],[0,5.096,0],'#f04c43')
  tower.tri([.38,4.729,.10],[.836,4.878,-.038],[.38,5.044,.10],'#ff6a46')
}
