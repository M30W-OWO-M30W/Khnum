#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { createHash } = require('node:crypto');
const { gzipSync } = require('node:zlib');
const assert = require('node:assert/strict');
const { observePage, environment, sampleWindow, summarise, compareRuns } = require('./diagnostics.cjs');
const { exerciseControls, viewport, contextLoss } = require('./play.cjs');

const usage = `Usage  node test/encounter/check.cjs [options]

Run npm run encounter:build first. Requires Playwright and Chromium.
Set KHNUM_BROWSER to an explicit Chromium executable if needed.

--smoke               Check controls, viewport layouts, sampling and WebGL recovery (default)
--matrix              Compare live gameplay and model counts across quality settings
--soak                Cycle repeated and varied scenes on one page, retain per-cycle data
--counts play,0,12,30,64   "play" is the normal encounter, integers call stress()
--modes low,high,auto      Quality presets, in order
--variants shared,unique   Guard copies / four cycling roles with varied transforms
--runs N               Repeats per workload (smoke 1, matrix 3, soak 10)
--seconds N            Seconds sampled per window (smoke 2, matrix 10, soak 30)
--warmup N             Seconds to settle before each sample (smoke 0.5, others 2)
--viewport 1280x800    Main CSS viewport
--dpr N                Device pixel ratio (default 1)
--orbit                Move camera during measurement
--victory              Play a complete two-round encounter through victory and restart
--software, --cpu      Force SwiftShader software rendering
--headed               Show browser window (recommended for hardware runs)
--require-hardware     Fail on software or hidden renderer string
--timings-only         Skip interaction, layout and loss checks
--no-shots             Skip PNG files
--raw                  Save rAF and observed scene render intervals in milliseconds
--max-p95 N            Fail if callback or scene render intervals exceed N ms p95
--out PATH             Results folder (default encounter-report in current directory)
--help                 Show this help

Counts, CPU timings and rAF cadence describe this standalone page.
They do not measure Foundry overhead, GPU time or compositor presentations.`;

function options() {
  const booleans = ['help','smoke','matrix','soak','software','cpu','headed','require-hardware','orbit','victory','timings-only','no-shots','raw'];
  const strings = ['counts','modes','variants','runs','seconds','warmup','viewport','dpr','max-p95','out'];
  const { values: v } = parseArgs({ options: Object.fromEntries([
    ...booleans.map(k => [k, {type:'boolean'}]), ...strings.map(k => [k, {type:'string'}])
  ]) });
  if (v.help) { console.log(usage); process.exit(0); }
  assert.ok([v.smoke, v.matrix, v.soak].filter(Boolean).length <= 1, 'Choose a single test preset');
  const preset = v.soak ? 'soak' : v.matrix ? 'matrix' : 'smoke';
  const pick = (smoke, matrix, soak) => v.soak ? soak : v.matrix ? matrix : smoke;
  function number(k, fallback, min, max, integral = false) {
    const n = Number(v[k] ?? fallback);
    assert.ok(Number.isFinite(n) && n >= min && n <= max && (!integral || Number.isInteger(n)), 'Invalid --' + k);
    return n;
  }
  const list = (k, fallback) => [...new Set((v[k] ?? fallback).split(',').map(x => x.trim()))];
  const counts = list('counts', pick('play,12', 'play,0,12,30,64', 'play,64')).map(x => {
    if (x === 'play') return x;
    assert.ok(/^\d+$/.test(x) && Number(x) <= 100, 'Expected --counts play or integers from 0 to 100');
    return Number(x);
  });
  const modes = list('modes', v.matrix ? 'low,high,auto' : 'auto');
  const variants = list('variants', preset === 'smoke' ? 'shared' : 'shared,unique');
  assert.ok(modes.every(m => ['low','high','auto','table'].includes(m)), 'Invalid --modes');
  assert.ok(variants.every(v => ['shared','unique'].includes(v)), 'Invalid --variants');
  const [width,height,...extra] = (v.viewport || '1280x800').split('x').map(Number);
  assert.ok(!extra.length && [width,height].every(n => Number.isInteger(n) && n >= 200 && n <= 7680), 'Invalid --viewport');
  const software = !!(v.software || v.cpu);
  assert.ok(!(software && v['require-hardware']), 'Software and hardware settings conflict');
  assert.ok(!(v.victory && v['timings-only']), 'Victory requires interaction checks');
  return {
    preset, counts, modes, variants, width, height, software, headed: !!v.headed, requireHardware: !!v['require-hardware'],
    orbit: !!v.orbit, victory: !!v.victory, timingsOnly: !!v['timings-only'], shots: !v['no-shots'], raw: !!v.raw,
    runs: number('runs', pick(1,3,10), 1, 1000, true), seconds: number('seconds', pick(2,10,30), 0.1, 3600),
    warmup: number('warmup', preset === 'smoke' ? 0.5 : 2, 0, 600), dpr: number('dpr', 1, 0.5, 4),
    maxP95: v['max-p95'] == null ? null : number('max-p95', null, 0.01, 60000),
    out: path.resolve(v.out || 'encounter-report')
  };
}

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.png':'image/png', '.webp':'image/webp', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.svg':'image/svg+xml', '.woff2':'font/woff2', '.woff':'font/woff', '.json':'application/json', '.wasm':'application/wasm'
};

