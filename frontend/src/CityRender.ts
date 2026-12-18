import {stride,type Vec} from './CityMesh'
import {lampPosts,type TownState} from './CityTown'
import {planetRelief} from './PlanetPalette'
import type {Ride} from './CityRide'

// Keep the original blue lighting in Aurora. Other planets share the
// globe's two pigments; light sources and signage keep their own colours.
function nightPalette(tone:number){
  const [water,soil]=planetRelief(tone)
  const sea=water.map(c=>c/Math.max(...water))
  const ground=soil.map((c,i)=>.46*sea[i]+.54*c/255)
  const land=ground.map(c=>(c/Math.max(...ground))**1.25)
  return {sea,land,grade:tone===14?0:1}
}
type Palette=ReturnType<typeof nightPalette>

// Orthographic projection keeps the street grid and the selected pivot
// stable when dragging, zooming and rotating at a fixed 45°.
// The same baked height fields are also used by the software renderer.
export type View={yaw:number,tilt:number,zoom:number,x:number,y:number,z:number}
export type Frame={right:Vec,up:Vec,front:Vec,center:Vec,scale:number}
export function camera(view:View,w:number,h:number):Frame{
  const c=Math.cos(view.yaw),s=Math.sin(view.yaw),a=Math.cos(view.tilt),b=Math.sin(view.tilt)
  return {right:[c,0,-s],up:[-s*b,a,-c*b],front:[s*a,b,c*a],
    center:[view.x,view.y,view.z],scale:Math.max(Math.min(w/27.2,h/18.35)*view.zoom,w/620,h/418)}
}
const size=1536,span=266,step=size/span,originZ=-34
const texture=document.createElement('canvas')
texture.width=1024;texture.height=256
function signTexture(state:TownState){
  const c=texture.getContext('2d')!
  const bg=c.createLinearGradient(0,0,0,214)
  bg.addColorStop(0,state.restored>0?'#008477':'#286b92')
  bg.addColorStop(1,state.restored>0?'#005856':'#163f69')
  c.fillStyle=bg;c.fillRect(0,0,1024,256)
  c.save();c.scale(1,256/214);c.textAlign='center';c.textBaseline='middle'
  c.font='900 155px "Onest Variable",Arial,sans-serif'
  const text=state.sign.toUpperCase()
  c.fillStyle='#132744';c.fillText(text,512,123,788)
  c.fillStyle=state.restored>0?'#faffd6':'#fff4cd';c.fillText(text,512,111,788)
  for(const x of [65,959]){
    c.fillStyle='#ffcb53';c.beginPath()
    for(let i=0;i<10;i++){
      const r=i%2?21:43
      c.lineTo(x+r*Math.sin(i*Math.PI/5),107-r*Math.cos(i*Math.PI/5))
    }
    c.fill()
  }
  c.restore()
  return texture
}

// Rasterise the tallest visible surface of a triangle in the light's view.
function lightField(mesh:Float32Array){
  const pixels=new Uint8Array(size*size*4)
  const lights:number[]=[]
  for(let i=0;i<mesh.length;i+=stride*3){
    if(mesh[i+9]<0&&mesh[i+10]===21){
      lights.push(mesh[i],mesh[i+2])
      i+=11*stride*3 // one lamp head is a twelve-triangle box
      continue
    }
    if(mesh[i+9]<0&&mesh[i+10]>0)continue
    for(let channel=0;channel<2;channel++){
      const sx=channel?0:.46,sz=channel?0:-.52
      const j=i+stride,k=j+stride
      const ay=mesh[i+1],by=mesh[j+1],cy=mesh[k+1]
      const x=(mesh[i]+ay*sx+span/2)*step-.5,z=(mesh[i+2]+ay*sz+span/2-originZ)*step-.5
      const u=(mesh[j]+by*sx+span/2)*step-.5,v=(mesh[j+2]+by*sz+span/2-originZ)*step-.5
      const r=(mesh[k]+cy*sx+span/2)*step-.5,t=(mesh[k+2]+cy*sz+span/2-originZ)*step-.5
      const det=(u-x)*(t-z)-(r-x)*(v-z)
      if(Math.abs(det)<.01)continue
      const left=Math.max(0,Math.ceil(Math.min(x,u,r))),right=Math.min(size-1,Math.floor(Math.max(x,u,r)))
      const top=Math.max(0,Math.ceil(Math.min(z,v,t))),bottom=Math.min(size-1,Math.floor(Math.max(z,v,t)))
      for(let py=top;py<=bottom;py++){
        for(let px=left;px<=right;px++){
          const a=((px-x)*(t-z)-(py-z)*(r-x))/det,b=((py-z)*(u-x)-(px-x)*(v-z))/det
          if(a<0||b<0||a+b>1)continue
          const index=(py*size+px)*4+channel
          const height=(ay+a*(by-ay)+b*(cy-ay)+2)*28
          if(height>pixels[index])pixels[index]=Math.min(255,height)
        }
      }
    }
  }
  // Blur footprints for contact shading next to houses and along the shore.
  for(let i=0;i<pixels.length;i+=4)pixels[i+2]=pixels[i+1]>64?255:0
  for(const offset of [4,4*size]){
    const input=offset===4?2:3,output=5-input
    for(let row=0;row<size;row++){
      const origin=offset===4?row*4*size:row*4
      let sum=0
      for(let j=0;j<24;j++)sum+=pixels[origin+input+j*offset]
      for(let i=origin+12*offset;i<origin+(size-12)*offset;i+=offset){
        sum+=pixels[i+input+12*offset]
        pixels[i+output]=sum/25
        sum-=pixels[i+input-12*offset]
      }
    }
  }
  // The top-down height in G has served its purpose once AO is baked.
  // Keep the atlas opaque and put lamp intensity in G. A missing texture
  // samples as opaque black, so even a failed upload now means no lamps.
  for(let i=0;i<pixels.length;i+=4){
    pixels[i+1]=0
    pixels[i+3]=255
  }
  const radius=2.45*step
  for(let i=0;i<lights.length;i+=2){
    const u=(lights[i]+span/2)*step,v=(lights[i+1]+span/2-originZ)*step
    for(let y=Math.max(0,Math.floor(v-radius));y<=Math.min(size-1,v+radius);y++){
      for(let x=Math.max(0,Math.floor(u-radius));x<=Math.min(size-1,u+radius);x++){
        const index=(y*size+x)*4+1
        const k=Math.max(0,1-Math.hypot(x-u,y-v)/radius)
        pixels[index]=Math.max(pixels[index],255*k*k)
      }
    }
  }
  return pixels
}

