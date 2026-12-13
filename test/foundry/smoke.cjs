/**
 * Chromium + real PixiJS v7/Three.js, a mock Foundry v14 hook host, and the
 * actual table GLB (the Warden in full mode). Run from the package root with Playwright installed:
 *     node test/foundry/smoke.cjs
 * KHNUM_BROWSER overrides the Chromium path. KHNUM_FULL_IFRAME=1 serves
 * encounter/index.html after npm run encounter:build instead of a dummy frame.
 * This is a lifecycle check, not a licensed Foundry integration or GPU test.
 */
const assert=require("node:assert/strict")
const full=process.env.KHNUM_FULL_IFRAME==="1"
const {createRequire} = require("node:module"), {resolve}=require("node:path")
const req=createRequire(resolve("package.json"))
const {chromium}=req("playwright"),{build}=req("esbuild"),fs=require("node:fs")
;(async()=> {
  const {outputFiles} = await build({entryPoints:["src/module.ts"],bundle:true,platform:"browser",write:false,format:"iife"})
  const browser=await chromium.launch({executablePath:process.env.KHNUM_BROWSER || undefined,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"]})
  try{
    const errors=[]
    const page=await browser.newPage({viewport:{width:800,height:540}})
    page.on("pageerror",error=>errors.push(error.message))
    page.on("console",m=>{if (["warning","error"].includes(m.type())) console.warn(m.text())})
    const loads=[]
    await page.route("**/*",route=>{
      const u=new URL(route.request().url())
      if (u.origin !== 'http://probe.test') return route.abort()
      loads.push(u.pathname+u.search); console.log("opening",u.pathname+u.search)
      if(u.pathname==="/vtt/x.glb")return route.fulfill({body:fs.readFileSync(full?"encounter/warden.glb":"assets/figures/Bandit.table.glb"),contentType:"model/gltf-binary"})
      if (u.pathname.endsWith("index.html")&&full)return route.fulfill({body:fs.readFileSync("encounter/index.html"),contentType:"text/html"})
      return route.fulfill({body:"<!doctype html><body><button id='stop'>Foundry</button></body>",contentType:"text/html"})
    })
    await page.goto("http://probe.test/")
    await page.addScriptTag({path:resolve('node_modules/pixi.js/dist/pixi.min.js')})
    await page.evaluate(()=>{
      const app=new PIXI.Application({width:768,height:640,autoStart:false,antialias:true,resolution:1})
      document.body.appendChild(app.view)
      const scene={id:"s1",tokenVision:true,walls:[],grid:{size:200},width:1800,height:1400,padding:0,flags:{khnum:{sunkenBell:{kind:"scene",sceneId:"s1"}}}}
      const tokens=Array.from({length:9},(_,i)=>{
        const mesh=new PIXI.Sprite(PIXI.Texture.WHITE)
        mesh.width=50;mesh.height=50;mesh.position.set(40+80*i,120)
        app.stage.addChild(mesh)
        return {id:"a"+i,isVisible:true,visible:true,center:{x:mesh.x,y:mesh.y},w:50,h:50,
          document:{flags:{khnum:{sunkenBell:{key:i===0?"knight":i===8?"warden":"unmapped"}}},id:"a"+i,rotation:45*i,parent:scene,hidden:i===8,level:"one",getFlag:(_,name)=>name==="model"?(i===8?"secret.glb":"x.glb"):undefined,width:0.5,height:0.5},
          mesh,actor:{system:{attributes:{hp:{value:10,max:10}}}}}
      })
      const module={}, settings={}, hookMap=new Map()
      Object.assign(window,{
        canvas:{ready:true,app,visibility:{initialized:true,testVisibility:()=>true},stage:app.stage,scene,tokens:{placeables:tokens,get:id=>tokens.find(t=>t.id===id)},grid:{size:100},level:{id:"one"}},
        Hooks:{on(name,f){if(!hookMap.has(name))hookMap.set(name,new Set());hookMap.get(name).add(f);return f},once(name,f){this.on(name,f)},off(name,f){hookMap.get(name).delete(f)}},
        hook:(name,...a)=>{for(const f of hookMap.get(name)||[])f(...a)},
        game:{modules:{get:()=>module},system:{id:"pf2e"},user:{isGM:false},settings:{get:(_,name)=>settings[name],register:(_,name,opts)=>settings[name]=opts.default}},
        foundry:{utils:{getRoute:s=>"/vtt/"+s}},ui:{notifications:{warn:console.warn}},
        module,hookMap,app,tokens})
    })
    await page.addScriptTag({content:outputFiles[0].text})
    assert.deepEqual(await page.evaluate(()=>{
      hook("init")
      const controls={tokens:{tools:{}}}
      hook("getSceneControlButtons",controls)
      hook("canvasReady")
      Object.assign(window,{tools:controls.tokens.tools,api:module.api})
      return Object.keys(tools)
    }), ["khnumPlay","khnumLive"])
    await page.waitForFunction(()=>{
      api.binding.tick(.27)
      app.render()
      return tokens.slice(0,8).every(t=>t.mesh.texture!==PIXI.Texture.WHITE)
    })
    const rendered=await page.evaluate(()=>({
      size:api.binding.sheet.size,w:api.binding.sheet.canvas.width,h:api.binding.sheet.canvas.height,
      frames:tokens.slice(0,8).map(t=>[t.mesh.texture.baseTexture.height,t.mesh.texture.frame.y,t.mesh.texture._uvs.y0,t.mesh.texture._uvs.y2,t.mesh.width]),
      hiddenNative:tokens[8].mesh.texture===PIXI.Texture.WHITE,
      gl:app.renderer.gl.getError()
    }))
    assert.equal(rendered.size,8)
    assert.equal(rendered.gl,0)
    assert.equal(rendered.hiddenNative,true)
    assert.deepEqual([rendered.w,rendered.h],[1152,384])
    for (const [i,frame] of rendered.frames.entries()) {
      assert.deepEqual(frame,i<6?[384,0,0,0.5,130]:[384,192,0.5,1,130])
    }
    assert.deepEqual(await page.evaluate(()=>{
      tools.khnumPlay.onChange();api.openEncounter()
      return [!!api.binding,document.querySelectorAll("iframe").length,tokens[0].mesh.texture===PIXI.Texture.WHITE]
    }),[false,1,true])
    const child=page.frames().find(f=>f.parentFrame())
    await child.waitForURL("http://probe.test/vtt/modules/khnum/encounter/index.html")
    await child.waitForLoadState("load");console.log("play frame loaded")
    if (full) {
      await child.waitForFunction(()=>document.getElementById("loading").hidden)
      assert.ok(await child.evaluate(()=>document.getElementById("recovery").hidden && !document.body.classList.contains("live")))
    }
    await child.evaluate(()=>setTimeout(()=>window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"})),10))
    await page.waitForFunction(()=>api.binding && !document.querySelector("dialog"))
    assert.deepEqual(await page.evaluate(()=>{
      tools.khnumLive.onChange()
      return [!!api.binding,document.querySelector("iframe").src,hookMap.get("canvasReady").size]
    }),[false,"http://probe.test/vtt/modules/khnum/encounter/index.html?live=1",2])
    const live=page.frames().find(f=>f.parentFrame())
    await live.waitForURL("http://probe.test/vtt/modules/khnum/encounter/index.html?live=1")
    await live.waitForLoadState("load");console.log("live frame loaded")
    if (full) {
      await live.waitForFunction(()=>document.getElementById("loading").hidden && document.body.classList.contains("live"))
      assert.ok(await live.evaluate(()=>document.getElementById("recovery").hidden))
      assert.deepEqual(await page.evaluate(()=>api.readSunkenBellState().tokens.map(t=>t.key)),["knight"])
    }
    assert.deepEqual(await page.evaluate(()=>{
      hook("canvasTearDown")
      return [!!api.binding,document.querySelectorAll("dialog,iframe").length,hookMap.get("canvasReady").size]
    }),[false,0,1])
    assert.deepEqual(errors,[])
    assert.ok(!loads.some(url=>url.includes("secret")))
    console.log("Mock Foundry host passed", {full, rendered, loads})
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