function snapshot(root) {
  const files = new Map();
  const assets = [];
  function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, e.name);
      if (e.isDirectory()) { walk(file); continue; }
      if (!e.isFile()) continue;
      const key = '/' + path.relative(root, file).split(path.sep).join('/');
      const body = fs.readFileSync(file);
      files.set(key, { body, contentType: mime[path.extname(file).toLowerCase()] || 'application/octet-stream' });
      assets.push({ file: key, bytes: body.length, gzipBytes: gzipSync(body).length,
        sha256: createHash('sha256').update(body).digest('hex') });
    }
  }
  assert.ok(fs.existsSync(path.join(root, 'index.html')), 'Build first with npm run encounter:build');
  walk(root);
  return { files, assets };
}

async function deadline(promise, ms, label) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error(label + ' timed out after ' + ms + ' ms')), ms);
    })]);
  } finally { clearTimeout(timer); }
}

async function bench(page, config, report, save, shot) {
  for (let run = 1; run <= config.runs; run++) {
    for (const mode of config.modes) {
      for (const count of config.counts) {
        for (const variant of count === 'play' || count === 0 ? ['base'] : config.variants) {
          const workload = { run, mode, count, variant };
          const setupMs = await deadline(page.evaluate(async ({mode,count,variant}) => {
            const start = performance.now();
            const app = window.khnumLab;
            if (count === 'play') await app.reset();
            else await app.stress(count, variant === 'unique');
            app.quality(mode);
            app.orbit(0);
            return performance.now() - start;
          }, workload), 90000, 'Scene setup');
          await page.waitForTimeout(config.warmup * 1000);
          const sample = await deadline(page.evaluate(sampleWindow, { seconds: config.seconds, orbit: config.orbit }),
            config.seconds * 1000 + 60000, 'rAF measurement');
          const row = { ...workload, setupMs, ...summarise(sample) };
          if (config.raw) {
            row.intervals = sample.intervals;
            row.renderIntervals = sample.renderIntervals;
          }
          report.windows.push(row);
          const label = [run, mode, count, variant].join('-');
          console.log(label, 'p50/p95/p99 ms', row.p50ms, row.p95ms, row.p99ms, '| rAF samples', row.samples,
            '| rendered', row.rendered, '| peak calls/triangles', row.peaks.calls, row.peaks.triangles,
            '| geometry/textures', row.final.geometries, row.final.textures);
          const fail = msg => report.failures.push(label + ' ' + msg);
          if (row.hidden) fail('page hidden while sampling');
          if (row.events.length) fail('unexpected WebGL event');
          if (row.timerRewinds || (!(row.rendered > 0) && row.final.quality!=='table')) fail('render counter stalled or reset');
          if (!Object.values(row.peaks).every(n => Number.isFinite(n) && n >= 0) || !(row.peaks.calls > 0)) fail('invalid renderer metrics');
          if (typeof count === 'number' && row.final.instances !== count) fail('actual instance count ' + row.final.instances + ' differs from request');
          if (mode !== 'auto' && row.final.quality !== mode) fail('active quality differs from requested preset');
          if (typeof count === 'number' && row.final.variants !== (variant === 'unique')) fail('variant request was not applied');
          if (config.maxP95 != null && Math.max(row.p95ms, row.renderP95ms) > config.maxP95) fail('above p95 budget');
          save();
          if (run === 1 && !config.timingsOnly && count !== 'play' && count > 0) await shot('stress-' + label);
        }
      }
    }
  }
  await page.evaluate(async () => {
    await window.khnumLab.reset();
    window.khnumLab.quality('auto');
    window.khnumLab.orbit(0);
  });
}

