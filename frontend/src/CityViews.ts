import type {View} from './CityRender'
import {gateX,highwayX} from './CityDistricts'

export const cityTilt=Math.PI/4
const view=(x:number,y:number,z:number,yaw:number,zoom:number):View=>({x,y,z,yaw,tilt:cityTilt,zoom})
export const cityViews={
  city:['Вся Аврора',view(0,1.6,-34,.075,.106)],
  oldTown:['Старый город',view(0,1.57,-11.2,.22,.275)],
  river:['Мосты через реку',view(62,1.84,-24,-.26,.396)],
  park:['Парк у колеса',view(-62,3.8,-5.4,.18,1.24)],
  heights:['Северный бульвар',view(26,4.1,-84,.49,.59)],
  bend:['Излучина',view(86,2.4,-5.4,-.54,.48)],
  gardens:['Сады на холмах',view(-78,2.25,17.1,.37,.617)],
  arrival:['Въезд по трассе',view(gateX+.5,2.9,11,-.16,1.48)],
  center:['Мэрия и площадь',view(0,1.31,-16.37,.19,1.06)],
  skyline:['Деловой центр',view(-.5,4.52,-32.7,-.29,.686)],
  housing:['Жилой район',view(22.54,2.12,-15.58,-.38,.789)],
  school:['Школа и детсад',view(-22.8,1.18,-16.9,.26,1.245)],
  education:['Университет и колледж',view(-.7,1.92,-18.48,-.10,.864)],
  village:['Частный сектор',view(-23,1,.04,.48,.82)],
  market:['Магазины',view(23.18,1.16,1.88,Math.PI+.11,1.55)],
  west:['Западная АЭС',view(-39.52,2.67,-27.65,.3,1.33)],
  east:['Восточная АЭС',view(39.62,2.71,-27.65,-.31,1.33)],
  grid:['Подстанция у порта',view(-6.11,1.90,2.94,-.34,1.96)],
  street:['Улица у озера',view(0,.74,1.58,.506,1.38)],
  port:['Порт и маяк',view(10.23,1.62,11.44,.32,.846)],
  jetty:['Рыбацкий причал',view(.94,.88,10.48,.29,1.41)]
} as const
export const venues=['project','second','third'] as const
export type District=keyof typeof cityViews|typeof venues[number]|'line'|'follow'|'waterway'
export const steps:District[]=['arrival','grid','street','jetty','city']

export function driveIn(t:number):View{
  const k=1-(1-t)**2
  const to=cityViews.arrival[1]
  const z=33+(to.z-33)*k
  const mix=(start:number,end:number)=>start+(end-start)*k
  return view(highwayX(z)+(to.x-gateX)*k,mix(1.42,to.y),z,mix(-.303,to.yaw),mix(.85,to.zoom))
}
