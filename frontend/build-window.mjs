// Isolated preview entry, never included by npm run build or the production server.
import {build} from 'vite'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {copyFile} from 'node:fs/promises'
import react from '@vitejs/plugin-react'

const root=fileURLToPath(new URL('.',import.meta.url))
const preview=resolve(root,'../tmp/window-preview')
// Keep the published window and its hashed bundles intact when iterating on clear glass.
const clear=process.argv.includes('--clear')
const outDir=clear?resolve(preview,'clear'):preview
await build({configFile:false,envFile:false,root,base:clear?'/clear/':'/',plugins:[react()],logLevel:'warn',build:{
  outDir,emptyOutDir:false,
  rollupOptions:{input:{window:resolve(root,'window.html'),calendar:resolve(root,'calendar.html')}}
}})
await copyFile(resolve(outDir,'window.html'),resolve(preview,clear?'clear.html':'index.html'))
console.log('Готово · '+outDir)