// Each block starts at a straight and ends in a right turn. Evaluate only
// four transforms per circuit and leave the city's vertex buffer untouched.
const lane=[[-13.45,-22.87,1,0],[13.86,-22.87,0,1],[13.86,-2.61,-1,0],[-13.45,-2.61,0,-1]]
const northern=[[-13.45,-37.02,1,0],[13.86,-37.02,0,1],[13.86,-24.23,-1,0],[-13.45,-24.23,0,-1]]
const east=[[15.28,-36.96,1,0],[30.29,-36.96,0,1],[30.29,-2.61,-1,0],[15.28,-2.61,0,-1]]
const nightEast=[east[0],east[1],[30.29,-11.34,-1,0],[15.28,-11.34,0,-1]]
function traffic(cars:Float32Array,time:number,path:number[][],start:number){
  const radius=1.6,turn=radius*Math.PI/2
  const width=path[1][0]-path[0][0],depth=path[2][1]-path[1][1]
  const length=2*(width+depth-4*radius+2*turn)
  for(let i=start;i<start+4;i++){
    let remaining=((time*.054+i*.25)%1)*length
    for(const [x,z,dx,dz] of path){
      const straight=(dx?width:depth)-2*radius
      if(remaining>straight+turn){remaining-=straight+turn;continue}
      const angle=Math.max(0,remaining-straight)/radius
      const c=Math.cos(angle),s=Math.sin(angle)
      const along=radius+Math.min(straight,remaining)+radius*s,across=radius*(1-c)
      cars[i*4]=x+dx*along-dz*across
      cars[i*4+1]=z+dz*along+dx*across
      cars[i*4+2]=dx*c-dz*s
      cars[i*4+3]=dz*c+dx*s
      break
    }
  }
}