async function main() {
  const config = options();
  const { chromium } = require('playwright');
  const root = path.resolve(__dirname, '../../encounter');
  const { files, assets } = snapshot(root);
  assert.ok(config.out !== root && !config.out.startsWith(root + path.sep), 'Choose --out outside the build directory');
  fs.mkdirSync(config.out, { recursive: true });
  const report = {
    startedAt: new Date().toISOString(), config: { ...config, out: undefined },
    interpretation: 'Standalone Chromium rAF intervals, not GPU or presentation timing. JS heap is approximate, geometry and texture counts are not VRAM bytes. Tails under 100 samples are especially uncertain.',
    variants: { shared: 'Guard copies', unique: 'Four cycling roles with scale, facing and pose variation on a shared rig' },
    assets, buildBytes: assets.reduce((n,f) => n + f.bytes, 0), gzipBytes: assets.reduce((n,f) => n + f.gzipBytes, 0),
    requests: [], passed: [], failures: [], warnings: [], screenshots: [], states: {}, actions: [], layouts: [], windows: []
  };
  const save = () => {
    report.summary = compareRuns(report.windows);
    fs.writeFileSync(path.join(config.out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  };
  const origin = 'http://khnum.test';
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.KHNUM_BROWSER || undefined, headless: !config.headed,
      args: config.software ? ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] : []
    });
    report.chromium = browser.version();
    const page = await browser.newPage({
      viewport: {width:config.width, height:config.height}, deviceScaleFactor: config.dpr, serviceWorkers: 'block'
    });
    page.setDefaultTimeout(config.software ? 45000 : 15000);
    await page.addInitScript(observePage);
    page.on('pageerror', err => report.failures.push('Page error ' + err.message));
    page.on('crash', () => report.failures.push('Page crashed'));
    page.on('console', m => {
      if (m.type() === 'error') report.failures.push('Console ' + m.text().slice(0, 500));
      if (m.type() === 'warning' && report.warnings.length < 50) report.warnings.push(m.text().slice(0, 500));
    });
    await page.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.origin !== origin) {
        report.failures.push('Unexpected external request ' + u.origin);
        return route.abort();
      }
      const key = decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname);
      if (key === '/favicon.ico' && !files.has(key)) return route.fulfill({ status: 204 });
      const file = files.get(key);
      if (!file) {
        report.failures.push('Missing resource ' + key);
        return route.fulfill({ status: 404 });
      }
      report.requests.push({ file:key, bytes:file.body.length });
      return route.fulfill(file);
    });
    const shot = async name => {
      save();
      if (!config.shots) return;
      const file = name + '.png';
      await page.screenshot({ path: path.join(config.out, file), timeout: 60000 });
      report.screenshots.push(file);
    };
    const load = async () => {
      await page.goto(origin + '/?lab=1', {waitUntil:'load', timeout:60000});
      await page.waitForFunction(() => !!window.khnumLab, null, {timeout:60000});
      await deadline(page.evaluate(() => window.khnumLab.ready), 90000, 'Scene ready');
      return page.evaluate(() => performance.now());
    };
    report.readyMs = await load();
    report.environment = await page.evaluate(environment);
    console.log('Chromium', report.chromium, report.environment.renderer, '| ready ms', Math.round(report.readyMs));
    if (config.requireHardware) assert.equal(report.environment.adapter, 'hardware-candidate', 'Hardware renderer unavailable or masked');
    if (config.software) assert.equal(report.environment.adapter, 'software', 'Could not verify software renderer');
    save();
    if (!config.timingsOnly) {
      try { await exerciseControls(page, report, shot, config.victory); }
      catch (e) {
        report.failures.push('Controls ' + e.message);
        report.states.onFailure = await page.evaluate(() => window.khnumLab.state());
        await shot('controls-failed');
        await load();
      }
      for (const [w, h] of [[config.width, config.height], [390,844], [1024,768]]) {
        const layout = await viewport(page, w, h, shot);
        report.layouts.push(layout);
        const clipped = layout.controls.filter(c => !c.visible).map(c => c.id);
        const blocked = layout.units.filter(u => u.element !== 'CANVAS').map(u => u.id);
        if (blocked.length) report.failures.push('Blocked unit centres at ' + w + 'x' + h + ' ' + blocked.join(','));
        if (layout.horizontalOverflow > 1 || clipped.length) {
          report.failures.push('Layout ' + w + 'x' + h + ' overflow=' + layout.horizontalOverflow + ' obscured=' + clipped.join(','));
        }
      }
      await page.setViewportSize({ width: config.width, height: config.height });
    }
    await bench(page, config, report, save, shot);
    report.after = await page.evaluate(environment);
    if (!config.timingsOnly) await contextLoss(page, report, shot);
  } catch (e) {
    report.failures.push(e.stack || String(e));
  } finally {
    report.finishedAt = new Date().toISOString();
    save();
    if (browser) await browser.close();
  }
  console.log(report.windows.length, 'measured windows,', report.failures.length, 'failures. Report', path.join(config.out, 'report.json'));
  if (report.failures.length) {
    for (const issue of report.failures) console.error(issue);
    process.exitCode = 1;
  }
}

main().catch(e => { console.error(e.message); process.exitCode = 1; });
