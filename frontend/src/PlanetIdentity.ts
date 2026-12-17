import {createContext,useContext} from 'react'
import {demoStudent,partnerSuffix} from './demoStudent'

// A cosmetic 128-bit seed. It is independent of the signed plan, analytics,
// interview answers and cabinet access key.
export const PlanetOwner=createContext('')
export function usePlanetSeed(){return useContext(PlanetOwner)}
export function newPlanetSeed(){
  const bytes=crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
}
export function validSeed(value:unknown):value is string{
  return typeof value==='string'&&/^[a-f0-9]{32}$/.test(value)
}

const prefix=demoStudent?'pulse.demo.planet.':'pulse'+partnerSuffix+'.planet.'
const guestKey=prefix+'guest.v1',accountKey=prefix+'account.v1'
function guestStore(){return demoStudent?sessionStorage:localStorage}

export function isAccountPlanet(seed:string){
  try{return sessionStorage.getItem(accountKey)===seed}catch{return false}
}

export function guestPlanet(fallback?:string){
  try{
    const previous=guestStore().getItem(guestKey)
    if(validSeed(previous))return previous
    const seed=fallback||newPlanetSeed()
    guestStore().setItem(guestKey,seed)
    return seed
  }catch{return fallback||newPlanetSeed()}
}

export function initialPlanet(embedded:boolean,signedIn:boolean){
  if(embedded)return newPlanetSeed()
  if(signedIn){
    try{
      const cached=sessionStorage.getItem(accountKey)
      if(validSeed(cached))return cached
    }catch{/* The cabinet will supply its copy. */}
  }
  return guestPlanet()
}

// Keep a signed-in planet only for the lifetime of this tab's cabinet session.
// Retire a guest planet adopted on signup so the next user gets a new one.
export function switchPlanet(seed?:string){
  try{
    if(validSeed(seed)){
      sessionStorage.setItem(accountKey,seed)
      if(guestStore().getItem(guestKey)===seed)guestStore().setItem(guestKey,newPlanetSeed())
    }else sessionStorage.removeItem(accountKey)
  }catch{/* Storage is optional. */}
  return validSeed(seed)?seed:guestPlanet()
}