const vertex=`
attribute vec3 p,n,ink;
attribute vec2 surface;
uniform vec3 right, up, front, center;
uniform vec4 landLight;
uniform vec4 cars[8];
uniform float wheelHeight;
uniform float time,reflected;
varying vec3 world,rgb;
varying vec2 tag,screen;
void main(){
  vec3 v=p,normal=n;
  if(surface.x<0. && surface.y>0.){
    float a=surface.y;
    if(a<10.){
      float phase=fract(time*.28+a*.219);
      v+=vec3(phase*phase*1.6,phase*1.87,sin(phase*4.+a)*.04);
      float wave=sin(phase*3.14159);
      vec3 org=a<5.?vec3(-7.65,5.30,1.93):vec3(-6.03,4.62,1.93);
      v+=(wave*1.8-1.)*(p-org);
    }else if(a<11.){
      v.y+=.036*sin(time*2.7);
    }else if(a>=50.){
      vec4 car=cars[int(a-50.)];
      mat2 heading=mat2(car.w,-car.z,car.z,car.w);
      v.xz=heading*p.xz+car.xy;
      normal.xz=heading*n.xz;
    }else if(a>=30.){
      float i=a-30.;
      float phase=fract(time*.164+mod(i,5.)*.2);
      vec3 org=vec3(i<10.?-39.62:39.62,.137,-29.02);
      org.xy+=mod(i,10.)<5.?vec2(-2.25,6.42):vec2(2.25,5.94);
      v=org+(p-org)*sin(phase*3.14159)*(1.43+phase);
      v+=vec3(3.38*phase*phase,phase*5.42,.19*sin(time+phase*6.)*phase);
    }else if(a>=23.){
      vec3 axle=vec3(-62.,wheelHeight,-5.83);
      vec3 localX=vec3(cos(.21),0.,sin(.21));
      float angle=time*.167;
      mat2 spin=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
      vec2 arm=vec2(dot(p-axle,localX),p.y-axle.y);
      if(a>=24.){
        float start=(a-24.)*2.0943951;
        arm=3.78*vec2(cos(start),sin(start));
      }else{
        vec2 face=vec2(dot(n,localX),n.y);
        vec2 delta=spin*face-face;
        normal+=localX*delta.x+vec3(0.,delta.y,0.);
      }
      vec2 shift=spin*arm-arm;
      v+=localX*shift.x+vec3(0.,shift.y,0.);
    }else if(a<19.){
      v.y+=.053*sin(time*1.45+a)+.028*(v.x-(p.x>9.?15.12:4.25))*cos(time*1.65);
    }
  }
  world=v;
  v.y=mix(v.y,-2.-v.y,reflected);
  vec3 d=v-center;
  vec2 spot=vec2(dot(d,right),dot(d,up));
  screen=spot*.5+.5;
  float depth=dot(d,front);
  gl_Position=vec4(spot,-depth/380.,1.);
  if(dot(normal,front)<0.)normal=-normal;
  float moon=max(0.,dot(normal,normalize(vec3(-.46,1.,.52))));
  vec3 base=ink*(vec3(.69,.75,.88)+.14*normal.y+vec3(.25,.25,.23)*moon);
  rgb=base*vec3(.39,.48,.76)+vec3(.018,.055,.16)*(.59+.65*moon);
  float luma=dot(base,vec3(.28,.49,.23));
  vec3 lit=base*vec3(.122,.108,.142)+landLight.rgb*(.056+.76*luma)+vec3(.012,.012,.057);
  // Keep the architecture and the higher tree canopies distinct from the ground.
  rgb=mix(rgb,lit,landLight.a*(1.-.24*smoothstep(.11,2.45,v.y)));
  if(surface.y==22.)rgb=mix(rgb,base,.54);
  rgb+=vec3(.025,.055,.1)*pow(max(0.,1.-abs(dot(normal,front))),3.);
  if(surface.x<=-1.5)rgb=ink;
  tag=surface;
}`
const fragment=`
precision highp float;
varying vec3 world,rgb;
varying vec2 tag,screen;
uniform sampler2D atlas,signboard,mirror;
uniform vec4 landLight;
uniform vec3 seaLight;
uniform float time,reflected,phase,fringe;
uniform vec4 lamps;
uniform vec2 post[4];
uniform vec4 bus;
uniform vec3 front;
float switchOn(float threshold){
  return smoothstep(threshold,threshold+.12,phase);
}
float visibility(vec2 uv,float h){
  return smoothstep(-.075,.035,h-(texture2D(atlas,uv).r*9.10714-2.));
}
float pool(vec2 center,float size){
  vec2 dx=world.xz-center;
  return max(0.,1.-length(dx)/size);
}
vec3 lake(){
  vec2 uv=world.xz;
  float t=time*.65;
  float wave=.52*sin(uv.y*6.8+sin(uv.x*2.2+t)+t)+.48*cos(uv.y*12.3+uv.x*1.8-t);
  float small=sin(uv.y*18.+sin(uv.x*5.6+t)*.87+t*1.7);
  float shimmer=smoothstep(.89,.99,wave+.1*small);
  vec2 shift=vec2(.003*small,.008*wave+.003*sin(uv.x*3.4+uv.y*8.+t));
  vec3 reflectedLight=texture2D(mirror,(screen-.5)*gl_FragCoord.w+.5+shift).rgb*.66
    +texture2D(mirror,(screen-.5)*gl_FragCoord.w+.5+shift*1.86).rgb*.34;
  vec3 depth=mix(vec3(.015,.095,.269),vec3(.016,.257,.445),.5+.45*cos(uv.y*1.15+sin(uv.x*.82)));
  vec3 splash=vec3(.23,.61,.92)*shimmer*(.39+.22*sin(t+uv.x*.69));
  vec3 aurora=depth*.58+reflectedLight*vec3(.64,.69,.76)+splash+wave*vec3(.01,.025,.048);
  float crest=sin(uv.x*.37-uv.y*.086+t*.13)+sin(uv.y*.42+uv.x*.11-t*.21);
  float ripple=sin(uv.y*3.4+sin(uv.x*.8+uv.y*.79)+crest*2.+t);
  float wash=.176+.021*crest+.011*ripple+.038*wave;
  vec3 water=vec3(.009,.014,.056)+seaLight*wash;
  water+=reflectedLight*(.5+.32*landLight.rgb);
  water+=(.34+.56*landLight.rgb)*shimmer*(.48+.18*sin(t+uv.x*.69));
  water+=landLight.rgb*.124*smoothstep(.8,1.,ripple*.58+wave*.42);
  return mix(aurora,water,landLight.a);
}
void main(){
  // Tall and panoramic views can see past the forest and the lighting atlas.
  vec2 offset=abs(world.xz-vec2(0.,${originZ}.));
  float horizon=fringe*smoothstep(103.,143.,length(offset*vec2(.91,1.)));
  vec3 mist=vec3(.031,.067,.122);
  if(tag.x<0. && tag.y>19. && tag.y<21.){
    gl_FragColor=vec4(mix(lake(),mist,horizon),1.);
    return;
  }
  vec2 ground=(world.xz-vec2(0.,${originZ}.))/${span}.+.5;
  float h=world.y;
  vec3 color=rgb;
  float haze=smoothstep(120.,183.,length((world.xz+vec2(0.,34.))*vec2(.89,1.09)));
  if(reflected<.5 && haze<1.){
    vec4 field=texture2D(atlas,ground);
    float ao=field.b*(1.-smoothstep(.0,1.8,h));
    vec2 sun=ground+vec2(.46,-.52)*h/${span}.;
    float shade=0.;
    for(int j=-1;j<=1;j++){
      for(int i=-1;i<=1;i++)shade+=visibility(sun+vec2(float(i),float(j))*.00082,h+.093);
    }
    vec3 shadow=mix(vec3(.51,.58,.75),vec3(.54,.55,.67),landLight.a);
    color*=mix(shadow,vec3(1.),shade/9.)*(1.-.24*ao);
    float on=switchOn(2.1+min(.69,length(world.xz+vec2(0.,18.))*.0056));
    color+=vec3(.69,.43,.14)*field.g*on;
    color=mix(color,rgb,smoothstep(.462,.499,max(offset.x,offset.y)/${span}.));
  }
  float distanceToTown=length(world.xz*vec2(.85,1.08));
  color*=mix(vec3(.92,.97,.99),vec3(.50,.57,.71),smoothstep(99.,176.,distanceToTown));
  float glow=0.;
  float street=0.;
  for(int i=0;i<4;i++){
    vec2 delta=world.xz-post[i];
    float lit=lamps[i]*switchOn(2.04+float(i)*.23);
    street+=lit*(1.-smoothstep(.1,2.13,length(delta)));
    vec3 ray=world-vec3(post[i].x,2.356,post[i].y);
    float facing=dot(front,ray);
    vec3 offset=ray-front*facing;
    glow+=lit*(1.-smoothstep(.23,.44,facing))*exp(-dot(offset,offset)*3.3);
  }
  float gate=switchOn(.26);
  float block=pool(vec2(-6.13,4.4),3.3)*switchOn(1.02)+pool(vec2(-5.65,-4.25),2.75)*switchOn(1.17)
    +pool(vec2(-.45,-4.77),3.35)*switchOn(1.31)+pool(vec2(4.67,-4.2),2.75)*switchOn(1.46)
    +pool(vec2(8.95,-3.95),2.7)*switchOn(1.58)+pool(vec2(9.,3.45),2.7)*switchOn(1.69)
    +pool(vec2(5.,3.57),2.7)*switchOn(1.81);
  float dock=pool(vec2(0.,11.62),2.8)*switchOn(3.21)+pool(vec2(0.,13.75),2.75)*switchOn(3.55)
    +pool(vec2(4.25,12.65),1.85)*switchOn(3.7);
  float festoon=max(0.,1.-length(vec2(abs(world.x)-5.8,world.z-7.86)*vec2(.22,.6)))*switchOn(3.4);
  color+=vec3(.57,.34,.087)*street*(1.-smoothstep(.16,2.45,h));
  color+=vec3(.52,.265,.045)*(block*.83+dock*.90+festoon*.68)*(1.-smoothstep(.28,2.8,h));
  color+=vec3(.018,.37,.31)*pool(vec2(-14.5,12.),4.73)*gate;
  float spill=pool(vec2(.0,-16.),6.)*switchOn(1.33)+pool(vec2(9.4,17.),3.42)*switchOn(3.72)
    +pool(vec2(14.,8.),5.)*switchOn(3.18);
  float plant=max(0.,1.-length(vec2(abs(world.x)-39.62,world.z+25.5))*.22)*switchOn(1.15);
  float road=min(min(abs(world.z+37.7),abs(world.z+23.55)),min(abs(world.z+10.65),abs(world.z+1.92)));
  float band=length(vec2(mod(world.x+2.,4.)-2.,road));
  float stripe=max(0.,1.-band*.54)*switchOn(2.07+(world.x+28.)*.011)*(1.-smoothstep(28.,29.,abs(world.x)));
  color+=vec3(.44,.26,.061)*(spill+plant+stripe*.68)*(1.-smoothstep(.2,3.8,h));
  if(bus.x<200. && h<1.6){
    vec2 relative=world.xz-bus.xy;
    float along=dot(relative,bus.zw);
    float side=dot(relative,vec2(-bus.w,bus.z));
    float beams=1.-smoothstep(.06,.22+.18*max(0.,along),abs(abs(side)-.414));
    color+=vec3(.38,.31,.16)*beams*smoothstep(1.7,2.1,along)*(1.-smoothstep(2.,5.6,along));
    float door=length(vec2(along-.52,side-1.22));
    color+=vec3(.24,.16,.088)*(1.-smoothstep(.1,2.12,door));
    float nearby=1.-smoothstep(2.,4.,length(relative));
    if(tag.y==22.)color=mix(color,rgb+vec3(.039,.028,.012),.85);
    else color=mix(color,color*.76,nearby);
  }
  if(tag.x>=0.){
    color=texture2D(signboard,tag).rgb*mix(vec3(.65,.73,.92),vec3(1.),gate);
  }
  if(tag.x< -1.5){
    float delay=-2.-tag.x;
    float strength=delay<.01?1.:switchOn(delay);
    color=mix(vec3(.065,.14,.245),rgb,strength);
  }
  color+=glow*vec3(.83,.41,.068);
  vec3 fog=mix(vec3(.042,.089,.224),.16*seaLight+vec3(.023,.026,.076),landLight.a);
  color=mix(color,fog,haze*.81);
  gl_FragColor=vec4(mix(color,mist,horizon),1.);
}`

