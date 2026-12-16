import type {Builder,Vec} from './CityMesh'

type Kind='school'|'college'|'university'|'kindergarten'
const pi=Math.PI
const cream='#fff1cd',sand='#e9b879',gold='#ffb73f',coral='#f06048'
const ink='#29476c',lagoon='#217e87',mint='#44c6a5'

// Work in the same local coordinates on each façade, with +Z facing out.
function wall(m:Builder,yaw:number,offset:number){
  return m.group([Math.sin(yaw)*offset,0,Math.cos(yaw)*offset],[0,yaw,0])
}
function roundel(m:Builder,x:number,y:number,z:number,r:number,color:string){
  m.group([x,y,z],[pi/2,0,0]).cyl([0,0,0],r,r,.07,color,12)
}
function pane(m:Builder,x:number,y:number,z:number,w:number,h:number,color:string){
  const a=x-w/2,b=x+w/2,l=y-h/2,t=y+h/2
  m.quad([a,l,z],[b,l,z],[b,t,z],[a,t,z],color)
}
function windows(m:Builder,x:number,y:number,w:number,h:number,glass:string,count=1,frame=cream){
  m.box([x,y,.024],[w,h,.08],frame)
  pane(m,x,y,.075,w-.14,h-.14,glass)
  for(let i=1;i<count;i++)m.box([x+w*(i/count-.5),y,.08],[.073,h,.05],frame)
}
function entrance(m:Builder,w:number,glass:string,color:string){
  m.box([0,.813,.039],[w+.19,1.37,.13],cream,.04)
  m.box([0,.784,.105],[w,1.274,.082],color,.02)
  for(const s of [-1,1])pane(m,s*w*.247,.966,.157,w*.368,.637,glass)
  m.box([0,.787,.154],[.048,1.254,.041],gold)
}

// Full-depth pitched roof with solid eaves. Both gables are visible from orbit.
function gable(m:Builder,w:number,d:number,eave:number,rise:number,face:string,roof:string,ridge:string){
  const run=w/2+.11
  for(const s of [-1,1]){
    const end=wall(m,s>0?0:pi,d/2)
    end.tri([-w/2,eave-.024,0],[w/2,eave-.024,0],[0,eave+rise-.036,0],face)
    const slope=m.group([s*run/2,eave+rise/2,0],[0,0,-s*Math.atan2(rise,run)])
    slope.box([0,0,0],[Math.hypot(run,rise)+.016,.181,d+.227],roof,.031)
  }
  m.box([0,eave+rise+.045,0],[.202,.146,d+.256],ridge,.029)
}

function school(m:Builder,glass:string){
  const brick='#de755a',roof='#ad4346'
  const main=m.group([0,0,-.21])
  main.box([0,.138,0],[6.06,.276,3.396],'#a55647',.055)
  main.box([0,1.469,0],[5.94,2.526,3.26],brick,.035)
  for(const y of [1.476,2.66])main.box([0,y,0],[6.05,.146,3.36],cream)
  gable(main.group([0,0,0],[0,pi/2,0]),3.26,5.94,2.729,.784,brick,roof,coral)
  const front=wall(main,0,1.63),back=wall(main,pi,1.63)
  for(const y of [.873,2.071]){
    for(const x of [-2.406,-1.401,1.401,2.406])windows(front,x,y,.736,.801,glass,2)
    for(const x of [-2.24,-1.12,0,1.12,2.24])windows(back,x,y,.83,.793,glass)
  }
  for(const s of [-1,1]){
    const end=wall(main,s*pi/2,2.97)
    for(const y of [.873,2.071])for(const x of [-.709,.709])windows(end,x,y,.858,.8,glass)
    roundel(end,0,2.957,.014,.156,cream)
    roundel(end,0,2.957,.063,.104,ink)
    main.box([s*2.35,3.227,-.988],[.43,.816,.477],brick,.027)
    main.box([s*2.35,3.646,-.988],[.513,.135,.563],sand,.026)
  }

  // The school clock is set into its own projecting cross-gable.
  const tower=m.group([0,0,1.08])
  tower.box([0,1.516,0],[1.68,3.032,1.16],sand,.037)
  gable(tower,1.68,1.16,3.018,.895,sand,coral,'#ff994a')
  const porch=wall(tower,0,.58)
  entrance(porch,1.072,glass,lagoon)
  porch.box([0,.086,.173],[1.851,.172,.405],cream,.035)
  porch.box([0,1.568,.136],[1.819,.142,.449],ink,.031)
  for(const s of [-1,1])porch.box([s*.731,.864,.152],[.123,1.384,.24],cream)
  roundel(porch,0,2.619,.037,.507,ink)
  roundel(porch,0,2.619,.099,.411,cream)
  const hub:Vec=[0,2.619,.158]
  porch.beam(hub,[-.195,2.766,.158],.043,ink)
  porch.beam(hub,[.232,2.86,.158],.036,ink)
  porch.ball(hub,[.066,.066,.049],coral,6)
}

