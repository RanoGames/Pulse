import {useLayoutEffect,useRef} from 'react'
import {usePlanetSeed} from './PlanetIdentity'
import {iconSize,terrain,paintTerrain,projectIcon} from './PlanetTerrain'

// Ocean and land colours keyed by catalogue ID. Zero is the onboarding globe.
const palette:Record<number,readonly [string,string]>={
   0:['#0093ac','#62ca69'],
   1:['#de603c','#ffc37c'], // Клиентский менеджер
   2:['#3643a6','#9e96ff'], // SQL и VBA
   3:['#008b89','#65e8a1'], // Аналитик данных
   4:['#2c78bc','#74e5ed'], // Инженер данных
   5:['#b52981','#ff96de'], // Data Science
   6:['#678c20','#d2f254'], // DevOps
   7:['#e59b20','#ffea7b'], // Headstart
   8:['#c5568d','#ffc4ac'], // HR
   9:['#a32b25','#ff8950'], // Java
  10:['#c4a900','#fdf67b'], // JavaScript
  11:['#14664a','#7fcb77'], // Младший трейдер
  12:['#244974','#68b1e6'], // Аналитик сетевой безопасности
  13:['#70213e','#ec537d'], // Pentest
  14:['#205ee1','#6fc6ff'], // Python
  15:['#03b3b0','#acf4da'], // QA
  16:['#7841d8','#e496ff'], // Дизайнер интерфейсов
  17:['#b1652e','#fdd675'], // Бизнес-аналитик
  18:['#d12bc3','#ff94bb'], // Графический дизайнер
  19:['#4583a2','#cedcee'], // Дежурная смена
  20:['#14736e','#34bfb2'], // Защита баз данных
  21:['#38267f','#8362dc'], // Кибербезопасность
  22:['#3f5666','#a2b9bc'], // Аналитик SOC
  23:['#e97887','#ffe4cd'], // Клиентский сервис
  24:['#9966c2','#f1c8ff'], // Копирайтер
  25:['#008a46','#a0e65f'], // Кредитный инспектор
  26:['#ed365a','#ffac67'], // Маркетолог
  27:['#4cab37','#d6fa9b'], // Android
  28:['#7280da','#bfd8ff'], // iOS
  29:['#b8410b','#ffa626'], // Нагрузочное тестирование
  30:['#83435d','#dd958b'], // Юридическое направление
  31:['#028fc3','#94f3ff'], // Робототехника CPU
  32:['#9640a0','#cd74ee'], // Робототехника GPU
  33:['#199873','#70ffbc'], // Робототехника
  34:['#8e8627','#e8d989'], // Ручное тестирование
  35:['#3047ce','#43e3dc'], // Системный аналитик
  36:['#966038','#ffc1a8'], // Экономика и финансы
}

export function planetTone(track?:{id:string}){
  const id=Number(track?.id)
  return Object.hasOwn(palette,id)?id:0
}

export const planetColor=(tone:number)=>palette[tone][0]
const rgb=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))
export const planetRelief=(tone:number)=>palette[tone].map(rgb)

// A bounded cache shared by the chat, map and thumbnails. Include the owner
// even when two people have the same profession on a shared device.
type Surface={field:Float32Array,texture?:Uint8ClampedArray,thumbnail?:ImageData}
const surfaces=new Map<string,Surface>()
const cacheLimit=Object.keys(palette).length*2
function surface(tone:number,seed:string):Surface{
  const key=seed+':'+tone
  const cached=surfaces.get(key)
  if(cached)return cached
  if(surfaces.size>=cacheLimit)surfaces.delete(surfaces.keys().next().value!)
  const entry={field:terrain(tone,seed)}
  surfaces.set(key,entry)
  return entry
}

export function chatTexture(tone:number,seed:string){
  const entry=surface(tone,seed)
  return entry.texture??=paintTerrain(entry.field,tone,planetRelief(tone),256)
}

// Reuse the last full-size atlas across onboarding steps and page switches.
let lastAtlas:{key:string,canvas:HTMLCanvasElement}|undefined
export function planetMap(tone:number,seed:string){
  const key=seed+':'+tone
  if(lastAtlas?.key===key)return lastAtlas.canvas
  const canvas=document.createElement('canvas')
  canvas.width=1024;canvas.height=512
  const pixels=paintTerrain(surface(tone,seed).field,tone,planetRelief(tone),canvas.width)
  canvas.getContext('2d')!.putImageData(new ImageData(pixels,canvas.width,canvas.height),0,0)
  lastAtlas={key,canvas}
  return canvas
}

export function planetIcon(tone:number,seed:string){
  const entry=surface(tone,seed)
  return entry.thumbnail??=projectIcon(chatTexture(tone,seed))
}

export function PlanetStill({tone,className,turning=false}:{tone:number,className?:string,turning?:boolean}){
  const ref=useRef<HTMLCanvasElement>(null)
  const seed=usePlanetSeed()
  useLayoutEffect(()=>{
    const canvas=ref.current!
    const paint=()=>{
      const ctx=canvas.getContext('2d')!
      ctx.putImageData(planetIcon(tone,seed),0,0)
      return ctx
    }
    // A catalogue can mount all 36 terrains in a single layout pass.
    // Keep the first screen synchronous, prepare lower rows just before scrolling to them.
    if(!turning&&canvas.closest('.gallery.hasDeskNav')&&
       canvas.closest('.pathOptions,.pathList,.rankTable,.aiOptionList')){
      const root=canvas.closest('.aiOptionList,.gMain')
      if(root){
        const area=root.getBoundingClientRect(),box=canvas.getBoundingClientRect()
        if(!box.width||box.top>area.bottom+120||box.bottom<area.top-120){
          const pending=new IntersectionObserver(entries=>{
            if(!entries[entries.length-1].isIntersecting||!canvas.isConnected)return
            pending.disconnect()
            paint()
          },{root,rootMargin:'120px 0px'})
          pending.observe(canvas)
          return ()=>{pending.disconnect();pending.takeRecords()}
        }
      }
    }
    const ctx=paint()
    if(!turning)return
    // The three podium globes share the icon projector. Never draw into the
    // cached still used by the map, chat and profile.
    const texture=chatTexture(tone,seed),image=ctx.createImageData(iconSize,iconSize)
    const quiet=matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)')
    let frame=0,last=0,offset=0,visible=false
    function tick(now:number){
      if(now-last>=62){
        offset=(offset+Math.min(110,now-last)*.004)%256
        last=now
        ctx.putImageData(projectIcon(texture,offset,image),0,0)
      }
      frame=requestAnimationFrame(tick)
    }
    function schedule(){
      cancelAnimationFrame(frame)
      if(!visible||quiet.matches||document.hidden)return
      last=performance.now()
      frame=requestAnimationFrame(tick)
    }
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule()})
    observer.observe(canvas)
    quiet.addEventListener('change',schedule)
    document.addEventListener('visibilitychange',schedule)
    return ()=>{
      observer.disconnect()
      cancelAnimationFrame(frame)
      quiet.removeEventListener('change',schedule)
      document.removeEventListener('visibilitychange',schedule)
    }
  },[tone,seed,turning])
  return <canvas ref={ref} className={className} width={iconSize} height={iconSize} aria-hidden="true"
    style={{background:'radial-gradient(circle at 30% 25%, '+palette[tone][1]+', '+planetColor(tone)+' 65%, #163349)'}}/>
}