// House lots and trees are emitted in spatial order. Test one box per
// group instead of submitting all 700 buildings for every street view.
// Keep the original triangle order and indices for picking.
function batches(mesh:Float32Array){
  const count=mesh.length/stride
  const boxes:{start:number,end:number,x:number,z:number,r:number}[]=[]
  for(let first=6;first<count;first+=576){
    const end=Math.min(first+576,count)
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity,dynamic=false
    for(let i=first*stride;i<end*stride;i+=stride){
      const x=mesh[i],z=mesh[i+2]
      x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z)
      if(mesh[i+9]<0&&mesh[i+10]>=50)dynamic=true
    }
    const r=dynamic?Infinity:Math.hypot(x1-x0,z1-z0)*.5
    boxes.push({start:first,end,x:(x0+x1)/2,z:(z0+z1)/2,r})
  }
  return (frame:Frame,w:number,h:number)=>{
    const {right,center,scale}=frame
    const width=w/(2*scale),height=h/(2*scale*Math.SQRT1_2)+18
    const spans:number[]=[]
    let first=6,last=6
    for(const box of boxes){
      const x=box.x-center[0],z=box.z-center[2]
      if(Math.abs(x*right[0]+z*right[2])>width+box.r+6||
        Math.abs(z*right[0]-x*right[2])>height+box.r+6)continue
      // Prefer one submission over a pair separated by a tiny gap.
      if(box.start-last>1152){
        if(last>first)spans.push(first,last)
        first=box.start
      }
      last=box.end
    }
    if(last>first)spans.push(first,last)
    return spans
  }
}

