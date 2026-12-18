import {planetRelief} from './PlanetPalette'

// Orthographic rays intersect a unit sphere. Longitude wraps at the back,
// while the light stays in view space as the globe moves underneath it.
const vertex=`
attribute vec2 point;
varying vec2 view;
void main(){
  gl_Position=vec4(point,0.,1.);
  view=vec2(point.x,-point.y);
}`
const fragment=`
precision highp float;
varying vec2 view;
uniform sampler2D atlas;
uniform mat3 inverseView;
uniform vec2 spin;
uniform float phase;
uniform float edge;
uniform float rotation;
uniform vec3 sea;
uniform vec3 land;
void main(){
  float raw=1.-smoothstep(.0,.12,phase);
  float angle=atan(view.y,view.x);
  float rim=1.+raw*(-.075+.05*cos(3.*angle+2.*rotation)+.026*sin(5.*angle-rotation));
  vec2 p=view/rim;
  float r=length(p);
  if(r>1.) discard;
  float z=sqrt(max(0.,1.-r*r));
  vec3 ray=vec3(p,z);
  vec3 local=inverseView*ray;
  vec3 globe=vec3(local.x*spin.x-local.z*spin.y,local.y,local.x*spin.y+local.z*spin.x);
  float lon=dot(globe.xz,globe.xz)<1.e-12?0.:atan(globe.x,globe.z);
  vec2 uv=vec2(lon*.159154943,asin(clamp(globe.y,-1.,1.))*.318309886)+.5;
  vec3 albedo=texture2D(atlas,uv).rgb;
  float relief=smoothstep(.12,.33,phase);
  float tint=smoothstep(.24,.89,phase);
  float bands=sin(4.5*globe.x+2.3*globe.z+3.*globe.y);
  vec3 clay=mix(sea,land,.5+.5*bands);
  vec3 rock=mix(sea,land,.72)*(.40+.80*max(max(albedo.r,albedo.g),albedo.b))+.14*albedo;
  vec3 base=mix(mix(clay,rock,relief),albedo,tint);
  base=mix(base,albedo*.87+clay*.13,raw);
  float sun=dot(ray,vec3(-.48,-.65,.55));
  float light=.38+.62*clamp((sun+.42)/1.28,0.,1.);
  float spec=pow(max(0.,dot(ray,vec3(-.32,-.45,.833))),12.);
  vec3 col=base*light+vec3(0.,.098,.188)*(1.-light);
  col=mix(col,vec3(1.,1.,.88),spec*(.13+.39*(1.-relief)*(1.-raw)));
  col=mix(col,vec3(.048,.21,.44),.48*pow(clamp(.47-sun,0.,1.),2.));
  col=mix(col,vec3(.40,.94,.97),pow(1.-z,3.)*.65);
  col=mix(col,vec3(.94,1.,.93),pow(1.-z,5.6)*.68);
  gl_FragColor=vec4(col,smoothstep(0.,edge,1.-r));
}`

export interface GlobeRenderer {
  render(view:number[], spin:number, yaw:number, phase:number, size:number):void
  dispose():void
}

// Keep a CPU copy. A canvas-to-GL copy on WebKitGTK may silently upload black
// tiles, and reading the same backing canvas again cannot restore them.
type GlobeSource=Uint8ClampedArray

function accelerated(gl:WebGLRenderingContext,image:GlobeSource,tone:number):GlobeRenderer{
  function shader(type:number,source:string){
    const part=gl.createShader(type)!
    gl.shaderSource(part,source)
    gl.compileShader(part)
    if(!gl.getShaderParameter(part,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(part)??'shader')
    return part
  }
  const program=gl.createProgram()!
  const vs=shader(gl.VERTEX_SHADER,vertex),fs=shader(gl.FRAGMENT_SHADER,fragment)
  gl.attachShader(program,vs)
  gl.attachShader(program,fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('globe program')
  gl.useProgram(program)
  const [sea,land]=planetRelief(tone)
  gl.uniform3fv(gl.getUniformLocation(program,'sea'),tone?sea.map(v=>v/255):[.16,.71,.67])
  gl.uniform3fv(gl.getUniformLocation(program,'land'),tone?land.map(v=>v/255):[.54,.91,.72])
  const buffer=gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW)
  const position=gl.getAttribLocation(program,'point')
  gl.enableVertexAttribArray(position)
  gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0)
  const texture=gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D,texture)
  const bytes=new Uint8Array(image.buffer,image.byteOffset,image.byteLength)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1024,512,0,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
  if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Globe texture upload failed')
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  // At ±π adjacent fragments jump from u=1 to u=0. Implicit mip LOD would
  // average the entire atlas there, leaving a dashed meridian on the globe.
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  const inverseView=gl.getUniformLocation(program,'inverseView')
  const spin=gl.getUniformLocation(program,'spin'),phase=gl.getUniformLocation(program,'phase')
  const rotation=gl.getUniformLocation(program,'rotation'),edge=gl.getUniformLocation(program,'edge')
  return {
    render(view,angle,yaw,amount,size){
      if(gl.canvas.width!==size){
        gl.canvas.width=gl.canvas.height=size
        gl.viewport(0,0,size,size)
      }
      // WebGL reads the row-major forward view as its column-major inverse.
      gl.uniformMatrix3fv(inverseView,false,view)
      gl.uniform2f(spin,Math.cos(angle),Math.sin(angle))
      gl.uniform1f(rotation,yaw)
      gl.uniform1f(phase,amount)
      gl.uniform1f(edge,2.5/size)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.drawArrays(gl.TRIANGLES,0,3)
    },
    dispose(){
      gl.deleteTexture(texture)
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
    }
  }
}

