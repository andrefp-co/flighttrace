import { rig, aircraftPrimitive } from './cinema.mjs?v=60'
import { runway } from './flight.mjs?v=60'
import {
  aerialPerspective,
  detail,
  facadeFragment,
  facadeVertex,
  lighting,
  pavement,
  solarHour,
} from './daylight.mjs?v=60'
export function scenery(C, buildings) {
  const view = new C.Viewer('globe', {
    baseLayer: false,
    contextOptions: { webgl: { preserveDrawingBuffer: true } },
    baseLayerPicker: false,
    geocoder: false,
    animation: false,
    timeline: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    sceneModePicker: false,
    homeButton: false,
    scene3DOnly: true,
    requestRenderMode: true,
    maximumRenderTimeChange: Infinity,
  })
  const scene = view.scene,
    point = C.Cartesian3.fromDegrees,
    rad = C.Math.toRadians
  scene.skyBox.show = false
  scene.backgroundColor = C.Color.fromCssColorString('#9cb0be')
  scene.screenSpaceCameraController.enableInputs = false
  view.clock.shouldAnimate = false
  scene.postProcessStages.fxaa.enabled = true
  scene.globe.shadows = C.ShadowMode.RECEIVE_ONLY
  scene.shadowMap.maximumDistance = 7000
  scene.shadowMap.softShadows = true
  scene.shadowMap.darkness = 0.53
  const atmosphere = scene.postProcessStages.add(
    new C.PostProcessStage({
      fragmentShader: aerialPerspective,
      uniforms: { horizon: new C.Cartesian3(0.88, 0.9, 0.9) },
    })
  )
  scene.shadowMap.size = 2048
  scene.globe.baseColor = C.Color.fromCssColorString('#45564d')
  scene.globe.enableLighting = true
  scene.globe.showGroundAtmosphere = true
  view.clock.currentTime = C.JulianDate.fromIso8601('2026-06-12T20:30:00Z')
  const water = document.createElement('canvas')
  water.width = water.height = 1
  const ctx = water.getContext('2d')
  ctx.fillStyle = '#364749'
  ctx.fillRect(0, 0, 1, 1)
  view.imageryLayers.addImageryProvider(
    new C.SingleTileImageryProvider({ url: water.toDataURL(), tileWidth: 1, tileHeight: 1 })
  )
  C.TileMapServiceImageryProvider.fromUrl(C.buildModuleUrl('Assets/Textures/NaturalEarthII/'), {
    credit: 'Natural Earth',
  })
    .then((base) => {
      view.imageryLayers.addImageryProvider(base, 1)
      scene.requestRender()
    })
    .catch(() => console.warn('Natural Earth overview unavailable'))
  async function localMap(name) {
    const tiles = await (await fetch('deck/' + name + '.json?v=60')).json()
    const grid = new C.WebMercatorTilingScheme()
    const xs = tiles.map((t) => t[0]),
      ys = tiles.map((t) => t[1])
    const x = Math.min(...xs),
      y = Math.min(...ys),
      right = Math.max(...xs),
      bottom = Math.max(...ys)
    const canvas = document.createElement('canvas')
    canvas.width = (right - x + 1) * 256
    canvas.height = (bottom - y + 1) * 256
    const ctx = canvas.getContext('2d')
    await Promise.all(
      tiles.map(async ([i, j, z, data]) => {
        const im = new Image()
        im.src = 'data:image/jpeg;base64,' + data
        await im.decode()
        ctx.drawImage(im, (i - x) * 256, (j - y) * 256)
      })
    )
    const nw = grid.tileXYToRectangle(x, y, 13),
      se = grid.tileXYToRectangle(right, bottom, 13)
    const provider = await C.SingleTileImageryProvider.fromUrl(canvas.toDataURL(), {
      rectangle: new C.Rectangle(nw.west, se.south, se.east, nw.north),
      credit: 'USGS The National Map',
    })
    view.imageryLayers.addImageryProvider(provider, view.imageryLayers.indexOf(photo))
    scene.requestRender()
  }
  for (const name of ['ortho', 'metro'])
    localMap(name).catch((e) => console.warn('City basemap unavailable', e))
  const clouds = scene.primitives.add(new C.CloudCollection())
  let craft, airliner
  function weather(lat, lon, alt, sky) {
    clouds.removeAll()
    const n = sky === 'clear' ? 0 : sky === 'broken' ? 114 : 50
    for (let i = 0; i < n; i++) {
      const az = i * 2.4,
        d = 0.035 + 0.013 * (i % 9)
      const size = 1100 + 650 * Math.sin(13 * i)
      clouds.add({
        position: point(
          lon + d * 1.25 * Math.cos(az),
          lat + d * Math.sin(az),
          alt + (sky === 'broken' ? 1130 : 1600) + 310 * Math.sin(i)
        ),
        scale: new C.Cartesian2(size * 2.85, size * 0.83),
        maximumSize: new C.Cartesian3(38, 16, 20),
        slice: 0.38,
        brightness: 0.93,
      })
    }
  }
  const photo = view.imageryLayers.addImageryProvider(
    new C.UrlTemplateImageryProvider({
      url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}',
      maximumLevel: 17,
      credit: 'USGS The National Map · Imagery',
    })
  )
  photo.show = false
  const colors = ['#a49d90', '#b6b2aa', '#84776a', '#c6c0b4', '#716b63', '#8f9595']
  const pieces = []
  for (const [height, base, ...ring] of buildings) {
    const coords = ring.map((v, i) => (i % 2 ? 40.7 : -74) + v / 1e6)
    const positions = C.Cartesian3.fromDegreesArray(coords)
    pieces.push(
      new C.GeometryInstance({
        geometry: C.PolygonGeometry.fromPositions({
          positions,
          height: height + base,
          extrudedHeight: 0,
          vertexFormat: C.PerInstanceColorAppearance.VERTEX_FORMAT,
        }),
        attributes: {
          color: C.ColorGeometryInstanceAttribute.fromColor(
            C.Color.fromCssColorString(colors[pieces.length % colors.length])
          ),
        },
      })
    )
  }
  const city = scene.primitives.add(
    new C.Primitive({
      geometryInstances: pieces,
      appearance: new C.PerInstanceColorAppearance({
        closed: true,
        translucent: false,
        vertexShaderSource: facadeVertex,
        fragmentShaderSource: facadeFragment,
      }),
      shadows: C.ShadowMode.CAST_ONLY,
      allowPicking: false,
    })
  )
  view.creditDisplay?.addStaticCredit(new C.Credit('NYC Open Data · OurAirports'))
  let globalCity,
    center,
    sunlight = 'afternoon',
    quality = 'balanced'
  const midnight = C.JulianDate.fromIso8601('2026-06-12T00:00:00Z')
  function light(name) {
    sunlight = name
    const style = lighting[name]
    const hour = solarHour(name, center?.[2] ?? -74, center?.[1] ?? 40.7)
    view.clock.currentTime = C.JulianDate.addHours(midnight, hour, new C.JulianDate())
    const color = C.Color.fromCssColorString(style.tint)
    scene.light = new C.SunLight({ color, intensity: style.power })
    atmosphere.uniforms.horizon =
      name === 'evening' ? new C.Cartesian3(0.74, 0.72, 0.68) : new C.Cartesian3(0.88, 0.9, 0.9)
    scene.skyAtmosphere.brightnessShift = style.haze
    scene.skyAtmosphere.saturationShift = -0.13
    for (let i = 0; i < clouds.length; ++i) {
      const cloud = clouds.get(i)
      cloud.brightness = style.cloud
      cloud.color = color
    }
    scene.requestRender()
  }
  function resolution(mode = quality) {
    quality = mode
    const { clientWidth: w, clientHeight: h } = scene.canvas
    const profile = detail(mode, w, h, window.devicePixelRatio || 1)
    view.resolutionScale = profile.scale
    scene.globe.maximumScreenSpaceError = profile.error
    if (globalCity) globalCity.maximumScreenSpaceError = profile.error * 3
    atmosphere.enabled = mode !== 'economy'
    view.shadows = profile.shadows
    scene.requestRender()
  }
  return {
    light,
    resolution,
    supportsAO: C.PostProcessStageLibrary.isAmbientOcclusionSupported?.(scene) === true,
    occlusion(enabled) {
      scene.postProcessStages.ambientOcclusion.enabled = enabled
      scene.requestRender()
    },
    async connect(accessToken, assetId = 96188) {
      const resource = await C.IonResource.fromAssetId(assetId, { accessToken })
      const tiles = await C.Cesium3DTileset.fromUrl(resource, { maximumScreenSpaceError: 6 })
      globalCity = scene.primitives.add(tiles)
      city.show = false
      resolution()
    },
    onFrame: (fn) => scene.postRender.addEventListener(fn),
    get canvas() {
      return scene.canvas
    },
    setup(port, imagery, sky, jet) {
      if (craft && jet !== airliner) {
        scene.primitives.remove(craft)
        craft = null
      }
      airliner = jet
      view.entities.removeAll()
      center = port?.strips[0][0]
      weather(center?.[1] ?? 40.68, center?.[2] ?? -74.016, port?.elevation ?? 0, sky)
      city.show = !globalCity && (!port || Math.abs(center[2] + 74) < 0.4)
      light(sunlight)
      resolution()
      photo.show = imagery
      if (!port) return
      for (const strip of port.strips) {
        const r = runway(strip),
          h = port.elevation + 1
        const position = point((r.start[2] + r.end[2]) / 2, (r.start[1] + r.end[1]) / 2, h)
        view.entities.add({
          position,
          orientation: C.Transforms.headingPitchRollQuaternion(
            position,
            new C.HeadingPitchRoll(rad(r.heading), 0, 0)
          ),
          box: {
            dimensions: new C.Cartesian3(r.width, r.length, 0.22),
            material: new C.ImageMaterialProperty({ image: pavement(r), transparent: false }),
          },
        })
        for (const rev of [false, true]) {
          const end = runway(strip, rev)
          const pos = point(end.start[2], end.start[1], h + 6)
          view.entities.add({
            position: pos,
            label: {
              text: end.start[0],
              font: 'bold 17px sans-serif',
              showBackground: true,
              distanceDisplayCondition: new C.DistanceDisplayCondition(850, 15000),
            },
          })
        }
      }
    },
    imagery(value) {
      photo.show = value
      scene.requestRender()
    },
    update(s, zoom = 1, camera = 'cockpit') {
      const center = point(s.lon, s.lat, s.alt)
      if (camera !== 'cockpit' && !craft)
        craft = scene.primitives.add(aircraftPrimitive(C, airliner))
      if (craft) craft.show = camera !== 'cockpit'
      if (camera !== 'cockpit') {
        craft.modelMatrix = C.Transforms.headingPitchRollToFixedFrame(
          center,
          new C.HeadingPitchRoll(rad(s.heading - 90), rad(s.pitch), rad(s.bank))
        )
        const { angle, yaw, range } = rig(camera, s.time, airliner)
        const h = rad(s.heading + yaw),
          a = rad(angle)
        const offset = new C.Cartesian3(
          -range * Math.sin(h) * Math.cos(a),
          -range * Math.cos(h) * Math.cos(a),
          range * Math.sin(a)
        )
        const dest = C.Matrix4.multiplyByPoint(
          C.Transforms.eastNorthUpToFixedFrame(center),
          offset,
          new C.Cartesian3()
        )
        view.camera.frustum.fov = 2 * Math.atan(Math.tan(rad(33)) / Math.min(1.6, zoom))
        view.camera.setView({ destination: dest, orientation: { heading: h, pitch: -a, roll: 0 } })
        scene.requestRender()
        return
      }
      view.camera.frustum.fov = 2 * Math.atan(Math.tan(rad(38)) / zoom)
      view.camera.setView({
        destination: point(s.lon, s.lat, s.alt),
        orientation: {
          heading: rad(s.heading),
          pitch: rad(s.pitch - (12 + 2 / zoom)),
          roll: rad(s.bank),
        },
      })
      scene.requestRender()
    },
  }
}
