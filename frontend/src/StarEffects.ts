import {planetColor} from './PlanetPalette'
import {softLight,starStage,starStages} from './StarLight'

type Beam={id:string,color:string,start:number}
type Hit={id:string,x:number,y:number,r:number}
const duration=1.68
export const stageDuration=1.6
const sizeAt=(level:number)=>level===0 ? .48 : .79+.021*Math.sqrt(level)

// The map and portrait use the same scene clock for motion and pause.
export class StarEffects{
  private level=-1
  private stage=0
  private size=sizeAt(0)
  private weights=starStages.map((_,i)=>Number(i===0))
  private transition?:{from:number[],size:number,elapsed:number}
  private mixed=new Float32Array(256*3)
  longitude=starStages[0].longitude
  gold=0
  private beams:Beam[]=[]
  private radius=0
  constructor(private ctx:CanvasRenderingContext2D){
    ctx.canvas.dataset.starLevel='0'
  }

  get spectrum(){return this.transition?this.mixed:starStages[this.stage].spectrum}

  setLevel(value:number,animate:boolean,previous?:number){
    const level=Number.isFinite(value)?Math.min(100,Math.max(0,Math.floor(value))):0
    if(level===this.level)return false
    const target=starStage(level)
    if(this.level<0){
      // On return from a lesson start at the last earned colour, without
      // changing the position of the rotating surface during the transition.
      const start=animate&&previous!==undefined?previous:level
      this.stage=starStage(start)
      this.size=sizeAt(start)
      this.weights.fill(0)[this.stage]=1
      this.longitude=starStages[this.stage].longitude
    }
    if(animate&&target!==this.stage){
      // Snapshot the current mix, including an interrupted stage change.
      this.transition={from:this.weights.slice(),size:this.size,elapsed:0}
      this.ctx.canvas.dataset.starTransition='true'
    }
    this.level=level
    this.stage=target
    if(!animate||!this.transition)this.settle()
    this.ctx.canvas.dataset.starLevel=String(level)
    return true
  }

  settle(){
    this.transition=undefined
    this.size=sizeAt(Math.max(0,this.level))
    this.weights.fill(0)[this.stage]=1
    this.gold=0
    delete this.ctx.canvas.dataset.starTransition
  }

  private advance(dt:number){
    const change=this.transition
    if(!change)return
    change.elapsed+=dt
    if(change.elapsed>=stageDuration){this.settle();return}
    const t=change.elapsed/stageDuration,k=t*t*(3-2*t)
    this.size=change.size+(sizeAt(this.level)-change.size)*k
    // Blend the small palette once per frame, before projecting the sphere.
    // The young Sun uses the original texture, weighted separately.
    this.mixed.fill(0)
    this.gold=0
    for(let i=0;i<starStages.length;i++){
      const weight=change.from[i]*(1-k)+(i===this.stage?k:0)
      this.weights[i]=weight
      if(!weight)continue
      const palette=starStages[i].spectrum
      if(!palette){this.gold=weight;continue}
      for(let j=0;j<palette.length;j++)this.mixed[j]+=palette[j]*weight
    }
  }

  emit(id:string,tone:number,time:number){
    if(this.beams.some(b=>b.id===id))return
    this.beams.push({id,color:planetColor(tone),start:time})
    this.ctx.canvas.dataset.energy=this.beams.map(b=>b.id).join(',')
  }
  clear(){
    this.beams=[]
    delete this.ctx.canvas.dataset.energy
  }

  backdrop(rings:number,dt:number){
    this.advance(dt)
    const max=rings===3?26:rings===2?32:38
    this.radius=max*this.size
    const c=this.ctx,breath=c.globalAlpha
    // This is the first layer on the cleared canvas. Add the weighted light
    // maps so neither halo masks the other or dims the middle of the fade.
    if(this.transition)c.globalCompositeOperation='lighter'
    for(let i=0;i<this.weights.length;i++){
      if(!this.weights[i])continue
      const extent=this.radius*(1+starStages[i].width)
      c.globalAlpha=breath*this.weights[i]
      c.drawImage(softLight(i),-extent,-extent,2*extent,2*extent)
    }
  }

  disc(texture:HTMLCanvasElement){
    const r=this.radius
    this.ctx.drawImage(texture,-r,-r,r*2,r*2)
  }

  // A completed task still sends its colour to the Sun. Nothing is emitted at rest.
  particles(time:number,hits:Hit[]){
    if(!this.beams.length)return
    const remaining=this.beams.filter(b=>time-b.start<duration)
    if(!remaining.length){this.clear();return}
    if(remaining.length!==this.beams.length){
      this.beams=remaining
      this.ctx.canvas.dataset.energy=remaining.map(b=>b.id).join(',')
    }
    const c=this.ctx
    c.save()
    for(const beam of remaining){
      const hit=hits.find(h=>h.id===beam.id)
      if(!hit)continue
      const distance=Math.hypot(hit.x,hit.y)
      const near=this.radius*.94,far=distance-hit.r*.65
      c.fillStyle=beam.color
      for(let i=0;i<3;i++){
        const t=((time-beam.start)/duration-.085*i)/.83
        if(t<=0||t>=1)continue
        const scale=(far+(near-far)*t*t*(3-2*t))/distance
        c.globalAlpha=Math.sin(t*Math.PI)*.85
        c.beginPath()
        c.arc(hit.x*scale,hit.y*scale,1.9-.38*i,0,Math.PI*2)
        c.fill()
      }
    }
    c.restore()
  }
}
