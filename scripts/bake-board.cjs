// node scripts/bake-board.cjs — render the two fixed-camera fallback backgrounds.
// Use KHNUM_BROWSER to select a local Chromium executable when needed.
const { build } = require('esbuild')
const { chromium } = require('playwright')
const { mkdir, writeFile } = require('node:fs/promises')
const { resolve } = require('node:path')

const root = resolve(__dirname, '..')
const output = resolve(root, 'encounter')
const width = 2400, height = 1320

async function bake() {
  const { outputFiles } = await build({
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: `
        import * as THREE from 'three'
        import { buildEnvironment } from './src/encounter/environment'
        Object.assign(window, { THREE, buildEnvironment })
      `
    },
    platform: 'browser', format: 'iife', target: 'es2022', bundle: true, write: false
  })
  const browser = await chromium.launch({
    executablePath: process.env.KHNUM_BROWSER || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
  })
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
    await page.addScriptTag({ content: outputFiles[0].text })
    const frames = await page.evaluate(({ width, height }) => {
      const T = window.THREE
      const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
      renderer.toneMapping = T.NoToneMapping
      renderer.setPixelRatio(1)
      renderer.setSize(width, height, false)
      const camera = new T.OrthographicCamera(-10, 10, 5.5, -5.5, .05, 60)
      const target = new T.Vector3(4, .08, 2.92)
      const pitch = .90, yaw = .12, distance = 14
      const horizontal = distance * Math.cos(pitch)
      camera.position.copy(target).add(new T.Vector3(
        horizontal * Math.sin(yaw), distance * Math.sin(pitch), horizontal * Math.cos(yaw)
      ))
      camera.lookAt(target)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld(true)
      const result = {}
      // Set the gate fully open/closed at the same instant in both freshly seeded scenes.
      // This keeps the candles and sparks identical when switching backgrounds.
      for (const open of [false, true]) {
        const scene = new T.Scene()
        const environment = window.buildEnvironment(scene, false)
        environment.update(2.72, open)
        const gate = scene.getObjectByName('khnum-gate')
        if (!gate || (new T.Box3().setFromObject(gate).max.y < 0) !== open) {
          throw Error('Unexpected portcullis position')
        }
        renderer.render(scene, camera)
        const canvas = renderer.domElement
        if (canvas.width !== width || canvas.height !== height || renderer.getContext().isContextLost()) {
          throw Error('Failed to render full-resolution board')
        }
        result[open ? 'open' : 'closed'] = canvas.toDataURL('image/webp', .91)
        const resources = new Set()
        scene.traverse(object => {
          if (object.geometry) resources.add(object.geometry)
          if (object.material) resources.add(object.material)
          if (object.material?.map) resources.add(object.material.map)
          if (object.isInstancedMesh) resources.add(object)
        })
        resources.forEach(resource => resource.dispose())
      }
      renderer.dispose()
      return result
    }, { width, height })
    if (frames.closed === frames.open) throw Error('Gate state did not change the image')
    await mkdir(output, { recursive: true })
    await Promise.all(Object.entries(frames).map(async ([name, url]) => {
      if (!url.startsWith('data:image/webp;base64,')) throw Error('WebP encoding failed')
      const data = Buffer.from(url.split(',')[1], 'base64')
      await writeFile(resolve(output, name + '.webp'), data)
      console.log(`${name}.webp  ${width}×${height}  ${data.length} bytes`)
    }))
  } finally {
    await browser.close()
  }
}

bake().catch(error => { console.error(error); process.exitCode = 1 })
