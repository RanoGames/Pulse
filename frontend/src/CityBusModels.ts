import type {Builder} from './CityMesh'

// Local +Z points forward. The same coats and hats appear in the queue
// and through the windows. Use small pools of colours so the line reads at dusk.
const coats=['#ffc041','#ed635c','#41e8b3','#9a84ff','#ff862f','#50bdff','#ff8ecc','#d1ef56','#fff4da','#50e7ee']
const skin=['#ffc596','#e69865','#ffe0b6','#ae644a','#eeb083']
const hair=['#472d38','#733e32','#222039','#bc6d3e','#382740','#f5bd60']
const ink='#152640',milk='#ffedcd',navy='#244464'
const mint='#30efd2',aqua='#04a9aa',stripe='!#ffbe48',light='!#93fff2'

// Walk is the signed stride, with 0 for an idle character. Pivot at the hips
// and shoulders to keep feet and hands attached throughout the step.
export function person(g:Builder,id:number,walk:number){
  const i=Math.abs(id),coat=coats[i%coats.length],face=skin[i%skin.length],cut=hair[i%hair.length]
  const body=g.group([0,.012*Math.abs(walk),0],[0,.055*walk,0])
  for(const s of [-1,1]){
    const leg=g.group([s*.066,.271,0],[-s*walk*.49,0,0])
    leg.box([0,-.116,0],[.097,.212,.109],navy)
    leg.box([0,-.228,.021],[.108,.086,.158],i%2?milk:ink)
    const arm=body.group([s*.14,.458,0],[s*walk*.56,0,s*.12])
    arm.box([0,-.084,0],[.088,.196,.109],coat)
    arm.ball([0,-.193,.012],[.051,.055,.056],face,5)
  }
  body.box([0,.37,0],[.276,.282,.214],coat,.044)
  body.box([0,.401,-.119],[.199,.204,.097],i%3?navy:'#c54745',.027)
  body.box([0,.38,-.171],[.127,.026,.008],stripe)
  body.box([0,.5,0],[.255,.049,.223],i%2?milk:navy)
  portrait(body,i,coat,face,cut)
}

function portrait(body:Builder,i:number,coat:string,face:string,cut:string){
  const head=body.group([0,.653,0],[0,.09*(i%3-1),0])
  head.box([0,0,.022],[.294,.282,.268],face,.061)
  head.box([0,.037,-.055],[.314,.266,.202],cut,.056)
  for(const x of [-.058,.058])head.quad([x-.014,-.025,.157],[x+.014,-.025,.157],[x+.014,.021,.157],[x-.014,.021,.157],ink)
  if(i%3===0){
    head.cyl([0,.12,0],.21,.145,.116,coat,8)
    head.box([0,.078,.131],[.308,.034,.186],coat)
  }else{
    head.ball([0,.113,.012],[.187,.086,.173],cut,7)
    if(i%3===1)head.ball([.061,.137,-.123],[.088,.086,.087],cut,5)
  }
}

// Shared head geometry keeps a pedestrian recognisable in a seat. The local
// origin is the cabin floor. Knees turn forward and both feet stay on the floor.
export function seated(g:Builder,id:number){
  const i=Math.abs(id),coat=coats[i%coats.length],face=skin[i%skin.length]
  g.box([0,.369,0],[.274,.261,.209],coat)
  g.box([0,.498,0],[.242,.047,.212],i%2?milk:navy)
  for(const s of [-1,1]){
    g.box([s*.065,.241,.077],[.11,.102,.229],navy)
    g.box([s*.065,.128,.16],[.096,.204,.106],navy)
    g.box([s*.065,.042,.183],[.103,.084,.144],ink)
    g.beam([s*.142,.44,0],[s*.159,.329,.127],.047,coat,4)
    g.box([s*.152,.319,.144],[.074,.074,.079],face)
  }
  portrait(g,i,coat,face,hair[i%hair.length])
}

// Flat trim, lamps and lettering cost two triangles per rectangle. The windows
// themselves are open, so the seats really are behind the pillars and doors.
function side(g:Builder,x:number,y:number,z:number,w:number,h:number,color:string){
  g.quad([x,y-h/2,z-w/2],[x,y-h/2,z+w/2],[x,y+h/2,z+w/2],[x,y+h/2,z-w/2],color)
}
function end(g:Builder,x:number,y:number,z:number,w:number,h:number,color:string){
  g.quad([x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z],color)
}
function top(g:Builder,x:number,y:number,z:number,w:number,d:number,color:string){
  g.quad([x-w/2,y,z-d/2],[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],color)
}

function rider(g:Builder,i:number){
  g.box([0,.807,0],[.228,.217,.227],coats[i%coats.length])
  g.cyl([0,.974,0],.112,.139,.166,skin[i%skin.length],6)
  g.cyl([0,1.083,-.013],.149,.113,.1,i%3?hair[i%hair.length]:coats[i%coats.length],6)
}

