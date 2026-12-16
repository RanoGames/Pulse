// Rows of the world-to-screen rotation. X points right, Y down, Z towards the viewer.
// Each drag rotates about the current screen axes, even after crossing either pole.
export const identity=[1,0,0, 0,1,0, 0,0,1]
export function turnView(view:number[],dx:number,dy:number){
  const sx=Math.sin(dx),cx=Math.cos(dx),sy=Math.sin(dy),cy=Math.cos(dy)
  const next=Array<number>(9)
  for(let i=0;i<3;i++){
    const x=view[i],y=view[i+3],z=view[i+6],depth=cx*z-sx*x
    next[i]=cx*x+sx*z
    next[i+3]=cy*y+sy*depth
    next[i+6]=cy*depth-sy*y
  }
  return next
}

// Latitude and longitude remain attached to the same point of the atlas.
// This is the forward transform of the rays in GlobeRenderer.
export function project(view:number[],spin:number,longitude:number,latitude:number){
  const angle=longitude+spin
  const x=Math.sin(angle)*Math.cos(latitude),y=Math.sin(latitude),z=Math.cos(angle)*Math.cos(latitude)
  const row=(i:number)=>view[i]*x+view[i+1]*y+view[i+2]*z
  return {x:row(0),y:row(3),depth:row(6)}
}
