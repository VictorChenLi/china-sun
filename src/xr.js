import * as T from 'three'

// Move the rig, leaving per-eye poses and projections under WebXR's control.
export function headset(app, button, onError) {
  const { renderer, cam, rig } = app
  const xr = renderer.xr
  const v = new T.Vector3(),
    eye = new T.Vector3(),
    turnAxis = new T.Vector3(0, 1, 0)
  let turnReady = true
  if (navigator.xr && window.isSecureContext) {
    navigator.xr
      .isSessionSupported('immersive-vr')
      .then((ok) => {
        button.hidden = !ok
      })
      .catch(() => {})
    xr.enabled = true
    xr.setReferenceSpaceType('local')
    button.onclick = async () => {
      try {
        if (xr.isPresenting) return await xr.getSession().end()
        const session = await navigator.xr.requestSession('immersive-vr', {
          optionalFeatures: ['local-floor', 'bounded-floor'],
        })
        rig.position.copy(cam.position)
        rig.quaternion.copy(cam.quaternion)
        await xr.setSession(session)
      } catch {
        onError()
      }
    }
    xr.addEventListener('sessionend', () => {
      rig.position.set(0, 0, 0)
      rig.quaternion.identity()
    })
  }
  function move(dt) {
    for (const controller of xr.getSession().inputSources) {
      const axes = controller.gamepad?.axes
      if (!axes || axes.length < 2) continue
      const x = axes.at(-2),
        y = axes.at(-1)
      if (controller.handedness === 'left') {
        v.set(Math.abs(x) > 0.15 ? x : 0, 0, Math.abs(y) > 0.15 ? y : 0).applyQuaternion(
          xr.getCamera().getWorldQuaternion(new T.Quaternion()),
        )
        rig.position.addScaledVector(v, dt * 2.2)
      } else {
        if (Math.abs(x) < 0.3) turnReady = true
        if (Math.abs(x) > 0.72 && turnReady) {
          xr.getCamera().getWorldPosition(eye)
          const turn = (-Math.sign(x) * Math.PI) / 4
          rig.position.sub(eye).applyAxisAngle(turnAxis, turn).add(eye)
          rig.rotateOnWorldAxis(turnAxis, turn)
          turnReady = false
        }
      }
    }
  }
  return move
}
