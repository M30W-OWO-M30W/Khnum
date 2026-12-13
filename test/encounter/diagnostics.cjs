// Portable browser probe. Functions evaluated in the page have no Node dependencies.
// rAF timestamps measure scheduling. They cannot establish compositor presentation or GPU time.
'use strict';

function observePage() {
  const events = window.__khnumEvents = [];
  for (const kind of ['webglcontextcreationerror', 'webglcontextlost', 'webglcontextrestored']) {
    window.addEventListener(kind, (e) => events.push({
      type: e.type, ms: performance.now(), status: e.statusMessage || ''
    }), true);
  }
}

function environment() {
  const canvas = document.querySelector('#world');
  const gl = canvas?.getContext('webgl2');
  if (!gl || gl.isContextLost()) throw Error('No live WebGL2 rendering canvas');
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  const vendor = gl.getParameter(debug ? debug.UNMASKED_VENDOR_WEBGL : gl.VENDOR);
  const software = /swiftshader|llvmpipe|softpipe|software|lavapipe|microsoft basic render|\bwarp\b/i.test(renderer);
  return {
    renderer, vendor, adapter: software ? 'software' : debug ? 'hardware-candidate' : 'unknown',
    version: gl.getParameter(gl.VERSION), maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
    buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
    visible: document.visibilityState === 'visible', events: window.__khnumEvents,
    userAgent: navigator.userAgent, threads: navigator.hardwareConcurrency
  };
}

async function sampleWindow({ seconds, orbit }) {
  const app = window.khnumLab;
  const metrics = () => app.metrics();
  const observers = [];
  const observations = {};
  for (const type of ['longtask', 'long-animation-frame']) {
    if (!PerformanceObserver.supportedEntryTypes.includes(type)) continue;
    const entries = observations[type] = [];
    const capture = records => {
      for (const e of records) entries.push({ at: e.startTime, duration: e.duration });
    };
    const observer = new PerformanceObserver(list => capture(list.getEntries()));
    observer.observe({ type });
    observers.push({ observer, capture });
  }
  const next = () => new Promise(resolve => requestAnimationFrame(resolve));
  const intervals = [], renderIntervals = [];
  let hidden = false;
  const changed = () => { hidden = true; };
  document.addEventListener('visibilitychange', changed);
  const started = await next();
  const first = metrics();
  const canvas = document.querySelector('#world') || document.querySelector('canvas');
  const resolution = (now, snapshot) => ({
    atMs: now - started, quality: snapshot.quality, width: canvas.width, height: canvas.height
  });
  const resolutionLog = [resolution(started, first)];
  const firstNow = performance.now();
  const heap = () => performance.memory?.usedJSHeapSize ?? null;
  const beforeHeap = heap();
  const peaks = { calls: 0, triangles: 0, geometries: 0, textures: 0 };
  let last = started, lastRendered = started, frame = first.frames, changedTicks = 0, timerRewinds = 0;
  if (document.hidden) hidden = true;
  while (last - started < seconds * 1000) {
    if (orbit) app.orbit(0.60 * Math.sin((last - started) / 1300));
    const now = await next();
    const snapshot = metrics();
    const previous = resolutionLog[resolutionLog.length-1];
    if (previous.quality !== snapshot.quality || previous.width !== canvas.width || previous.height !== canvas.height)
      resolutionLog.push(resolution(now, snapshot));
    if (snapshot.frames > frame) {
      changedTicks++;
      renderIntervals.push(now - lastRendered);
      lastRendered = now;
    }
    if (snapshot.frames < frame) timerRewinds++;
    frame = snapshot.frames;
    for (const key in peaks) peaks[key] = Math.max(peaks[key], snapshot[key]);
    intervals.push(now - last);
    last = now;
  }
  const lastNow = performance.now();
  const final = metrics();
  document.removeEventListener('visibilitychange', changed);
  for (const { observer, capture } of observers) {
    capture(observer.takeRecords());
    observer.disconnect();
  }
  const longFrames = {};
  for (const [type, values] of Object.entries(observations)) {
    const lengths = values.filter(e => e.at >= firstNow && e.at <= lastNow).map(e => e.duration);
    longFrames[type] = { count: lengths.length, totalMs: lengths.reduce((a,b) => a+b, 0), worstMs: Math.max(0, ...lengths) };
  }
  return { intervals, renderIntervals, elapsedMs: last - started, wallMs: lastNow - firstNow, first, final, peaks, hidden,
    timerRewinds, changedTicks, longFrames, resolutionLog, heapBytes: [beforeHeap, heap()], events: window.__khnumEvents };
}

const round = value => Math.round(value * 100) / 100;
function summarise(sample) {
  const { intervals, renderIntervals, ...rest } = sample;
  if (!intervals.length || intervals.some(x => !Number.isFinite(x) || x < 0) || !(sample.elapsedMs > 0))
    throw Error('No usable rAF samples');
  const sorted = intervals.slice().sort((a, b) => a - b);
  const percentile = p => round(sorted[Math.ceil(sorted.length * p) - 1]);
  const frames = sample.final.frames - sample.first.frames;
  const sortedRenders = renderIntervals.slice().sort((a, b) => a - b);
  const renderP95ms = sortedRenders.length ? round(sortedRenders[Math.ceil(sortedRenders.length * 0.95)-1]) : null;
  return {
    ...rest, samples: intervals.length,
    p50ms: percentile(0.50), p95ms: percentile(0.95), p99ms: percentile(0.99), maxMs: percentile(1),
    renderP95ms,
    over50ms: intervals.filter(t => t > 50).length,
    rafHz: round(intervals.length * 1000 / sample.elapsedMs),
    renderHz: round(frames * 1000 / sample.elapsedMs),
    rendered: frames,
    shortTailSample: intervals.length < 100
  };
}

// Group by the requested workload. Quality changes may explain differing resource
// counts, so report the trend and leave attribution to the reviewer.
function compareRuns(windows) {
  const groups = new Map();
  for (const row of windows) {
    const key = [row.mode, row.count, row.variant].join('/');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return Array.from(groups, ([workload, rows]) => {
    const values = rows.map(r => r.p95ms).sort((a,b) => a-b);
    const first = rows[0], last = rows[rows.length-1];
    const startHeap = first.heapBytes[1], endHeap = last.heapBytes[1];
    return {
      workload, runs: rows.length, samples: rows.reduce((n,r) => n + r.samples, 0),
      medianRunP95ms: round((values[Math.floor((rows.length-1)/2)] + values[Math.floor(rows.length/2)]) / 2),
      worstRunP95ms: values[values.length-1], worstFrameMs: Math.max(...rows.map(r => r.maxMs)),
      lastMinusFirst: rows.length < 2 ? null : {
        geometries: last.final.geometries - first.final.geometries,
        textures: last.final.textures - first.final.textures,
        heapBytes: startHeap == null || endHeap == null ? null : endHeap - startHeap
      }
    };
  });
}

module.exports = { observePage, environment, sampleWindow, summarise, compareRuns };