function telescope(m:Builder){
  const pivot:Vec=[0,.594,0]
  for(let i=0;i<3;i++){
    const a=2*pi*i/3
    m.beam([.444*Math.cos(a),0,.444*Math.sin(a)],pivot,.057,ink)
  }
  const barrel=m.group(pivot,[0,0,-1.147])
  barrel.cyl([0,.084,0],.193,.226,1.249,cream,10)
  barrel.cyl([0,0,0],.221,.221,.199,coral,10)
  barrel.cyl([0,.715,0],.264,.264,.17,ink,10)
  barrel.cyl([0,.804,0],.198,.198,.021,'#6acbdf',10)
  barrel.cyl([0,-.545,0],.218,.218,.122,lagoon,10)
  barrel.cyl([0,-.719,0],.088,.088,.238,ink,8)
}

function college(m:Builder,glass:string){
  const main=m.group([0,0,-.232])
  main.box([0,.12,0],[6.091,.24,3.43],ink,.042)
  main.box([0,1.421,0],[5.99,2.449,3.337],'#f4af63',.047)
  main.box([0,1.411,0],[6.119,.126,3.437],cream)
  main.box([0,2.665,0],[6.267,.236,3.571],ink,.052)
  main.box([0,2.78,0],[6.19,.114,3.473],'#91abc1',.025)
  for(const y of [.834,2.019]){
    windows(wall(main,0,1.6685),1.017,y,3.37,.845,glass,5,ink)
    windows(wall(main,pi,1.6685),0,y,5.374,.845,glass,7,ink)
    for(const s of [-1,1])windows(wall(main,s*pi/2,2.995),0,y,2.657,.845,glass,3,ink)
  }
  // A glazed stairwell and an off-centre canopy break up the long classroom wing.
  const stair=m.group([-1.814,0,1.142])
  stair.box([0,1.646,0],[1.824,3.292,1.05],lagoon,.069)
  stair.box([0,3.297,0],[2.001,.186,1.205],mint,.044)
  const entry=wall(stair,0,.525)
  windows(entry,0,2.408,1.416,1.266,glass,3)
  entry.box([0,2.46,.079],[1.403,.062,.047],cream)
  entrance(entry,1.188,glass,ink)
  entry.box([0,.086,.167],[1.96,.172,.395],cream,.036)
  entry.box([0,1.572,.14],[2.027,.158,.475],gold,.034)
  for(const s of [-1,1])entry.cyl([s*.844,.829,.236],.064,.06,1.36,ink,6)
  telescope(main.group([-1.53,2.835,-.527],[0,.32,0]))
  for(const x of [.33,1.93]){
    const rack=main.group([x,2.99,-.036],[.182,0,0])
    rack.box([0,0,0],[1.287,.127,2.168],cream,.024)
    for(const u of [-.295,.295])for(const v of [-.664,0,.664]){
      rack.box([u,.071,v],[.544,.047,.618],'#315997')
    }
    main.box([x,2.978,-.845],[1.142,.291,.122],ink)
  }
}

