// Build an optional local performance check from the exact single-file adventure.
import {readFile,writeFile} from 'node:fs/promises'
const html=await readFile('encounter/index.html','utf8')
if(!html.includes('khnumLab'))throw Error('Build the encounter first')
const script=`
<aside id="tester" style="position:fixed;inset:0;display:grid;place-items:center;background:#04111796;z-index:20">
 <div id="panel" style="max-width:min(600px,94vw);max-height:96vh;overflow:auto;padding:24px;border:1px solid #b19860;background:#0b1a20f5;border-radius:6px">
  <div class="caps">Khnum &nbsp; / &nbsp; Local diagnostics</div>
  <h3 style="margin-top:12px">The Sunken Bell</h3>
  <p id="about">Check the two live 3D settings and the fixed camera on this device. Keep this tab visible. Each test takes about ten seconds after warmup. Results stay in this browser.</p>
  <div id="stats"></div>
  <button id="measure">Run check</button> <button id="save" hidden>Save results</button>
 </div>
</aside>
<script>
(async()=>{
 const by=id=>document.getElementById(id)
 const measure=by('measure'),panel=by('tester'),stats=by('stats'),note=by('about'),save=by('save')
 const api=window.khnumLab
 measure.disabled=true
 try{await api.ready}catch(e){note.textContent='WebGL 2 did not start. Check your browser graphics settings.';return}
 measure.disabled=false
 const raf=()=>new Promise(r=>requestAnimationFrame(r))
 const gl=by('world').getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info')
 const chip=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)
 note.textContent+=' Renderer · '+chip
 let report
 save.onclick=()=>{
   const data=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
   const a=document.createElement('a');a.href=data;a.download='Khnum-local-results.json';a.click()
   setTimeout(()=>URL.revokeObjectURL(data),1000)
 }
 measure.onclick=async()=>{
  measure.disabled=true;save.hidden=true
  panel.style.placeItems='start center';panel.style.background='transparent'
  by('hud').style.visibility='hidden'
  report={renderer:chip,viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,source:'The Sunken Bell · standalone · browser callbacks',windows:[]}
  stats.replaceChildren()
  let interrupted=false
  const mark=()=>{interrupted=true}
  document.addEventListener('visibilitychange',mark)
  window.addEventListener('resize',mark)
  try{
   for(const [name,quality,count] of [['Live 3D · low','low',5],['Live 3D · high','high',5],['Table · 30 figures','table',30]]){
    await api.reset()
    api.quality(quality)
    if(count===30)await api.stress(30,true)
    note.textContent='Warming up '+name+'. Keep the window visible.'
    await new Promise(r=>setTimeout(r,2200))
    if(api.metrics().quality!==quality)throw Error('Build the package with Table assets included first.')
    const begin=await raf()
    let last=begin,n=0,counter=api.metrics().frames
    const intervals=[]
    while(last-begin<9000){
      if(interrupted)throw Error('The window changed. Repeat the check with this tab in front.')
      if(quality!=='table')api.orbit(.5*Math.sin((last-begin)/1400))
      const now=await raf()
      intervals.push(now-last);last=now
      if((n++%10)===0)note.textContent=name+'   ·   '+Math.min(100,Math.floor((now-begin)/90))+'%'
      if(n>=3&&last-begin>5000&&n<7)break
    }
    intervals.sort((a,b)=>a-b)
    const q=p=>Number(intervals[Math.ceil(p*n)-1].toFixed(2))
    report.windows.push({name,callbacks:n,p50ms:q(.5),p95ms:q(.95),p99ms:q(.99),elapsedMs:last-begin,changedFrames:api.metrics().frames-counter,metrics:api.metrics()})
   }
   note.textContent='Browser callback intervals on '+chip+'. Lower is better. Around 16.7 ms corresponds to 60 Hz, 33.3 ms to 30 Hz. Fewer than 100 samples give weak tail estimates. These are standalone results.'
   for(const w of report.windows){
     const row=document.createElement('p')
     row.textContent=w.name+'  ·  median '+w.p50ms+' ms  ·  p95 '+w.p95ms+' ms  ·  '+w.callbacks+' samples'
     stats.append(row)
   }
   save.hidden=false
  }catch(e){note.textContent=e.message}
  finally{
   document.removeEventListener('visibilitychange',mark);window.removeEventListener('resize',mark)
   api.quality('auto');await api.reset();panel.style.placeItems='center';panel.style.background='#04111796'
   by('hud').style.visibility=''
   measure.disabled=false;measure.textContent='Run again'
  }
 }
})()
</script>`
const init='<script>if(!new URLSearchParams(location.search).has("lab"))location.replace(location.href.split("?")[0].split("#")[0]+"?lab=1")</script>'
await writeFile('release/Khnum-Device-Check.html',html.replace('<head>','<head>'+init).replace('</body>',()=>script+'</body>'))
