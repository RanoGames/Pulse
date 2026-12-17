// Run from the frontend folder with node build-crystal.mjs. The desktop
// prototype can open via file:// with no local web server or remote assets.
import {build} from 'vite'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'

const root=fileURLToPath(new URL('.',import.meta.url))
const result=await build({configFile:false,root,publicDir:false,envFile:false,base:'./',logLevel:'error',
  esbuild:{jsx:'automatic'},build:{write:false,assetsInlineLimit:1000000,cssCodeSplit:false,
    rollupOptions:{input:resolve(root,'src/crystal/main.tsx'),output:{format:'iife',inlineDynamicImports:true}}}})
const outputs=result.output
const css=outputs.find(row=>row.type==='asset'&&row.fileName.endsWith('.css'))
const js=outputs.find(row=>row.type==='chunk'&&row.isEntry)
if(!css||!js||outputs.length!==2)throw new Error('Expected single-file styles and script')
const html=(await readFile(resolve(root,'crystal.html'),'utf8'))
  .replace('</head>',()=>'<style>'+css.source+'</style></head>')
  .replace(/<script[^>]+><\/script>/,()=>'<script>'+js.code.replaceAll(/<\/script/gi,'<\\/script')+'</script>')
const out=resolve(root,'../output')
await mkdir(out,{recursive:true})
await writeFile(resolve(out,'Pulse-Glass.html'),html)
console.log('Pulse-Glass.html · '+Math.round(Buffer.byteLength(html)/1024)+' KB')
