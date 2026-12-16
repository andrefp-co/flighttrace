import { runway } from './flight.mjs?v=57'
export function scenery(C, buildings) {
  const view = new C.Viewer('globe', {
    baseLayer: false,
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
  scene.screenSpaceCameraController.enableInputs = false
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
    const tiles = await (await fetch('deck/' + name + '.json?v=57')).json()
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
  function weather(lat, lon, alt) {
    clouds.removeAll()
    for (let i = 0; i < 50; i++) {
      const az = i * 2.4,
        d = 0.06 + 0.013 * (i % 9)
      const size = 1100 + 650 * Math.sin(13 * i)
      clouds.add({
        position: point(
          lon + d * 1.25 * Math.cos(az),
          lat + d * Math.sin(az),
          alt + 1600 + 440 * Math.sin(i)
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
      appearance: new C.PerInstanceColorAppearance({ closed: true, translucent: false }),
      allowPicking: false,
    })
  )
  view.creditDisplay?.addStaticCredit(new C.Credit('NYC Open Data · OurAirports'))
  const rect = (r, offset, length, width, color, h) => {
    const a = rad(r.heading),
      v = offset + length / 2
    const start = point(r.start[2], r.start[1], h)
    const local = C.Transforms.eastNorthUpToFixedFrame(start)
    const pos = C.Matrix4.multiplyByPoint(
      local,
      new C.Cartesian3(Math.sin(a) * v, Math.cos(a) * v, 0),
      new C.Cartesian3()
    )
    view.entities.add({
      position: pos,
      orientation: C.Transforms.headingPitchRollQuaternion(pos, new C.HeadingPitchRoll(a, 0, 0)),
      box: {
        dimensions: new C.Cartesian3(width, length, 0.22),
        material: C.Color.fromCssColorString(color),
      },
    })
  }
  let globalCity
  return {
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
      scene.requestRender()
    },
    setup(port, imagery) {
      view.entities.removeAll()
      const center = port?.strips[0][0]
      weather(center?.[1] ?? 40.68, center?.[2] ?? -74.016, port?.elevation ?? 0)
      city.show = !globalCity && (!port || Math.abs(center[2] + 74) < 0.4)
      const noon = C.JulianDate.fromIso8601('2026-06-12T15:30:00Z')
      view.clock.currentTime = C.JulianDate.addHours(
        noon,
        -(center?.[2] ?? -74) / 15,
        new C.JulianDate()
      )
      photo.show = imagery
      if (!port) return
      for (const strip of port.strips) {
        const r = runway(strip),
          h = port.elevation + 1
        rect(r, 0, r.length, r.width, '#393936', h)
        for (let i = 60; i < r.length - 60; i += 65) rect(r, i, 30, 1.1, '#eeeeeb', h + 0.3)
        for (const rev of [false, true]) {
          const end = runway(strip, rev)
          rect(end, 6, 4, end.width * 0.95, '#f5f4ee', h + 0.4)
          const pos = point(end.start[2], end.start[1], h + 6)
          view.entities.add({
            position: pos,
            label: {
              text: end.start[0],
              font: 'bold 17px sans-serif',
              showBackground: true,
              distanceDisplayCondition: new C.DistanceDisplayCondition(0, 15000),
            },
          })
        }
      }
    },
    imagery(value) {
      photo.show = value
      scene.requestRender()
    },
    update(s) {
      view.camera.frustum.fov = rad(76)
      view.camera.setView({
        destination: point(s.lon, s.lat, s.alt),
        orientation: { heading: rad(s.heading), pitch: rad(s.pitch - 14), roll: rad(s.bank) },
      })
      scene.requestRender()
    },
  }
}
