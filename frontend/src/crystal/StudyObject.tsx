import {useId} from 'react'

// Each material has a highlight, a body colour, a shaded edge and a deep side.
const resin={
  sky:    ['#b2eaff','#5bb6fd','#397fe0','#2053a7'],
  honey:  ['#fff8bf','#ffdf67','#ffb43f','#de8135'],
  violet: ['#e4d7ff','#b398ff','#9463fa','#643fc7'],
  lilac:  ['#f5e5ff','#c6a9ff','#a37df6','#7248bd'],
  pink:   ['#ffcced','#ff89bb','#e95594','#bf427e'],
  coral:  ['#ffded1','#ff988f','#ff6773','#d54366'],
  peach:  ['#fff3d4','#ffcbac','#ff987e','#ed686f'],
  mint:   ['#c5ffe1','#6fe5b4','#36c792','#1d9676'],
  aqua:   ['#acfff5','#51e3ce','#2bc9bd','#0d898c'],
  orange: ['#ffdfb6','#ff9971','#fa6d55','#d0494b']
}
type Material=keyof typeof resin
const materials:Record<string,Material[]>={
  python:['sky','honey'],data:['lilac','violet'],design:['pink','coral','peach'],
  web:['mint'],sql:['aqua'],git:['orange']
}

export function StudyObject({id}:{id:string}){
  const uid=useId()
  const paint=(name:string)=>'url(#'+uid+name+')'
  const tones=materials[id]
  if(!Array.isArray(tones))return null

  function solid(d:string,material:Material,depth=4){
    return <>
      <path d={d} transform={`translate(${-depth*.65} ${depth})`} fill={paint(material+'Side')}/>
      <path d={d} fill={paint(material)} stroke={paint('edge')} strokeWidth="1.5"/>
    </>
  }
  function snake(material:Material){
    return <>
      {solid('M28 29V24Q28 14 43 14Q58 14 58 24V34Q58 42.8 49 42.8H36Q26 42.8 26 54V58H22Q12 58 12 44Q12 31.6 22 31.6H43A1.3 1.3 0 0 0 43 29Z',material,0)}
      <circle cx="35.6" cy="21.8" r="3.1" fill="#fff"/>
    </>
  }
  function chartBar(x:number,y:number,h:number,tone:Material){
    return <g transform={`translate(${x} ${y})`}>
      {solid(`M0 6Q0 0 6 0H10Q16 0 16 6V${h-5}Q16 ${h} 10 ${h}H6Q0 ${h} 0 ${h-6}Z`,tone)}
      <path d="M1 6Q1 1 6 1H10Q14 1 15 5L12 6H5Z" fill="#fff" opacity=".22"/>
      <path d={`M13 6V${h-6}`} opacity=".34" stroke="white" strokeWidth="1.6" strokeLinecap="round"/>
    </g>
  }
  function plate(y:number,tone:Material){
    return <g transform={`translate(0 ${y})`}>
      {solid('M17 25L38 14Q44 11 50 14L71 25Q79 29 71 33L50 44Q44 47 38 44L17 33Q9 29 17 25Z',tone,5)}
      <path d="M17 31Q13 29 17 27L39 15Q44 12 50 15L64 22Q39 19 17 31Z" fill="#fff" opacity=".26"/>
    </g>
  }
  function disk(y:number){
    return <g transform={`translate(0 ${y})`}>
      <ellipse cx="44" cy="24" rx="24.8" ry="9.5" fill="#109591"/>
      <path d="M18 22V35C18 49 70 49 70 35V22C70 36 18 36 18 22Z" fill={paint('cylinder')} stroke={paint('edge')} strokeWidth="1.1"/>
      <ellipse cx="44" cy="22" rx="26" ry="9.5" fill={paint('aqua')} stroke="#e5fffa" strokeOpacity=".73" strokeWidth="1.3"/>
      <path d="M20 22C22 14 54 11 66 19C53 16 30 17 20 22Z" fill="white" opacity=".4"/>
      <circle cx="27" cy="35" r="2" fill="#f3ffff"/>
    </g>
  }

  return <svg className="studyObject" width="76" height="76" viewBox="0 0 88 88" overflow="visible" aria-hidden="true" focusable="false">
    <defs>
      {tones.map(t=><linearGradient key={t} id={uid+t} x1=".83" x2=".24" y1="0" y2="1">
        <stop stopColor={resin[t][0]}/><stop offset=".43" stopColor={resin[t][1]}/>
        <stop offset=".91" stopColor={resin[t][2]}/><stop offset="1" stopColor={resin[t][1]}/>
      </linearGradient>)}
      {tones.map(t=><linearGradient key={t} id={uid+t+'Side'} x1="0" x2=".92" y1="0" y2=".5">
        <stop stopColor={resin[t][1]}/><stop offset=".24" stopColor={resin[t][2]}/>
        <stop offset=".49" stopColor={resin[t][3]}/><stop offset="1" stopColor={resin[t][2]}/>
      </linearGradient>)}
      <linearGradient id={uid+'edge'} x1=".8" x2=".21" y1=".05" y2="1">
        <stop stopColor="white" stopOpacity=".94"/><stop offset=".45" stopColor="white" stopOpacity=".38"/>
        <stop offset="1" stopColor="white" stopOpacity=".03"/>
      </linearGradient>
      {id==='sql'&&<linearGradient id={uid+'cylinder'}>
        <stop stopColor="#39c7bc"/><stop offset=".13" stopColor="#14a6a7"/>
        <stop offset=".46" stopColor="#28c9bd"/><stop offset=".81" stopColor="#8ef9da"/>
        <stop offset="1" stopColor="#44d8bf"/>
      </linearGradient>}
      <filter id={uid+'cast'} x="-80%" y="-50%" width="240%" height="230%" colorInterpolationFilters="sRGB">
        <feDropShadow dx="-8" dy="11" stdDeviation="7" floodColor={resin[tones[0]][3]} floodOpacity=".33"/>
        <feDropShadow dx="-2.5" dy="4" stdDeviation="3" floodColor="#163341" floodOpacity=".16"/>
      </filter>
    </defs>
    <g filter={paint('cast')}>
      {id==='python'&&<g transform="translate(2 -2) rotate(-8 44 44)">
        <path d="M27 29Q27 14 43 14T59 29Q76 29 76 44T59 59Q59 74 43 74T27 59Q12 59 12 44T27 29Z"
          fill={paint('skySide')} transform="translate(-2.7 4)"/>
        <path d="M60 28C82 26 82 59 60 59C63 79 30 79 30 62V51L44 46Z"
          fill={paint('honeySide')} transform="translate(-2.7 4)"/>
        {snake('sky')}
        <g transform="rotate(180 44 44)">{snake('honey')}</g>
        <path d="M30 22C31 12 55 13 56 21Q43 16 30 22" fill="white" opacity=".24"/>
      </g>}
      {id==='data'&&<g transform="rotate(-7 44 44) translate(2 -2)">
        {chartBar(16,44,24,'lilac')}
        {chartBar(36,29,39,'violet')}
        {chartBar(56,15,53,'lilac')}
      </g>}
      {id==='design'&&<g transform="translate(2 -2) rotate(-7 44 44)">
        {plate(28,'pink')}{plate(14,'coral')}{plate(0,'peach')}
      </g>}
      {id==='web'&&<g transform="translate(2 -2) rotate(-8 44 44)">
        {solid('M14 30Q14 19 25 19H63Q74 19 74 30V58Q74 69 63 69H25Q14 69 14 58Z','mint',5)}
        <path d="M15 33V30Q15 20 25 20H63Q73 20 73 30V33Z" fill="white" opacity=".32"/>
        {[23,30,37].map(x=><circle key={x} cx={x} cy="26.8" r="2" fill="white" opacity=".95"/>)}
        <path d="M34 43L25.5 50L34 57 M47 40L41 60 M54 43L62.5 50L54 57" fill="none" stroke="#fff" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round"/>
      </g>}
      {id==='sql'&&<g transform="rotate(-7 44 44)">
        {disk(30)}{disk(15)}{disk(0)}
      </g>}
      {id==='git'&&<g transform="translate(2 -2) rotate(-6 44 44)">
        {solid('M38 15Q44 9 50 15L73 38Q79 44 73 50L50 73Q44 79 38 73L15 50Q9 44 15 38Z','orange',4)}
        <path d="M21 34L39 16Q44 11 49 16L60 27Q37 24 21 34Z" fill="white" opacity=".14"/>
        <path d="M31.8 21.3L57 46.5 M43.7 33.2V58" stroke="#fff" strokeWidth="4.6" fill="none"/>
        <g fill="#fff"><circle cx="43.7" cy="33.2" r="5.6"/><circle cx="57" cy="46.5" r="5.6"/><circle cx="43.7" cy="58" r="5.6"/></g>
      </g>}
    </g>
  </svg>
}