function kindergarten(m:Builder,glass:string){
  const paint=['#ff8561','#ffcf54','#69d9bb']
  const roofs=['#e14c65','#3984ce','#129785']
  m.box([0,.109,-.073],[5.124,.218,3.159],sand,.052)
  for(let i=0;i<3;i++){
    const middle=i===1
    const wing=m.group([(i-1)*1.68,0,middle?-.081:-.177])
    const w=middle?1.816:1.602,d=middle?3.336:2.931
    const eave=middle?1.634:1.472
    wing.box([0,eave/2,0],[w,eave,d],paint[i],.047)
    wing.box([0,eave-.051,0],[w+.065,.129,d+.09],cream)
    gable(wing,w,d,eave,middle?1.011:.76,paint[i],roofs[i],cream)
    const front=wall(wing,0,d/2),back=wall(wing,pi,d/2)
    windows(back,0,.834,1.025,.863,glass,2)
    roundel(back,0,eave+.233,.021,.181,cream)
    roundel(back,0,eave+.233,.067,.117,glass)
    if(middle){
      entrance(front,1.071,glass,coral)
      front.box([0,.086,.123],[1.407,.172,.336],cream,.032)
      roundel(front,0,2.035,.051,.205,'#ff8634')
      roundel(front,0,2.035,.097,.153,'#ffea53')
      for(let j=0;j<8;j++){
        const ray=front.group([0,2.035,.085],[0,0,j*pi/4])
        ray.box([0,.304,0],[.069,.133,.066],'#ff8634',.021)
      }
    }else{
      windows(front,0,.847,1.026,.884,glass,2)
      roundel(front,0,1.694,.021,.181,cream)
      roundel(front,0,1.694,.067,.117,glass)
      const end=wall(wing,(i-1)*pi/2,w/2)
      for(const x of [-.663,.663])windows(end,x,.842,.932,.871,glass,2)
      const fence=m.group([(i-1)*1.681,0,1.754])
      fence.box([0,.237,0],[1.524,.092,.091],cream)
      for(let j=0;j<5;j++){
        const h=j%2?.403:.523
        fence.box([(j-2)*.34,h/2,.055],[.255,h,.123],[coral,gold,lagoon,cream,mint][j],.05)
      }
    }
  }
}

function university(m:Builder,glass:string){
  const main=m.group([0,0,-.5])
  main.box([0,.162,0],[8.216,.324,3.92],sand,.047)
  main.box([0,1.598,0],[8,2.718,3.72],'#ffc981',.04)
  main.box([0,1.63,0],[8.127,.158,3.788],cream)
  main.box([0,2.952,0],[8.25,.214,3.922],cream)
  main.box([0,3.104,0],[8.374,.189,3.996],lagoon,.048)
  const front=wall(main,0,1.86),back=wall(main,pi,1.86)
  for(const y of [.953,2.264]){
    for(const x of [-3.367,-2.324,2.324,3.367])windows(front,x,y,.701,.951,glass)
    for(const x of [-3.165,-1.582,0,1.582,3.165])windows(back,x,y,.941,.951,glass)
    for(const s of [-1,1])for(const x of [-.83,.83])windows(wall(main,s*pi/2,4),x,y,.968,.948,glass)
  }

  // Broad steps and a four-column portico with an inset tympanum.
  for(let i=0;i<3;i++)m.box([0,.074+i*.148,1.888],[3.752-i*.18,.148,1.278-i*.16],i===1?sand:cream)
  front.box([0,1.211,.082],[1.27,1.582,.151],ink)
  roundel(front,0,1.971,.034,.637,ink)
  roundel(front,0,1.971,.098,.508,glass)
  for(const s of [-1,1])pane(front,s*.303,1.46,.171,.419,.721,glass)
  front.box([0,1.197,.179],[.059,1.546,.067],gold)
  for(const x of [-1.4,-.468,.468,1.4]){
    m.box([x,.53,2.074],[.438,.191,.441],sand,.026)
    m.cyl([x,1.67,2.074],.166,.134,2.127,cream,9)
    m.box([x,2.79,2.074],[.422,.183,.431],cream,.026)
  }
  const crown=m.group([0,0,1.788])
  crown.box([0,2.999,0],[3.627,.274,1.28],cream,.025)
  gable(crown,3.36,1.172,3.129,.714,cream,lagoon,gold)
  roundel(crown,0,3.376,.606,.195,gold)

  const rotunda=m.group([0,0,-.41])
  rotunda.cyl([0,3.247,0],1.389,1.322,.194,sand,12)
  rotunda.cyl([0,3.533,0],1.246,1.246,.427,cream,12)
  for(let i=0;i<12;i++){
    const frame=wall(rotunda,(i+.5)*pi/6,1.211)
    pane(frame,0,3.542,0,.311,.237,glass)
  }
  rotunda.cyl([0,3.781,0],1.323,1.302,.122,gold,12)
  rotunda.ball([0,3.82,0],[1.213,1.093,1.213],mint,16)
  rotunda.cyl([0,4.994,0],.182,.103,.273,lagoon,8)
  rotunda.ball([0,5.197,0],[.135,.145,.135],gold)
}

export function education(m:Builder,kind:Kind,lit:boolean):void{
  const build={school,college,university,kindergarten}
  build[kind](m,lit?'!#ffdb8d':'#254769')
}
