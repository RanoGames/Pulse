// Colour the rotating surface and its soft light from the same stage as the progress card.
function palette(...colors:number[]){
  const table=new Uint8ClampedArray(256*3)
  for(let i=0;i<256;i++){
    const t=i*(colors.length-1)/255,k=Math.min(colors.length-2,Math.floor(t))
    for(let j=0;j<3;j++){
      const shift=16-j*8
      table[i*3+j]=((colors[k]>>shift)&255)*(1-t+k)+((colors[k+1]>>shift)&255)*(t-k)
    }
  }
  return table
}

export const starStages=[
  {level:0,title:'Протозвезда',longitude:117,accent:'#ffb49e',glow:'#ff6e54',width:.69,
    spectrum:palette(0xda4c45,0xf36555,0xff8167,0xff9975,0xffb98e,0xffd5ab,0xffebce)},
  // Keep the familiar golden Sun from the chat screen.
  {level:1,title:'Молодая звезда',longitude:0,accent:'#ffde88',glow:'#ffab19',width:.75,
    spectrum:undefined},
  {level:11,title:'Изумрудная звезда',longitude:35,accent:'#89f8cf',glow:'#10d69a',width:.84,
    spectrum:palette(0x009977,0x04bf8c,0x21dba0,0x57efba,0x8bfad1,0xb6ffe4,0xe4fff0)},
  {level:26,title:'Лазурная звезда',longitude:210,accent:'#91e5ff',glow:'#2996ff',width:.93,
    spectrum:palette(0x1d63d6,0x248bf0,0x31aaff,0x53caff,0x87e5ff,0xb1f4ff,0xe2fcff)},
  {level:51,title:'Аметистовая звезда',longitude:165,accent:'#debaff',glow:'#a562ff',width:1.04,
    spectrum:palette(0x7244ce,0x9357ef,0xaa74fe,0xc594ff,0xdbb5ff,0xeed4ff,0xffefff)},
  {level:100,title:'Сверхзвезда',longitude:75,accent:'#e2fbff',glow:'#78acff',width:1.22,
    spectrum:palette(0x83a9f6,0x9cccff,0xc2e8ff,0xe0f7ff,0xf4fcff,0xfffdfb,0xfff6ed)}
]

export function starStage(level:number){
  let i=0
  while(i+1<starStages.length&&level>=starStages[i+1].level)i++
  return i
}

// One cached radial falloff per colour. The inner edge is hidden under the sphere.
const glows=new Map<number,HTMLCanvasElement>()
export function softLight(stage:number){
  const cached=glows.get(stage)
  if(cached)return cached
  const {accent,glow}=starStages[stage]
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=320
  const ctx=canvas.getContext('2d')!
  const gradient=ctx.createRadialGradient(160,160,71,160,160,160)
  gradient.addColorStop(0,accent+'f0')
  gradient.addColorStop(.075,accent+'b0')
  gradient.addColorStop(.23,glow+'70')
  gradient.addColorStop(.46,glow+'36')
  gradient.addColorStop(.73,glow+'0e')
  gradient.addColorStop(1,glow+'00')
  ctx.fillStyle=gradient
  ctx.fillRect(0,0,320,320)
  glows.set(stage,canvas)
  return canvas
}
