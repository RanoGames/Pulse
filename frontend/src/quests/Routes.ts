import {artsRoutes,artsLife} from './ArtsLife'
import {dataRoutes,dataLife} from './DataLife'
import {opsRoutes,opsLife} from './OpsLife'
import {techRoutes,techLife} from './TechLife'

export type Itinerary={
  names:[string,string,string]
  stops:string
  changes:string[]
  traffic:'van'|'bike'|'tram'|'bus'|'robot'|'taxi'
}
export const routes:Record<number,Itinerary>={...artsRoutes,...dataRoutes,...techRoutes,...opsRoutes}
export const activity=(id:number)=>artsRoutes[id]?artsLife:dataRoutes[id]?dataLife:techRoutes[id]?techLife:opsLife
export const stopFor=(id:number,step:number)=>Number(routes[id].stops[Math.min(9,step)])