function webgl(gl:WebGLRenderingContext){
  function link(vs:string,fs:string){
    const program=gl.createProgram()!
    function compile(kind:number,src:string){
      const shader=gl.createShader(kind)!
      gl.shaderSource(shader,src);gl.compileShader(shader)
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader)||'Ошибка шейдера города')
      gl.attachShader(program,shader)
      gl.deleteShader(shader)
    }
    compile(gl.VERTEX_SHADER,vs);compile(gl.FRAGMENT_SHADER,fs)
    gl.bindAttribLocation(program,0,'p')
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||'Ошибка сцены города')
    return program
  }
  const program=link(vertex,fragment)
  // Two small separable blur passes let warm windows and the dock lights
  // spill softly beyond their silhouettes without lighting the dark forest.
  const blur=link(`attribute vec2 p;
    varying vec2 uv;
    void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}`,
  `precision highp float;
    uniform sampler2D frame;
    uniform vec2 stepSize;
    uniform float extract;
    varying vec2 uv;
    vec3 shine(float distance){
      vec3 c=texture2D(frame,uv+stepSize*distance).rgb;
      float b=dot(c,vec3(.29,.55,.16));
      return c*mix(1.,smoothstep(.555,.86,b),extract);
    }
    void main(){
      vec3 c=shine(0.)*.2;
      c+=(shine(1.)+shine(-1.))*.17;
      c+=(shine(2.)+shine(-2.))*.124;
      c+=(shine(3.)+shine(-3.))*.071;
      c+=(shine(4.)+shine(-4.))*.035;
      gl_FragColor=vec4(c*mix(.56,1.,extract),1.);
    }`)
  const attr=['p','n','ink','surface'].map(name=>gl.getAttribLocation(program,name))
  const buffer=gl.createBuffer(),quad=gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,quad)
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW)
  const u=(name:string)=>gl.getUniformLocation(program,name)
  const fringe=u('fringe'),bus=u('bus'),people=gl.createBuffer()
  const cars=u('cars[0]'),positions=new Float32Array(32)
  const [right,up,front,center,time,mirrorMode,phase]=['right','up','front','center','time','reflected','phase'].map(u)
  const delta=gl.getUniformLocation(blur,'stepSize'),extract=gl.getUniformLocation(blur,'extract')
  gl.useProgram(blur)
  gl.uniform1i(gl.getUniformLocation(blur,'frame'),3)
  gl.useProgram(program)
  gl.uniform2fv(u('post[0]'),lampPosts.flat())
  const textures=['atlas','signboard','mirror','screen','bloom'].map((name,i)=>{
    const tex=gl.createTexture()
    gl.activeTexture(gl.TEXTURE0+i)
    gl.bindTexture(gl.TEXTURE_2D,tex)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
    if(i<3)gl.uniform1i(u(name),i)
    return tex
  })
  const reflected=gl.createFramebuffer(),horizontal=gl.createFramebuffer(),depth=gl.createRenderbuffer()
  let regions:ReturnType<typeof batches>
  let width=0,height=0,sceneKey='',bloomStage:number|undefined
  function bind(unit:number,index:number){
    gl.activeTexture(gl.TEXTURE0+unit)
    gl.bindTexture(gl.TEXTURE_2D,textures[index])
  }
  function allocate(w:number,h:number){
    width=w;height=h
    for(const i of [2,3,4]){
      const x=i===2?Math.max(1,width>>1):i===3?width:Math.ceil(width/4)
      const y=i===2?Math.max(1,height>>1):i===3?height:Math.ceil(height/4)
      bind(i,i)
      // The canvas backbuffer is RGB because alpha is disabled.
      const format=i===3?gl.RGB:gl.RGBA
      gl.texImage2D(gl.TEXTURE_2D,0,format,x,y,0,format,gl.UNSIGNED_BYTE,null)
      if(i===3)continue
      gl.bindFramebuffer(gl.FRAMEBUFFER,i===2?reflected:horizontal)
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,textures[i],0)
      if(i===2){
        gl.bindRenderbuffer(gl.RENDERBUFFER,depth)
        gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,x,y)
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth)
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    sceneKey=''
  }
  return {
    upload(mesh:Float32Array,field:Uint8Array,state:TownState,sign:HTMLCanvasElement,palette:Palette){
      gl.useProgram(program)
      // The diametrically opposed tips give the wheel centre on any terrain.
      let low=Infinity,high=-Infinity
      for(let j=0;j<mesh.length;j+=stride*3)if(mesh[j+10]===23){
        low=Math.min(low,mesh[j+1]);high=Math.max(high,mesh[j+1])
      }
      gl.uniform1f(u('wheelHeight'),low<=high?(low+high)*.5:0)
      gl.uniform4fv(u('landLight'),[...palette.land,palette.grade])
      gl.uniform3fv(u('seaLight'),palette.sea)
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
      gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW)
      regions=batches(mesh)
      sceneKey=''
      bind(0,0)
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,field)
      bind(1,1)
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sign)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
      gl.uniform4fv(u('lamps'),[1,2,3,4].map(n=>Number(state.lamps.includes(String(n)))))
    },
    draw(frame:Frame,w:number,h:number,t:number,light:number,street:Float32Array,ride?:Ride,project?:number){
      if(!w||!h||gl.isContextLost())return
      if(width!==w||height!==h)allocate(w,h)
      // Re-establish the scene inputs after canvas uploads, resizes and
      // compositing. No additive pass should carry into the next frame.
      gl.disable(gl.BLEND)
      gl.enable(gl.DEPTH_TEST)
      gl.useProgram(program)
      bind(0,0)
      bind(1,1)
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
      attr.forEach((p,i)=>{
        gl.enableVertexAttribArray(p)
        gl.vertexAttribPointer(p,i===3?2:3,gl.FLOAT,false,stride*4,i*12)
      })
      gl.uniform3fv(right,frame.right.map(x=>x*frame.scale*2/w))
      gl.uniform3fv(up,frame.up.map(x=>x*frame.scale*2/h))
      gl.uniform3fv(front,frame.front);gl.uniform3fv(center,frame.center)
      gl.uniform1f(time,t);gl.uniform1f(phase,light)
      if(ride)gl.uniform4f(bus,ride.x,ride.z,ride.dx,ride.dz)
      else gl.uniform4f(bus,300,0,0,0)
      const halfWidth=w/(2*frame.scale),halfDepth=h/(2*Math.SQRT1_2*frame.scale)
      gl.uniform1f(fringe,Math.min(1,Math.max(0,(halfWidth-129)/20,(halfDepth-123)/18)))
      traffic(positions,t,ride?northern:lane,0)
      traffic(positions,t*.84,ride?nightEast:east,4)
      gl.uniform4fv(cars,positions)
      const key=[frame.scale,...frame.front,...frame.center,light].join(',')
      const spans=regions(frame,w,h)
      const drawLand=()=>{
        for(let i=0;i<spans.length;i+=2)gl.drawArrays(gl.TRIANGLES,spans[i],spans[i+1]-spans[i])
      }
      const changed=sceneKey!==key
      if(changed){
        // Reflect across y = -1. Skip the two triangles of the lake itself.
        bind(2,0)
        gl.bindFramebuffer(gl.FRAMEBUFFER,reflected)
        gl.viewport(0,0,Math.max(1,w>>1),Math.max(1,h>>1))
        gl.clearColor(.034,.074,.187,1)
        gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
        gl.uniform1f(mirrorMode,1)
        drawLand()
        gl.bindFramebuffer(gl.FRAMEBUFFER,null)
        sceneKey=key
      }
      bind(2,2)
      gl.viewport(0,0,w,h)
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
      gl.uniform1f(mirrorMode,0)
      gl.drawArrays(gl.TRIANGLES,0,6)
      drawLand()
      if(street.length){
        gl.bindBuffer(gl.ARRAY_BUFFER,people)
        gl.bufferData(gl.ARRAY_BUFFER,street,gl.STREAM_DRAW)
        attr.forEach((p,i)=>gl.vertexAttribPointer(p,i===3?2:3,gl.FLOAT,false,stride*4,i*12))
        gl.drawArrays(gl.TRIANGLES,0,street.length/stride)
      }
      gl.disable(gl.DEPTH_TEST)
      gl.useProgram(blur)
      gl.bindBuffer(gl.ARRAY_BUFFER,quad)
      for(const pos of attr.slice(1))gl.disableVertexAttribArray(pos)
      gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0)
      const radius=Math.max(2.1,Math.min(.13*frame.scale,8))
      // The quest building is part of the street stream. Its windows can
      // change without moving the camera or rebuilding the static town.
      if(changed||bloomStage!==project){
        bind(3,3)
        gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,w,h)
        gl.bindFramebuffer(gl.FRAMEBUFFER,horizontal)
        gl.viewport(0,0,Math.ceil(w/4),Math.ceil(h/4))
        gl.uniform2f(delta,radius/w,0)
        gl.uniform1f(extract,1)
        gl.drawArrays(gl.TRIANGLES,0,3)
        gl.bindFramebuffer(gl.FRAMEBUFFER,null)
        gl.viewport(0,0,w,h)
        bloomStage=project
      }
      bind(3,4)
      gl.uniform2f(delta,0,radius/h)
      gl.uniform1f(extract,0)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE,gl.ONE)
      gl.drawArrays(gl.TRIANGLES,0,3)
      gl.disable(gl.BLEND)
    },
    dispose(){
      gl.useProgram(null)
      gl.deleteBuffer(buffer);gl.deleteBuffer(quad);gl.deleteBuffer(people)
      gl.deleteFramebuffer(reflected);gl.deleteFramebuffer(horizontal)
      gl.deleteRenderbuffer(depth)
      textures.forEach(tex=>gl.deleteTexture(tex))
      gl.deleteProgram(blur);gl.deleteProgram(program)
    }
  }
}

