import * as T from 'three'
import { sky, loadMaps } from './space.js'
import { orbitAt, geo, basis, phase, sunRadius, planetKm, kmPerUnit } from './orbit.js'
import { reflector } from './mirror.js'
import { structure, lights } from './hardware.js'
import { optics, silverPlain } from './optics.js'
import { inspection } from './inspection.js'
import { launchScene } from './launch.js'
import { dawnScene } from './dawn.js'
import { farmer } from './farmer.js'

import {
  coast,
  pose,
  putCamera,
  micro,
  alongRay,
  assembly,
  inspectDive,
  deckDive,
  pullAway,
  nightPose,
  anchor,
  metre,
} from './flight.js'
import { atmosphere, followSun } from './atmosphere.js'
const origin = new T.Vector3()
// From the actual illuminated point, point back to the reflector.
// The surface frame is east, up, south and uses the same local solar geometry.
export function sourceAt(state) {
  const beam = state.reflected.clone().negate().applyMatrix3(state.geo)
  const up = state.spot.clone().applyMatrix3(state.geo)
  const { x, y, z } = beam.applyMatrix3(basis(up).transpose())
  return new T.Vector3(x, z, -y)
}
export async function createScene(canvas, progress) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  renderer.setClearColor(0x000000, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.type = T.PCFShadowMap
  const small = matchMedia('(max-width: 740px)').matches
  const limit = small ? 4096 : navigator.deviceMemory && navigator.deviceMemory <= 4 ? 8192 : 16384
  const maps = await loadMaps(Math.min(limit, renderer.capabilities.maxTextureSize), progress)
  const scene = new T.Scene(),
    bg = sky(maps),
    opt = optics(),
    dish = reflector(maps, opt, bg.uniforms)
  const cam = new T.PerspectiveCamera(39, 1, 0.025, 260)
  const hardware = structure(),
    eva = farmer(bg.uniforms),
    survey = inspection(),
    launch = launchScene(maps),
    dawn = dawnScene(maps)
  const plain = silverPlain(opt, bg.uniforms.uSun, eva.brush, eva.sweep),
    main = lights(scene)
  const rig = new T.Group()
  rig.add(cam)
  scene.add(rig, bg.mesh, dish.group, hardware.root, plain, eva.root, survey.root)
  const u = bg.uniforms
  const haze = atmosphere(maps[1])
  function present(set, over = false) {
    cam.updateMatrixWorld()
    if (over) {
      renderer.autoClear = false
      renderer.clearDepth()
    }
    renderer.render(set, cam)
    renderer.autoClear = true
  }
  let w = 1,
    h = 1,
    aspect = 1
  function resize(width = innerWidth, height = innerHeight, pixelRatio) {
    w = width
    h = height
    aspect = w / h
    renderer.setPixelRatio(pixelRatio || Math.min(devicePixelRatio, 2, Math.sqrt(3400000 / (w * h))))
    renderer.setSize(w, h, false)
  }
  resize()
  window.addEventListener('resize', () => resize())
  const ctrl = { x: 0, y: 0, z: 0 },
    aim = { x: 0, y: 0, z: 0 }
  function reset() {
    Object.assign(ctrl, { x: 0, y: 0, z: 0 })
    Object.assign(aim, ctrl)
  }
  function release(dt) {
    const drag = Math.exp(-dt * 1.65)
    for (const a of ['x', 'y', 'z']) aim[a] *= drag
  }
  function farmerPose(t) {
    let key
    plain.material.uniforms.uElapsed.value = t
    eva.update(t, ctrl, aspect, (...args) => {
      key = pose(...args)
    })
    return key
  }
  function project(state, position) {
    const earth = state.earth.clone().addScaledVector(position, -kmPerUnit)
    u.uR.value = Math.asin(planetKm / earth.length())
    u.uEarth.value.copy(earth.normalize())
  }
  function renderDeck(state, key, detail = 1) {
    if (detail <= 0) return
    const over = detail < 1
    cam.near = 0.025
    cam.far = 5000
    putCamera(cam, key, w, h)
    survey.root.visible = hardware.root.visible = dish.group.visible = false
    plain.visible = eva.root.visible = true
    plain.material.uniforms.uDetail.value = detail
    project(state, cam.position.clone().multiplyScalar(metre).add(anchor))
    const focus = eva.focus
    main.target.position.copy(focus)
    main.position.copy(state.sun).multiplyScalar(9).add(focus)
    renderer.shadowMap.needsUpdate = true
    opt.draw(renderer, scene, cam, bg.mesh, plain, hardware, true, main, focus, false)
    bg.mesh.visible = !over
    present(scene, over)
    bg.mesh.visible = true
  }
  function draw({
    chapter,
    local,
    time,
    p,
    track,
    transit: b = 0,
    dt = 1 / 24,
    front = false,
    seq,
    latitude,
    longitude,
    energy,
  }) {
    const k = 1 - Math.exp(-dt * 9)
    for (const a of ['x', 'y', 'z']) ctrl[a] += (aim[a] - ctrl[a]) * k
    cam.near = 0.025
    cam.far = 500
    cam.up.set(0, 1, 0)
    if (chapter === 0 && !b) {
      launch.update(cam, p, ctrl, aspect)
      present(launch.scene)
      return {}
    }
    const solarLon =
      chapter < 3
        ? 85
        : chapter === 3
          ? 85 - 2 * phase(b, 0, 1)
          : chapter === 4
            ? 83 - 198 * phase(b, 0.43, 0.56)
            : -115
    const state = orbitAt(latitude, longitude, geo(-16, solarLon))
    if (chapter === 7) {
      const source = sourceAt(state)
      if (b < 0.5) {
        dawn.update(cam, p, ctrl, aspect, source, energy)
        if (b) followSun(cam, source, b * 2)
        present(dawn.scene)
      } else {
        launch.update(cam, 0, ctrl, aspect)
        followSun(cam, launch.sky.material.uniforms.sun.value, (1 - b) * 2)
        present(launch.scene)
      }
      if (b) haze(renderer, aspect, b, true)
      return { state }
    }
    if (chapter === 6 && b >= 0.42) {
      dawn.arrive(cam, b, ctrl, aspect, sourceAt(state), 0)
      present(dawn.scene)
      haze(renderer, aspect, b)
      return { state }
    }
    u.uGeo.value.copy(state.geo)
    u.uSun.value.copy(state.sun)
    u.uPoint.value.copy(state.spot)
    u.uBeam.value.copy(state.reflected)
    u.uCity.value = chapter === 6 ? 1 : chapter === 5 ? phase(b, 0, 1) : 0
    u.uFootprint.value = (state.range * Math.tan(sunRadius)) / planetKm
    u.uEnergy.value = state.illuminated ? seq.focus * energy : 0
    u.uTime.value = time
    const inspect = chapter === 3 || (chapter === 2 && p > 0.54)
    const city = chapter === 6
    const reverse = chapter === 5
    const scaleChange = (chapter === 3 || chapter === 4) && b > 0
    let key,
      detail = 0
    if (chapter === 4) {
      const work = farmerPose(local)
      if (!b) {
        renderDeck(state, work)
        return { state }
      }
      key = pullAway(b, work, ctrl, aspect, state)
    } else if (chapter === 3) {
      key = survey.update(cam, p, ctrl, aspect)
      if (b) key = deckDive(b, key, farmerPose(0))
    } else if (chapter === 2 && b) {
      key = inspectDive(b, survey.update(cam, 0, ctrl, aspect), ctrl, aspect)
    } else if (inspect) {
      survey.update(cam, 0, ctrl, aspect)
      key = assembly(track, ctrl, aspect)
    } else if (chapter === 0) {
      key = coast(b, ctrl, aspect)
    } else if (reverse) {
      key = nightPose(p, front, ctrl, aspect, state)
    } else if (!city) key = assembly(track, ctrl, aspect)
    if (scaleChange) {
      detail = 1 - phase(Math.log(key.distance / metre), Math.log(28), Math.log(320 / 28))
      if (detail >= 1) {
        renderDeck(state, micro(key))
        return { state }
      }
    }
    if (key) {
      cam.near = Math.min(0.025, key.distance * 0.0024)
      putCamera(cam, key, w, h)
    }
    if (reverse && b) alongRay(cam, state, ctrl, w, h, 0, b)
    if (city) alongRay(cam, state, ctrl, w, h, p, 1, b)
    project(state, cam.position)
    const seeMirror = !city && !(reverse && b > 0.53)
    const seePod = inspect
    const inbound = chapter === 2 ? 1 - phase(p, 0.54, 0.46) : 0
    survey.root.position.set(-2 * inbound, 12 * inbound, 3 * inbound)
    plain.visible = eva.root.visible = false
    survey.root.visible = seePod
    hardware.root.visible = seeMirror
    dish.group.visible = seeMirror
    const count = dish.update(time, seq)
    const d = dish.uniforms
    d.uFocalPoint.value.copy(state.aim).multiplyScalar(state.range / kmPerUnit)
    if (seePod) d.uScan.value.copy(survey.scan)
    else d.uScan.value.set(0, 0, 0, 0)
    const focus = seePod ? survey.focus.add(survey.root.position) : origin
    main.target.position.copy(focus)
    main.position.copy(state.sun).multiplyScalar(9).add(focus)
    renderer.shadowMap.needsUpdate = seePod
    if (hardware.root.visible) hardware.update(time, seq, reverse ? local : -1)
    const viewFront = cam.position.y > 0
    dish.setFacing(viewFront)
    if (seeMirror && viewFront) {
      opt.draw(
        renderer,
        scene,
        cam,
        bg.mesh,
        dish.group,
        hardware,
        false,
        main,
        focus,
        !hardware.root.visible,
      )
    } else opt.uniforms.uReflect.value = 0
    present(scene)
    if (chapter === 0) {
      launch.depart(cam, b, ctrl, aspect)
      present(launch.scene, true)
    }
    if (detail > 0) renderDeck(state, micro(key), detail)
    if (city && b) haze(renderer, aspect, b)
    return { state, count, viewFront }
  }
  return { renderer, cam, scene, rig, draw, aim, reset, release, resize }
}
