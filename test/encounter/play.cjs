'use strict';

const assert = require('node:assert/strict');

async function exerciseControls(page, report, shot, victory = false) {
  const state = () => page.evaluate(() => window.khnumLab.state());
  const settle = () => page.waitForFunction(() => !window.khnumLab.state().busy);
  const restart = async () => {
    await page.locator('#restart').click();
    await page.waitForFunction(() => {
      const s = window.khnumLab.state();
      return !s.busy && !s.gate && s.units.some(u => u.id === s.selected && u.x === 3 && u.z === 6);
    });
  };
  const at = (s, x, z) => s.units.find(u => u.x === x && u.z === z);
  const clickTile = async (x, z) => {
    await settle();
    const p = await page.evaluate(([x, z]) => {
      const { x: left, y: top } = window.khnumLab.project(x, z);
      const element = document.elementFromPoint(left, top);
      return { left, top, tag: element?.tagName, id: element?.id };
    }, [x, z]);
    assert.ok(Number.isFinite(p.left) && Number.isFinite(p.top) && p.tag,
      'Tile outside viewport ' + JSON.stringify({ x, z, p }));
    await page.mouse.click(p.left, p.top);
    report.actions.push({ tile: [x, z], target: p });
  };
  const move = async (id, x, z) => {
    await clickTile(x, z);
    await page.waitForFunction(([id, x, z]) => {
      const s = window.khnumLab.state();
      return !s.busy && s.units.some(u => u.id === id && u.x === x && u.z === z);
    }, [id, x, z]);
  };
  // Wall clock over a real sequence of player and enemy actions. Include stalls.
  await page.evaluate(()=>{
    const trace=window.__journey={active:true, intervals:[], delays:[], started:performance.now(), last:performance.now()}
    const tick=()=>{const now=performance.now();trace.intervals.push(now-trace.last);trace.last=now;if(trace.active)requestAnimationFrame(tick)}
    requestAnimationFrame(tick)
    addEventListener('pointerup',()=>{if(trace.active){const t=performance.now();requestAnimationFrame(()=>trace.delays.push(performance.now()-t))}})
  })
  const start = await state();
  const knight = at(start, 3, 6);
  const foe = at(start, 1, 3);
  assert.ok(knight && foe && knight.id === start.selected && knight.team !== foe.team && !start.gate);
  report.states.start = start;
  await shot('01-start');
  await page.locator('#help').click();
  await page.locator('#manual').waitFor({ state: 'visible' });
  await page.locator('#dismiss').click();
  await page.locator('#manual').waitFor({ state: 'hidden' });
  await clickTile(2, 4); // Impassable stone.
  assert.deepEqual((await state()).units, start.units, 'Blocked move must not spend an action or change party state');
  report.passed.push('help dialog and impassable stone');
  await move(knight.id, 1, 5);
  await move(knight.id, 1, 4);
  await clickTile(1, 3);
  await page.waitForFunction(([id, hp]) => {
    const s = window.khnumLab.state();
    return !s.busy && (s.units.find(u => u.id === id)?.hp ?? 0) < hp;
  }, [foe.id, foe.hp]);
  report.states.strike = await state();
  report.passed.push('mouse navigation and strike reduce enemy HP');
  await shot('02-strike');
  await page.locator('#end-turn').click();
  await page.waitForFunction(round => {
    const s = window.khnumLab.state();
    return !s.busy && s.round > round;
  }, start.round);
  report.states.nextRound = await state();
  report.passed.push('end-turn completes enemy phase');
  const wounded = at(report.states.nextRound, 1, 4);
  assert.ok(wounded && wounded.hp < knight.hp, 'West sentinel should have damaged the knight');
  await clickTile(1, 4);
  await page.locator('#heal').click();
  await page.waitForFunction(([id, hp]) => {
    const s = window.khnumLab.state();
    return !s.busy && s.units.some(u => u.id === id && u.hp > hp && !u.flask);
  }, [knight.id, wounded.hp]);
  report.passed.push('enemy retaliation and single-use healing');
  await restart();
  const afterReset = await state();
  assert.equal(at(afterReset, 1, 3)?.hp, foe.hp, 'Restart should restore guard HP');
  assert.equal(afterReset.round, start.round, 'Restart should restore round');
  await move(knight.id, 4, 4);
  await move(knight.id, 4, 3);
  assert.equal((await state()).gate, true, 'Seal should unlock the gate');
  report.states.seal = await state();
  report.passed.push('restart restores state, seal opens gate');
  await shot('03-gate');
  if (victory) {
    await move(knight.id, 4, 1);
    await move(at(start, 5, 6).id, 4, 4);
    const hitWarden = async () => {
      const before = at(await state(), 4, 0);
      await clickTile(4, 0);
      await page.waitForFunction(([id, hp]) => {
        const s = window.khnumLab.state();
        return !s.busy && (s.units.find(u => u.id === id)?.hp ?? 0) < hp;
      }, [before.id, before.hp]);
    };
    await hitWarden();
    await hitWarden();
    await page.waitForFunction(() => {
      const s = window.khnumLab.state();
      return !s.busy && s.phase === 'player' && s.round === 2;
    }, null, { timeout: 45000 });
    await clickTile(4, 1);
    for (let i = 0; i < 4; i++) await hitWarden();
    report.states.victory = await state();
    assert.equal(report.states.victory.phase, 'won');
    await page.locator('#ending').waitFor({ state: 'visible' });
    await shot('03-victory');
    await page.locator('#again').click();
    await page.locator('#ending').waitFor({ state: 'hidden' });
    assert.equal((await state()).phase, 'player');
    report.passed.push('two-round victory and play again');
  }
  await restart();
  report.journey=await page.evaluate(()=>{
    const t=window.__journey
    t.active=false
    const stats=array=>{
      const values=array.slice().sort((a,b)=>a-b)
      return {samples:values.length,p50:values[Math.ceil(.5*values.length)-1],p95:values[Math.ceil(.95*values.length)-1],p99:values[Math.ceil(.99*values.length)-1],worst:values.at(-1)}
    }
    return {elapsedMs:performance.now()-t.started,callbacksMs:stats(t.intervals),pointerUpToNextCallbackMs:stats(t.delays)}
  })
  await page.locator('#inspect').click();
  await page.locator('#gallery').waitFor({ state: 'visible' });
  const initialName = await page.locator('#role-name').innerText();
  await page.locator('#next').click();
  await page.waitForFunction(name => document.querySelector('#role-name').innerText !== name, initialName);
  await page.locator('#prev').click();
  await page.waitForFunction(name => document.querySelector('#role-name').innerText === name, initialName);
  await page.waitForTimeout(350);
  await shot('04-inspect');
  await page.locator('#play-clip').click();
  await page.locator('#back').click();
  await page.locator('#gallery').waitFor({ state: 'hidden' });
  const quality = page.locator('#quality');
  for (const value of ['low', 'high', 'auto']) {
    await quality.selectOption(value);
    assert.equal(await quality.inputValue(), value);
  }
  report.passed.push('portrait navigation, action preview controls and quality selection');
}

