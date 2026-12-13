/**
 * Bake the native low-cost token atlas offline. From the repository root:
 *   node scripts/bake-table.cjs
 * Set KHNUM_BROWSER to override Playwright's Chromium path.
 * Columns advance from +Z (down on the map) towards +X (right) in 45 degree turns.
 * Each role has idle, walking, striking and fallen rows, in that order.
 */
const {chromium}=require('playwright')
const {build}=require('esbuild')
const {readFile,mkdir,writeFile}=require('node:fs/promises')

async function bake(bytes){
  const {T,RoomEnvironment,GLTFLoader,clone,dress}=window.khnumPainter
  const rig=await new GLTFLoader().parseAsync(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)).buffer,'')
  const roles=['knight','ranger','guard','warden']
  const pitch=.90, span=2.8, anchor=.64, cell=200, cols=8, poses=4
  const width=cols*cell, block=poses*cell
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=block*roles.length
  const context=canvas.getContext('2d',{willReadFrequently:true})
  // Four scissored passes with 32 cells each. Transfer the entire block at once.
  const r=new T.WebGLRenderer({antialias:true,alpha:true})
  r.setPixelRatio(1)
  r.setSize(width,block,false)
  r.setClearColor(0,0)
  r.autoClear=false
  const scene=new T.Scene(), pm=new T.PMREMGenerator(r), room=new RoomEnvironment()
  const env=pm.fromScene(room,.045,.1,20,{size:64})
  scene.environment=env.texture
  scene.environmentIntensity=.32
  pm.dispose()
  room.dispose()
  const rim=new T.DirectionalLight(0x8ee7ff,2.53)
  rim.position.set(-4,5,-7)
  const key=new T.DirectionalLight(0xffdeb2,2.11)
  key.position.set(5,8,5)
  scene.add(new T.HemisphereLight(0xccecff,0xcb9077,1.52),rim,key)
  const base=new T.Mesh(new T.CylinderGeometry(.39,.415,.064,48),new T.MeshStandardMaterial({color:0x29252a,roughness:.55,metalness:.35}))
  base.position.y=.035
  const contact=document.createElement('canvas')
  contact.width=contact.height=128
  const c=contact.getContext('2d'), g=c.createRadialGradient(64,64,0,64,64,64)
  g.addColorStop(0,'#04050afa')
  g.addColorStop(.51,'#01050ad1')
  g.addColorStop(1,'#00000000')
  c.fillStyle=g
  c.fillRect(0,0,128,128)
  const texture=new T.CanvasTexture(contact)
  texture.colorSpace=T.SRGBColorSpace
  const shadow=new T.Mesh(new T.PlaneGeometry(1.46,1.46).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}))
  shadow.position.y=.011
  scene.add(base,shadow)
  // Occlude anything below floor level while retaining transparent surroundings.
  r.clippingPlanes=[new T.Plane(new T.Vector3(0,1,0),0)]
  const camera=new T.OrthographicCamera(-span/2,span/2,span*anchor,-span*(1-anchor),.05,40)
  const feet=new T.Vector3(0,.074,0)
  camera.position.set(0,feet.y+12*Math.sin(pitch),12*Math.cos(pitch))
  camera.lookAt(feet)
  camera.updateMatrixWorld(true)
  const origin=feet.clone().project(camera)
  if(Math.abs(origin.x)>1e-8||Math.abs((1-origin.y)/2-anchor)>1e-8)throw Error('Foot anchor drift')
  const pivot=new T.Group()
  scene.add(pivot)
  for(let roleIndex=0;roleIndex<roles.length;roleIndex++){
    const role=roles[roleIndex], boss=role==='warden'
    const model=clone(rig.scene)
    dress(model,role)
    model.scale.setScalar((boss?1.72:1.4)/1.82)
    model.position.copy(feet)
    pivot.add(model)
    const mixer=new T.AnimationMixer(model)
    const clips=[['Idle',1.1],['Walk',.045],role==='ranger'?['Shoot',.73]:['Attack_Chop',boss?.268:.415],['Death',Infinity]]
    r.setScissorTest(false)
    r.clear(true,true,true)
    r.setScissorTest(true)
    for(let pose=0;pose<poses;pose++){
      const [name,time]=clips[pose]
      const clip=rig.animations.find(a=>a.name===name)
      if(!clip)throw Error('Missing '+name)
      mixer.stopAllAction()
      const action=mixer.clipAction(clip)
      action.setLoop(T.LoopOnce,1)
      action.clampWhenFinished=true
      action.reset().play()
      mixer.update(Math.min(time,clip.duration))
      // The Warden falls well beyond the base. Recenter the final sculpt
      // on the base without moving the anchor or changing its size.
      model.position.z=boss&&pose===3?.567:0
      for(let j=0;j<cols;j++){
        pivot.rotation.y=j*Math.PI/4
        const x=j*cell,y=block-(pose+1)*cell
        r.setViewport(x,y,cell,cell)
        r.setScissor(x,y,cell,cell)
        r.render(scene,camera)
      }
    }
    context.drawImage(r.domElement,0,block*roleIndex)
    mixer.stopAllAction()
    mixer.uncacheRoot(model)
    pivot.remove(model)
    const skins=new Set()
    model.traverse(o=>{if(o.isSkinnedMesh)skins.add(o.skeleton)})
    skins.forEach(s=>s.dispose())
  }
  env.dispose()
  r.dispose()
  const encoded=canvas.toDataURL('image/webp',.91)
  if(!encoded.startsWith('data:image/webp;base64,'))throw Error('WebP encoding unavailable')
  const saved=new Image()
  saved.src=encoded
  await saved.decode()
  if(saved.width!==width||saved.height!==canvas.height)throw Error('Invalid sheet dimensions')
  context.clearRect(0,0,width,canvas.height)
  context.drawImage(saved,0,0)
  const rgba=context.getImageData(0,0,width,canvas.height).data
  let clearance=cell
  const failures=[]
  for(let row=0;row<poses*roles.length;row++){
    for(let col=0;col<cols;col++){
      let margin=cell,count=0
      for(let y=0;y<cell;y++){
        const offset=((row*cell+y)*width+col*cell)*4+3
        for(let x=0;x<cell;x++){
          if(rgba[offset+4*x]===0)continue
          margin=Math.min(margin,x,cell-1-x,y,cell-1-y)
          count++
        }
      }
      if(count<1500||margin<1) failures.push({row,col,margin,count})
      clearance=Math.min(clearance,margin)
    }
  }
  if(failures.length)throw Error('Empty or clipped atlas cells '+JSON.stringify(failures))
  return {data:encoded.split(',')[1],width,height:canvas.height,cells:cols*poses*roles.length,clearance}
}

async function main(){
  const [raw,bundle]=await Promise.all([
    readFile('assets/figures/Bandit.table.glb'),
    build({
      stdin:{resolveDir:process.cwd(),contents:`
        import * as T from 'three'
        import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js'
        import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
        import {clone} from 'three/examples/jsm/utils/SkeletonUtils.js'
        import {dress} from './src/encounter/miniatures.ts'
        window.khnumPainter={T,RoomEnvironment,GLTFLoader,clone,dress}
      `},
      platform:'browser',bundle:true,format:'iife',write:false
    })
  ])
  const browser=await chromium.launch({executablePath:process.env.KHNUM_BROWSER||undefined,
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
  try{
    const page=await browser.newPage()
    page.on('pageerror',console.error)
    page.on('console',m=>{if(m.type()==='error')console.error(m.text())})
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    const {data,...summary}=await page.evaluate(bake,raw.toString('base64'))
    const out=Buffer.from(data,'base64')
    await mkdir('encounter',{recursive:true})
    await writeFile('encounter/table.webp',out)
    console.log('encounter/table.webp',JSON.stringify({...summary,bytes:out.length}))
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