function tyre(g:Builder,x:number,z:number,wheel:number){
  const wheelHub=g.group([x,.236,z],[0,Math.sign(x)*wheel,x>0?-Math.PI/2:Math.PI/2])
  wheelHub.cyl([0,0,0],.236,.236,.153,'#131d33',10)
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5,b=(i+1)*Math.PI/5
    wheelHub.tri([0,.078,0],[Math.cos(a)*.131,.078,Math.sin(a)*.131],[Math.cos(b)*.131,.078,Math.sin(b)*.131],milk)
  }
  top(wheelHub,0,.08,0,.049,.211,navy)
  top(wheelHub,0,.081,0,.211,.049,navy)
  top(wheelHub,0,.082,0,.071,.071,mint)
}

export function coach(g:Builder,door:number,passengers:number,wheel:number,braking:boolean){
  // Two body sections leave a real recess at the threshold.
  g.box([0,.189,0],[1.14,.118,3.54],ink,.049)
  g.box([0,.478,-.7025],[1.236,.527,2.245],aqua,.068)
  g.box([0,.478,1.4425],[1.236,.527,.765],aqua,.069)
  g.box([.227,.472,.74],[.782,.512,.644],aqua)
  g.box([-.44,.231,.74],[.37,.056,.643],navy)
  top(g,-.553,.261,.74,.116,.637,stripe)
  g.box([-.257,.31,.74],[.223,.066,.635],milk)
  // Centre partition catches the warm interior light behind the seats.
  g.box([0,.99,-.12],[.037,.79,3.145],'#fdce82')
  g.box([0,1.364,0],[1.241,.16,3.61],ink)
  g.box([0,1.449,0],[1.26,.158,3.65],mint,.074)
  g.box([0,1.525,-.51],[.836,.103,1.356],milk,.048)
  for(let i=0;i<2;i++){
    const z=-.81+i*.581
    top(g,0,1.58,z,.664,.471,navy)
    for(let j=-2;j<=2;j++)top(g,0,1.583,z+j*.079,.615,.027,'#899fa9')
  }
  // A luminous route stripe over the cab is visible even from the aerial view.
  top(g,0,1.531,.927,.117,1.122,stripe)
  for(const z of [.418,.933,1.448]){
    top(g,0,1.533,z,.273,.273,ink)
    top(g,0,1.536,z,.166,.166,light)
  }
  for(const s of [-1,1]){
    for(const z of [-1.23,1.378])tyre(g,s*.56,z,wheel)
    for(const z of [-1.727,-1.197,-.667,-.137,.393,1.082,1.723]){
      g.box([s*.582,.995,z],[.079,.629,.058],ink)
    }
    // Teal roofline, pale belt and a gold stripe continue onto the moving doors.
    for(const [z,w] of (s<0?[[-.679,2.146],[1.416,.677]]:[[0,3.51]])){
      side(g,s*.621,.654,z,w,.119,milk)
      side(g,s*.622,.561,z,w,.042,stripe)
    }
    side(g,s*.623,1.322,0,3.493,.03,light)
    for(let row=0;row<4;row++){
      const z=.128-.53*row
      g.box([s*.424,.83,z-.15],[.293,.29,.061],navy)
      // Fill kerb-side seats first. Each arrival changes a visible silhouette.
      const index=s<0?row:row+4
      if(index<passengers)rider(g.group([s*.443,0,z]),index)
    }
    // Two sliding leaves stack over the adjacent panels when the bus stops.
    const center=.74+s*(.163+door*.333)
    g.box([-.63,.761,center],[.024,1.061,.321],ink)
    side(g,-.644,.977,center,.255,.526,'#457c9c')
    side(g,-.645,.513,center,.255,.333,mint)
    side(g,-.646,.561,center,.255,.042,stripe)
    side(g,-.647,.796,center-s*.137,.02,.916,door>.2?light:milk)
    g.box([s*.545,.987,.392],[.092,.645,.075],milk)
    g.box([s*.592,1.077,1.692],[.069,.359,.081],milk)
    g.box([s*.429,.907,-1.756],[.389,.419,.038],'#3e677a')
    g.box([0,.245,s*1.791],[1.116,.13,.087],navy)
    end(g,0,1.339,s*1.808,1.027,.058,stripe)
    end(g,0,.646,s*1.827,1.105,.097,milk)
    end(g,s*.413,.469,1.828,.25,.147,'!#fff4b1')
    end(g,s*.443,.48,-1.828,.158,.207,braking?'!#ff513c':'!#ab212b')
    end(g,s*.443,1.326,-1.811,.098,.065,braking?'!#ff6748':'!#cc3533')
  }
  // Driver, dashboard and a small amber destination display.
  g.box([.303,.847,1.305],[.376,.318,.106],navy)
  rider(g.group([.291,0,1.469]),5)
  g.box([0,.735,1.685],[1.085,.087,.189],ink)
  end(g,0,.445,1.829,.351,.086,ink)
  end(g,0,.447,-1.829,.28,.092,milk)
}
