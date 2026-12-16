import type {Builder} from '../CityMesh'
import {artsScene,artsMotion} from './ArtsScene'
import {dataScene,dataMotion} from './DataScene'
import {techScene,techMotion} from './TechScene'
import {opsScene,opsMotion} from './OpsScene'
import {activity,routes} from './Routes'
import {arts} from './Arts'
import {data} from './Data'
import {tech} from './Tech'

const studio=(id:number)=>arts[id]?artsScene:data[id]?dataScene:tech[id]?techScene:opsScene
const gold='!#ffcf70',sea='!#67ffdc',ink='#213857',slate='#516383'

// Buildings share a pavement with their street. The setback keeps the
// entrance clear while the two side strips meet neighbouring gardens.
export function cityLot(g:Builder,id:number,site:number,n:number,sketch?:string){
  const local=routes[id].stops.slice(0,n).split(String(site)).length-1
  const area=(id+2*site)%3
  const plaza=['#909aad','#98afb5','#ad9887','#789694'][(site+id)%4]
  g.box([0,-.7,-.07],[11.16,1.34,7.06],'#4c6875')
  g.box([0,-.063,-.43],[11.17,.126,6.34],plaza)
  g.box([0,-.06,3.04],[11.17,.12,.87],'#b4bdce')
  g.box([0,-.1,3.53],[11.17,.2,.13],'#eee1c6')
  for(const s of [-1,1]){
    const x=s*5.26
    if(area===1||s<0){
      g.box([x,.16,-1.23],[.5,.32,4.35],ink)
      g.box([x,.41,-1.23],[.52,.38,4.27],'#37a571',.12)
    }else{
      for(const z of [-2.57,-.25]){
        g.cyl([x,.296,z],.254,.34,.58,'#b76d57',7)
        g.cyl([x,1.03,z],.084,.062,1.09,'#895248',6)
        g.ball([x,1.77,z],[.62,.82,.59],area===2?'#ff8b79':'#319870',7)
        g.ball([x-.21,1.52,z+.25],[.47,.53,.42],area===2?'#ffbc87':'#65c486',6)
      }
    }
    g.cyl([x,1.02,2.38],.061,.04,2,ink,6)
    g.cyl([x,2.03,2.38],.2,.22,.21,local>0?gold:'#7392b0',8)
    g.cyl([x,2.18,2.38],.25,.04,.16,ink,8)
    for(let i=0;i<3;i++)g.box([s*(3.92-.42*i),.015,3.04],[.18,.03,.69],local>i?sea:'#8795ad')
  }
  if(site!==0){activity(id)(g,id,site,n);return}
  studio(id)(g,id,n,sketch)
  if(sketch&&id!==3&&id!==10){
    const rows=sketch.split('/'),cols=rows[0].length
    const tile=Math.min(.57,3.8/cols,2.52/rows.length)
    const board=g.group([0,2.37,1.66],[-.65,.14,0])
    board.box([0,0,0],[cols*tile+.29,rows.length*tile+.29,.11],ink,.049)
    for(const s of [-1,1])board.box([s*(cols*tile+.14)/2,0,.068],[.028,rows.length*tile,.02],sea)
    rows.forEach((row,j)=>Array.from(row,(bit,i)=>{
      board.box([(i-(cols-1)/2)*tile,((rows.length-1)/2-j)*tile,.077],
        [tile*.88,tile*.88,.055],bit==='0'?slate:id===18?'!#ff885f':gold)
    }))
  }
}
export function cityLife(g:Builder,id:number,site:number,n:number,t:number){
  if(site!==0){activity(id)(g,id,site,n,t);return}
  const show=arts[id]?artsMotion:data[id]?dataMotion:tech[id]?techMotion:opsMotion
  show(g,id,n,t)
  // A burst of confetti at the final venue.
  if(n===10)for(let i=0;i<20;i++){
    const k=(t*.46+i*.423)%1
    const a=5*i+t*.7
    g.group([(i%2?1:-1)*5.35+.37*Math.sin(a),.6+3.2*k,-2.8+.56*Math.cos(a)],[a,a,0])
      .box([0,0,0],[.072,.125,.044],i%3?sea:gold)
  }
}