// If WebGL is unavailable the same mesh can still rotate and zoom. This path
// uses a CPU depth buffer and renders on interaction, without ambient motion.
function software(canvas:HTMLCanvasElement){
  const ctx=canvas.getContext('2d',{alpha:false})!
  let mesh:Float32Array,sign:ImageData,light:Uint8Array,regions:ReturnType<typeof batches>
  let palette:Palette
  return {
    upload(data:Float32Array,field:Uint8Array,_settings:TownState,board:HTMLCanvasElement,colors:Palette){
      palette=colors
      mesh=data;light=field;regions=batches(data)
      sign=board.getContext('2d')!.getImageData(0,0,board.width,board.height)
    },
    draw(frame:Frame,w:number,h:number,_t:number,_phase:number,street:Float32Array){
      const image=ctx.createImageData(w,h),pixels=image.data
      const depth=new Float32Array(w*h).fill(-Infinity)
      const {scale,center,front,right,up}=frame
      const render=(mesh:Float32Array,spans:number[])=>{
      const project=(index:number,axis:Vec)=>(mesh[index]-center[0])*axis[0]+(mesh[index+1]-center[1])*axis[1]+(mesh[index+2]-center[2])*axis[2]
      for(let batch=0;batch<spans.length;batch+=2)for(let i=spans[batch]*stride;i<spans[batch+1]*stride;i+=stride*3){
        if(mesh[i+9]<0&&mesh[i+10]>0&&(mesh[i+10]<10||mesh[i+10]>=30))continue
        const j=i+stride,k=j+stride
        const x=project(i,right)*scale+w/2,y=h/2-project(i,up)*scale
        const u=project(j,right)*scale+w/2-x,v=h/2-project(j,up)*scale-y
        const r=project(k,right)*scale+w/2-x,s=h/2-project(k,up)*scale-y
        const det=u*s-r*v
        if(Math.abs(det)<.001)continue
        const z=project(i,front),dz=project(j,front)-z,tz=project(k,front)-z
        const x0=Math.max(0,Math.ceil(x+Math.min(0,u,r))),x1=Math.min(w-1,Math.floor(x+Math.max(0,u,r)))
        const y0=Math.max(0,Math.ceil(y+Math.min(0,v,s))),y1=Math.min(h-1,Math.floor(y+Math.max(0,v,s)))
        const sun=(-mesh[i+3]*.46+mesh[i+4]+mesh[i+5]*.52)*(det<0?1:-1)
        const bright=mesh[i+9]<-1
        const l=bright?1:.8+.24*Math.max(0,sun)
        const shade=!bright
        let red=mesh[i+6]*(shade?102:255)*l,green=mesh[i+7]*(shade?123:255)*l,blue=mesh[i+8]*(shade?188:255)*l
        if(shade&&palette.grade){
          const water=mesh[i+10]===20
          const hue=water?palette.sea:palette.land
          const value=water?41:15+(mesh[i+6]*.28+mesh[i+7]*.49+mesh[i+8]*.23)*187*l
          red=red*.19+value*hue[0];green=green*.19+value*hue[1];blue=blue*.19+value*hue[2]+9
        }
        const attr=(c:number,a:number,b:number)=>mesh[i+c]+(mesh[j+c]-mesh[i+c])*a+(mesh[k+c]-mesh[i+c])*b
        for(let py=y0;py<=y1;py++)for(let px=x0;px<=x1;px++){
          const a=((px-x)*s-(py-y)*r)/det,b=((py-y)*u-(px-x)*v)/det
          if(a<0||b<0||a+b>1)continue
          const d=z+dz*a+tz*b,p=py*w+px
          if(d<=depth[p])continue
          depth[p]=d
          const o=p*4
          if(mesh[i+9]>=0){
            const q=4*(Math.floor(attr(9,a,b)*(sign.width-1))+sign.width*Math.floor(attr(10,a,b)*(sign.height-1)))
            pixels[o]=sign.data[q];pixels[o+1]=sign.data[q+1];pixels[o+2]=sign.data[q+2]
          }else{
            const h=attr(1,a,b),lx=Math.floor((attr(0,a,b)+.46*h+span/2)*step),ly=Math.floor((attr(2,a,b)-.52*h+span/2-originZ)*step)
            const f=!bright&&light[(ly*size+lx)*4]>(h+2.1)*28?.73:1
            pixels[o]=red*f;pixels[o+1]=green*f;pixels[o+2]=blue*f
          }
          pixels[o+3]=255
        }
      }
      }
      render(mesh,[0,6,...regions(frame,w,h)])
      render(street,[0,street.length/stride])
      ctx.putImageData(image,0,0)
    },
    dispose(){}
  }
}

export function renderer(canvas:HTMLCanvasElement){
  const gl=canvas.getContext('webgl',{alpha:false,antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'})
  const gpu=gl?webgl(gl):software(canvas)
  return {
    hardware:!!gl,
    load(mesh:Float32Array,state:TownState,tone=14){gpu.upload(mesh,lightField(mesh),state,signTexture(state),nightPalette(tone))},
    draw(view:View,t:number,phase:number,street:Float32Array=new Float32Array(0),ride?:Ride,project?:number){
      const {width:w,height:h}=canvas
      gpu.draw(camera(view,w,h),w,h,t,phase,street,ride,project)
    },
    dispose:gpu.dispose
  }
}