// The same spherical projection for browsers without WebGL. Cache the
// latitude, longitude and lighting so idle rotation only offsets a lookup.
function software(canvas:HTMLCanvasElement,image:GlobeSource,tone:number):GlobeRenderer{
  const [sea,land]=planetRelief(tone)
  const clay=tone?land.map((v,i)=>.72*v+.28*sea[i]):[126,248,225]
  const c=canvas.getContext('2d')!
  const map=image
  let pixels:ImageData,uv:Int32Array,light:Float32Array,prevView:number[]|undefined,prevShape=NaN
  return {
    render(view,angle,_yaw,amount,size){
      const n=Math.min(380,size),shape=Math.max(0,1-amount/.12)
      if(!pixels||n!==canvas.width||prevView!==view||prevShape!==shape){
        if(!pixels||n!==canvas.width){
          canvas.width=canvas.height=n
          pixels=c.createImageData(n,n)
          uv=new Int32Array(n*n)
          light=new Float32Array(n*n)
        }
        prevShape=shape
        prevView=view
        for(let i=0;i<n*n;i++){
          let x=(i%n+.5)*2/n-1,y=(Math.floor(i/n)+.5)*2/n-1
          if(shape){
            const a=Math.atan2(y,x)
            const radius=1+shape*(-.088+.06*Math.cos(a*3)+.044*Math.sin(a*5))
            x/=radius;y/=radius
          }
          const depth=1-x*x-y*y
          pixels.data[i*4+3]=depth*n*80
          if(depth<0){uv[i]=-1;continue}
          const z=Math.sqrt(depth)
          const rx=x*view[0]+y*view[3]+z*view[6],ry=x*view[1]+y*view[4]+z*view[7]
          const rz=x*view[2]+y*view[5]+z*view[8]
          const u=Math.floor((Math.atan2(rx,rz)/Math.PI+1)*512)
          const v=Math.floor((Math.asin(Math.max(-1,Math.min(1,ry)))/Math.PI+.5)*512)
          uv[i]=(Math.min(v,511)<<10)|(u&1023)
          light[i]=Math.max(.4,Math.min(1.09,.61+.47*(-x*.48-y*.65+z*.55)))+.3*(1-z)**4
        }
      }
      const offset=Math.round(angle*512/Math.PI)
      const t=shape*.72+Math.min(1,Math.max(0,(amount-.25)/.55)),detail=Math.min(1,amount*2)
      const data=pixels.data
      for(let i=0;i<uv.length;i++){
        const key=uv[i]
        if(key<0)continue
        const j=((key&~1023)|((key-offset)&1023))*4,k=i*4
        const l=light[i],h=(1-t)*(.7+detail*(Math.max(map[j],map[j+1],map[j+2])/255-.48))
        data[k]=(clay[0]*h+t*map[j])*l
        data[k+1]=(clay[1]*h+t*map[j+1])*l
        data[k+2]=(clay[2]*h+t*map[j+2])*l+42*(1-l)
      }
      c.putImageData(pixels,0,0)
    },
    dispose(){}
  }
}

export function makeRenderer(holder:HTMLElement,image:GlobeSource,force2D:boolean,tone:number):GlobeRenderer{
  let canvas=document.createElement('canvas'),renderer:GlobeRenderer|undefined
  const linuxWebKit=/Linux/.test(navigator.userAgent)&&/AppleWebKit/.test(navigator.userAgent)
    && !/Chrom(?:e|ium)\/|Android/.test(navigator.userAgent)
  if(!force2D&&!linuxWebKit&&new URLSearchParams(location.search).get('desktop')!=='linux'){
    const gl=canvas.getContext('webgl',{antialias:false,depth:false,alpha:true,premultipliedAlpha:false})
    if(gl){
      try{renderer=accelerated(gl,image,tone)}
      catch{canvas=document.createElement('canvas')}
    }
  }
  canvas.dataset.renderer=renderer?'webgl':'canvas'
  if(!renderer)renderer=software(canvas,image,tone)
  holder.replaceChildren(canvas)
  return renderer
}
