import type {Dialogue,Journey} from './api'

export type ChatScope={tracks:string[],linked:string[]}
// Only tracks and linked already used by an accepted turn belong in the archive.
export type ChatThread=ChatScope&{id:string,updated:number,messages:Dialogue[],draftScope?:ChatScope}
export type ChatBook={threads:ChatThread[],active?:string}

export function chatBook(j:Journey):ChatBook{
  if(j.chats)return j.chats
  // Older drafts kept a single conversation per profession.
  const threads=Object.entries(j.history??{}).filter(([,messages])=>messages.length>0)
    .map(([track,messages])=>({id:'old-'+track,tracks:[track],linked:[],messages,updated:0}))
  return {threads,active:threads.find(x=>x.tracks[0]===j.selected)?.id}
}
export function activeThread(j:Journey){
  const book=chatBook(j)
  return book.threads.find(x=>x.id===book.active)
}
export function threadName(thread:ChatThread){
  return thread.messages.find(x=>x.role==='user')?.text.trim().replace(/\s+/g,' ').slice(0,80)||'Новый чат'
}
export function chatId(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
}
export function updatedBook(book:ChatBook,thread:ChatThread):ChatBook{
  return {threads:[thread,...book.threads.filter(x=>x.id!==thread.id)],active:thread.id}
}
export function removeThread(book:ChatBook,id:string):ChatBook{
  return {
    active:book.active===id?undefined:book.active,
    threads:book.threads.filter(x=>x.id!==id).map(x=>({
      ...x,linked:x.linked.filter(key=>key!==id),
      draftScope:x.draftScope&&{...x.draftScope,linked:x.draftScope.linked.filter(key=>key!==id)}
    }))
  }
}

// Link by reference. Never copy a linked conversation into another archive.
// The server accepts at most 12 turns. Always leave room for this chat.
export function recentTurns(book:ChatBook,linked:string[],messages:Dialogue[]){
  const extra=linked.slice(0,3).flatMap(id=>book.threads.find(x=>x.id===id)?.messages.slice(-2)??[])
  return [...extra,...messages.slice(-Math.min(8,12-extra.length))].map(({role,text})=>({
    role,text:Array.from(text).slice(0,1800).join('')
  }))
}