async function viewport(page, width, height, shot) {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const layout = await page.evaluate(() => {
    const controls = ['restart', 'end-turn', 'inspect', 'quality', 'help', 'heal', 'orbit-left', 'orbit-right', 'home'].map(id => {
      const el = document.getElementById(id);
      if (!el) return { id, visible: false };
      const rect = el.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return { id, x: rect.x, y: rect.y, w: rect.width, h: rect.height,
        visible: rect.width > 0 && rect.height > 0 && rect.x >= -1 && rect.y >= -1 &&
        rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1 && el.contains(hit) };
    });
    const units = window.khnumLab.state().units.map(u => {
      const p = window.khnumLab.project(u.x, u.z);
      const element = document.elementFromPoint(p.x, p.y);
      return { id: u.id, x: p.x, y: p.y, element: element?.tagName, overlay: element?.id };
    });
    return { width: innerWidth, height: innerHeight, controls, units,
      horizontalOverflow: Math.max(0, document.documentElement.scrollWidth - innerWidth) };
  });
  await shot('viewport-' + width + 'x' + height);
  return layout;
}

async function contextLoss(page, report, shot) {
  const loads = () => report.requests.filter(r => r.file === '/index.html').length;
  const before = loads();
  const prior = await page.evaluate(async () => {
    await window.khnumLab.click(4,4);
    return window.khnumLab.state();
  });
  const active = await page.evaluate(() => {
    const canvas = document.querySelector('#world');
    const extension = canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context');
    if (!extension) return false;
    extension.loseContext();
    return true;
  });
  assert.ok(active, 'WEBGL_lose_context unavailable, recovery could not be checked');
  await page.locator('#recovery').waitFor({ state: 'visible' });
  report.lossEvents = await page.evaluate(() => window.__khnumEvents);
  assert.ok(report.lossEvents.some(e => e.type === 'webglcontextlost'));
  await shot('05-context-lost');
  await page.locator('#restore').click();
  await page.waitForFunction(() => {
    const overlay = document.getElementById('recovery');
    return window.khnumLab && overlay && !overlay.getClientRects().length;
  });
  await page.evaluate(() => window.khnumLab.ready);
  await page.waitForFunction(() => window.khnumLab.metrics().calls > 0 &&
    [...document.querySelectorAll('canvas')].some(c => {
      const gl = c.getContext('webgl2');
      return gl && !gl.isContextLost();
    }));
  report.recoveryPath = loads() > before ? 'page reload' : 'in-place renderer recovery';
  assert.equal(report.recoveryPath,'in-place renderer recovery')
  assert.deepEqual((await page.evaluate(()=>window.khnumLab.state())).units,prior.units,'Recovery changed positions or AP')
  report.restoredProgress=true
  await page.locator('#restart').click();
  await page.waitForFunction(() => {
    const s = window.khnumLab.state();
    return !s.busy && s.units.some(u => u.id === s.selected && u.x === 3 && u.z === 6);
  });
  await shot('06-recovered');
  report.passed.push('forced WebGL context loss, recovery, rendered output and usable restart');
}

module.exports = { exerciseControls, viewport, contextLoss };
