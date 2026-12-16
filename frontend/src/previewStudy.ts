import type {Item,Journey,Track} from './api'

// The design viewer keeps extra catalogue cards and their completion state per role.
// The signed snapshot and the three-step API completion list stay unchanged.
type PreviewJourney=Journey&{studyPreview?:Record<string,{extra:Item[],done:string[]}>}
type Study={track:Track,done:string[],toggle?:(id:string)=>Journey|undefined}

export function previewStudy(journey:PreviewJourney,track:Track):Study{
  const done=journey.done[track.id]??[]
  const preview=journey.studyPreview?.[track.id]
  if(!preview||location.hostname!=='127.0.0.1'||window.parent===window||
     !['plan','roles'].includes(new URLSearchParams(location.search).get('design')??'')||
     !Array.isArray(preview.extra)||!Array.isArray(preview.done))return {track,done}

  const rest=track.continuation??[]
  const extra=preview.extra
  if(extra.some(item=>!item||!/^dev-\d+$/.test(item.id)||item.url!=='/api/v1/catalog/'+item.id||
      !track.skills.some(s=>s.name===item.skill)))return {track,done}
  const steps=[...track.steps,...extra]
  if(track.steps.length!==3||extra.length!==7||new Set(steps.map(s=>s.id)).size!==10)return {track,done}
  const marked=[...done,...extra.filter(s=>preview.done.includes(s.id)).map(s=>s.id)]
  return {
    track:{...track,steps,continuation:rest.filter(s=>!extra.some(item=>item.id===s.id))},
    done:marked,
    toggle(id){
      if(!steps.some(s=>s.id===id))return
      const next=(ids:string[])=>ids.includes(id)?ids.filter(value=>value!==id):[...ids,id]
      if(track.steps.some(s=>s.id===id))return {...journey,done:{...journey.done,[track.id]:next(done)}}
      return {...journey,studyPreview:{...journey.studyPreview,[track.id]:{...preview,done:next(preview.done)}}}
    }
  }
}
