// Explicit manifest prevents a test world, user asset or stale file from entering the release.
import {zipSync,unzipSync} from 'three/examples/jsm/libs/fflate.module.js'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
const roles=['knight','ranger','guard','warden']
const files=['module.json','dist/module.js','lang/en.json','assets/figures/Bandit.table.glb','encounter/index.html','encounter/board.webp',
  ...roles.flatMap(role=>['webp','glb'].map(ext=>'encounter/'+role+'.'+ext))]
const read=async name=>[name,new Uint8Array(await readFile(name))]
const entries=await Promise.all(files.map(read))
const module=Object.fromEntries(entries.map(([p,data])=>['khnum/'+p,data]))
const manifest=JSON.parse(await readFile('module.json','utf8'))
const license=await readFile('node_modules/three/LICENSE','utf8')
const notices=license+'\nMeshoptimizer decoder\nCopyright (C) 2016-2026, by Arseny Kapoulkine\n'+license.slice(license.indexOf('Permission is hereby granted'))+'\n'+
 await readFile('node_modules/@fontsource/cinzel/LICENSE','utf8')+'\n'+await readFile('node_modules/@fontsource/dm-sans/LICENSE','utf8')
module['khnum/THIRD-PARTY.txt']=new TextEncoder().encode(notices)
module['khnum/SETUP.md']=await readFile('src/encounter-foundry/README.md')
if(!module['khnum/encounter/index.html'].length || !manifest.esmodules.every(name=>module['khnum/'+name]))throw Error('Incomplete runtime')
for(const role of roles) {
  const glb=module['khnum/encounter/'+role+'.glb']
  if(Buffer.from(glb.subarray(0,4)).toString()!=='glTF')throw Error('Invalid GLB '+role)
}
await mkdir('release',{recursive:true})
const zip=zipSync(module,{level:6})
const unpacked=unzipSync(zip)
for (const [name,data] of Object.entries(module))if(!Buffer.from(data).equals(Buffer.from(unpacked[name])))throw Error('Failed ZIP check for '+name)
await writeFile('release/Khnum-Foundry.zip',zip)
await writeFile('release/The-Sunken-Bell.html',module['khnum/encounter/index.html'])
console.log('Packaged',Object.keys(module).length,'files for Khnum',manifest.version)
