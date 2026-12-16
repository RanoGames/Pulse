import type {Builder,Vec} from './CityMesh'

const ink='#203958',steel='#4e7494',ivory='#fff1cc'
const styles=[
  {shell:'#fff4db',stripe:'#ff5948',wall:'#ffd18b',roof:'#187f91',edge:'#6ae2cf',light:'!#ffdb8d'},
  {shell:'#d8f8ff',stripe:'#3389ff',wall:'#a0e9dd',roof:'#965487',edge:'#ffae64',light:'!#80ffee'}
]
type Style=typeof styles[number]

// Draw a continuous silhouette, turning the top lip inward so the opening
// stays hollow when the camera moves above the roof.
function tower(m:Builder,height:number,style:Style,lit:boolean){
  const {shell,stripe,edge}=style
  const sides=16,turn=2*Math.PI/sides
  const ring=(y:number,r:number):Vec[]=>Array.from({length:sides},(_,i)=>
    [r*Math.cos(i*turn),y,r*Math.sin(i*turn)])
  let lower=ring(.18,1.96)
  function band(y:number,r:number,color:string){
    const upper=ring(y,r)
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides
      m.quad(lower[i],upper[i],upper[j],lower[j],color)
    }
    lower=upper
  }
  band(.42,1.96,steel)
  band(.51,1.85,edge)
  band(.74,1.79,ink)
  band(.81,1.77,lit?style.light:steel)
  band(height*.23,1.52,shell)
  band(height*.32,1.31,stripe)
  band(height*.42,1.14,shell)
  band(height*.55,1.01,shell)
  band(height*.68,.96,shell)
  band(height*.76,.97,stripe)
  band(height*.84,1.01,shell)
  band(height*.92,1.09,stripe)
  band(height-.21,1.16,shell)
  band(height-.17,1.23,steel)
  band(height-.04,1.23,stripe)
  band(height,1.17,ivory)
  band(height,.96,ivory)
  band(height-.18,.93,steel)
  band(height-.72,.84,ink)
  for(let i=0;i<sides;i++)m.tri([0,height-.72,0],lower[(i+1)%sides],lower[i],'#101f3c')

  for(let i=0;i<3;i++){
    const a=2*Math.PI*i/3+.26,x=1.07*Math.cos(a),z=1.07*Math.sin(a)
    m.cyl([x,height+.058,z],.104,.087,.13,ink,6)
    m.ball([x,height+.17,z],[.116,.132,.116],lit?'!#ff7452':'#bc4558',6)
  }
}

function lightning(m:Builder,lit:boolean){
  const face=m.group([0,2.42,2.64],[-.22,0,0])
  const disk=face.group([0,0,0],[Math.PI/2,0,0])
  disk.cyl([0,0,0],1.02,1.02,.20,ink,16)
  disk.cyl([0,.135,0],1.02,.95,.08,lit?'!#80ffee':ivory,16)
  disk.cyl([0,.181,0],.842,.842,.04,'#215080',16)
  const points:Vec[]=[
    [-.06,.66,.29],[-.48,-.09,.29],[-.05,-.09,.29],[-.24,-.69,.29],
    [.48,.12,.29],[.065,.12,.29],[.4,.66,.29]
  ]
  const [a,b,c,d,e,f,g]=points
  const gold=lit?'!#ffdd4b':'#ffb039'
  face.quad(a,b,c,f,gold)
  face.tri(a,f,g,gold)
  face.quad(c,d,e,f,gold)
  for(let i=0;i<points.length;i++){
    const p=points[i],q=points[(i+1)%points.length]
    face.quad(p,[p[0],p[1],.19],[q[0],q[1],.19],q,'#e4732e')
  }
}

export function powerPlant(m:Builder,variant:number,lit:boolean):void{
  const style=styles[variant===1?1:0]
  const {wall,roof,edge}=style
  const glass=lit?style.light:'#2b4d70'
  m.box([0,.1,0],[9.36,.2,6.12],'#91abc1',.08)
  tower(m.group([-2.25,0,-1.05]),6.42,style,lit)
  tower(m.group([2.25,0,-1.05]),5.94,style,lit)

  // Stepped entrance hall with a wraparound band of glazed bays.
  m.box([0,1.02,1.62],[8.04,1.7,1.62],wall,.11)
  m.box([0,.36,1.62],[8.14,.33,1.74],steel,.06)
  m.box([0,1.89,1.62],[8.34,.26,1.88],roof,.08)
  m.box([0,2.04,1.62],[8.07,.085,1.69],edge)
  for(const s of [-1,1]){
    m.box([s*2.67,1.13,2.43],[2.28,1.03,.095],ink)
    for(let i=0;i<4;i++)m.box([s*(1.85+i*.55),1.145,2.49],[.405,.80,.04],glass)
    m.box([s*2.67,.62,2.48],[2.39,.11,.21],ivory)
    m.box([s*4.02,1.13,1.62],[.1,1.03,1.28],ink)
    for(const z of [1.32,1.92])m.box([s*4.084,1.145,z],[.035,.80,.48],glass)
    m.box([s*2.67,2.15,1.62],[1.97,.16,.89],ink,.06)
    for(const dx of [-.61,0,.61])m.box([s*2.67+dx,2.239,1.62],[.49,.045,.69],steel)
  }
  m.box([0,1.57,1.65],[2.72,2.78,1.97],wall,.16)
  m.box([0,2.96,1.65],[2.86,.24,2.1],roof,.08)
  m.box([0,3.10,1.65],[2.47,.1,1.79],edge,.04)
  m.box([0,.82,2.64],[1.49,1.27,.1],ink)
  for(const s of [-1,1]){
    m.box([s*.334,.81,2.712],[.58,1.02,.06],glass)
    m.box([s*1.12,1.53,2.638],[.14,2.51,.10],ivory)
  }
  m.box([0,1.46,2.76],[1.86,.15,.57],roof,.06)
  m.box([0,.235,2.82],[1.86,.16,.61],ivory,.046)
  lightning(m,lit)
}
