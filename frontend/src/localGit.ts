// The file picker stays on the device. Only fixed labels and counts leave it.
const extensions:Record<string,string>={
  py:'Python',js:'JavaScript',jsx:'JavaScript',mjs:'JavaScript',cjs:'JavaScript',ts:'TypeScript',tsx:'TypeScript',
  java:'Java',go:'Go',rs:'Rust',kt:'Kotlin',cs:'C#',c:'C',cpp:'C++',php:'PHP',dart:'Dart',rb:'Ruby',swift:'Swift',
  vue:'Vue',svelte:'Svelte',sql:'SQL',html:'HTML',ipynb:'Jupyter',r:'R',scala:'Scala'
}
const skip=/(^|\/)(?:\.git|\.env[^/]*|\.aws|\.ssh|\.venv|\.cache|\.idea|\.next|\.vscode|__pycache__|node_modules|coverage|build|dist|target|vendor|venv|third_party|secrets?|credentials?)(?:\/|$)/
const secrets=/(?:password|credentials?|tokens?|private[-_]?key|secrets?|\.pem$|\.key$|\.pfx$)/
export type Inventory={languages:Record<string,number>,flags:string[],modules:number,truncated:boolean}
export function localInventory(files:ArrayLike<Pick<File,'webkitRelativePath'|'name'>>):Inventory{
  const languages:Record<string,number>={},flags=new Set<string>(),modules=new Set<string>()
  for(let i=0;i<Math.min(files.length,50000);i++){
    const file=files[i]
    const path=(file.webkitRelativePath.split('/').slice(1).join('/')||file.name).toLowerCase()
    const name=path.split('/').at(-1)??''
    if(skip.test(path)||secrets.test(path)||/(?:\.min\.js|\.d\.ts|\.bundle\.js)$/.test(name))continue
    const ext=name.includes('.')?name.split('.').at(-1)!:''
    const code=Object.hasOwn(extensions,ext)
    if(code){
      const lang=extensions[ext]
      languages[lang]=(languages[lang]??0)+1
      modules.add(path.slice(0,path.lastIndexOf('/')+1))
    }
    if(name.startsWith('readme'))flags.add('docs')
    if(code&&(/(^|\/)(tests?|__tests__|spec)\//.test(path)||/^test_|[._](test|spec)\.|tests?\.(java|kt|cs)$/.test(name)))flags.add('test')
    if(/(^|\/)\.github\/workflows\/.*\.ya?ml$/.test(path)||['.gitlab-ci.yml','jenkinsfile','.travis.yml'].includes(name))flags.add('ci')
    if(['package.json','requirements.txt','pyproject.toml','go.mod','cargo.toml','pom.xml','gemfile','pubspec.yaml','build.gradle','build.gradle.kts','composer.json'].includes(name)||ext==='csproj')flags.add('deps')
    if(['dockerfile','compose.yml','compose.yaml','docker-compose.yml','docker-compose.yaml'].includes(name))flags.add('container')
    if(['openapi.yaml','openapi.yml','openapi.json','swagger.json','swagger.yml'].includes(name))flags.add('api')
    if(['tsx','vue','jsx','svelte'].includes(ext))flags.add('web')
    if(ext==='sql'||code&&path.split('/').includes('migrations'))flags.add('db')
  }
  return {languages,flags:[...flags],modules:modules.size,truncated:files.length>50000}
}
