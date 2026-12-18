// The clock uses nominal local solar time for this visualization, never JSBSim time.
export const lighting = {
  morning: { hour: 7.25, tint: '#ffedd7', power: 1.75, haze: -0.04, cloud: 0.84 },
  noon: { hour: 12, tint: '#fffdfa', power: 2.1, haze: 0, cloud: 0.98 },
  afternoon: { hour: 16.75, tint: '#ffefd8', power: 1.95, haze: -0.02, cloud: 0.94 },
  evening: { hour: 18.8, tint: '#ffc68f', power: 1.75, haze: -0.11, cloud: 0.8 },
}

export function solarHour(name, longitude, latitude = 0) {
  // Scale the hour offset by the approximate half-day on 12 June.
  const sunrise = -Math.tan((latitude * Math.PI) / 180) * Math.tan((23.1 * Math.PI) / 180)
  const halfDay = (Math.acos(Math.min(1, Math.max(-1, sunrise))) * 12) / Math.PI
  return 12 + ((lighting[name].hour - 12) * halfDay) / 7.4 - longitude / 15
}

// Use a physical pixel budget on large panels. The physics step is independent.
export function detail(mode, w, h, ratio) {
  const studio = mode === 'studio'
  const economy = mode === 'economy'
  const pixels = studio ? 5500000 : economy ? 1080000 : 2800000
  const scale = studio ? Math.max(1.25, ratio) : economy ? 0.8 : Math.min(1.4, ratio)
  return {
    scale: Math.min(2, scale, Math.sqrt(pixels / Math.max(1, w * h))),
    shadows: studio,
    error: economy ? 3 : studio ? 1 : 1.75,
  }
}

// Local WGS84 basis at the center of our Manhattan dataset. Subtract the
// origin before adding the low bits to keep the window grid fixed in flight.
export const facadeVertex = `
in vec3 position3DHigh;
in vec3 position3DLow;
in vec3 normal;
in vec4 color;
in float batchId;
out vec3 v_normalEC;
out vec3 v_positionEC;
out vec4 v_color;
out vec2 v_meters;
void main() {
  vec4 p = czm_computePosition();
  v_positionEC = (czm_modelViewRelativeToEye * p).xyz;
  v_normalEC = czm_normal * normal;
  v_color = color;
  vec3 up = vec3(0.20897014, -0.72876550, 0.65209840);
  vec3 here = (position3DHigh - vec3(1334741., -4654796., 4137223.)) + position3DLow;
  v_meters = vec2(dot(here,cross(up,normal)), dot(here,up));
  gl_Position = czm_modelViewProjectionRelativeToEye * p;
}
`

// Procedural glazing on measured building footprints. The pitch and finish
// are illustrative. Integrate the cell pattern into a mean at long distances.
export const facadeFragment = `
in vec3 v_normalEC;
in vec3 v_positionEC;
in vec4 v_color;
in vec2 v_meters;
void main() {
  vec3 n = normalize(v_normalEC);
  vec3 v = normalize(-v_positionEC);
  vec3 l = czm_lightDirectionEC;
  vec3 up = czm_viewRotation * vec3(0.20897014, -0.72876550, 0.65209840);
  float top = smoothstep(0.75, 0.95, abs(dot(n,up)));
  vec2 cell = v_meters / vec2(2.2, 3.8);
  vec2 footprint = max(fwidth(cell), vec2(0.001));
  vec2 edge = abs(fract(cell)-0.5);
  vec2 border = vec2(0.395,0.34);
  vec2 panes = 1.0 - smoothstep(border - 0.5*footprint, border + 0.5*footprint, edge);
  float lod = smoothstep(0.25, 0.95, max(footprint.x,footprint.y));
  float glass = (1.0-top) * mix(panes.x * panes.y, 0.54, lod);
  vec3 reflectDir = reflect(-v,n);
  float sky = 0.5 + 0.5*dot(reflectDir,up);
  float facing = max(dot(n,v),0.0);
  float sun = max(dot(n,l),0.0);
  float fresnel = 0.04 + 0.96*pow(1.0 - clamp(facing,0.0,1.0),5.0);
  vec3 reflected = mix(vec3(0.08,0.09,0.1), vec3(0.50,0.68,0.83),sky);
  vec3 stone = czm_gammaCorrect(v_color).rgb;
  vec3 light = czm_lightColor * sun;
  vec3 wall = stone * (vec3(0.43,0.45,0.49) + light*0.62 + 0.13*top);
  float highlight = pow(max(dot(reflectDir,l),0.0), 85.0);
  vec3 window = reflected * (0.58 + fresnel) + light * (0.18 + highlight*1.4);
  vec3 surface = mix(wall,window,glass);
  float air = 1.0 - exp(-0.000085 * length(v_positionEC));
  out_FragColor = vec4(mix(surface, vec3(0.66,0.73,0.8), air),1.0);
}
`

// A single surface per strip instead of dozens of independently placed boxes.
// The painted features are generic, never chart data or guidance cues.
export function pavement({ width, length, start, end }) {
  const sheet = document.createElement('canvas')
  sheet.width = 128
  sheet.height = 2048
  const c = sheet.getContext('2d')
  c.scale(sheet.width / width, sheet.height / length)
  const asphalt = c.createLinearGradient(0, 0, width, 0)
  for (const [at, color] of [
    [0, '#686862'],
    [0.28, '#51514d'],
    [0.42, '#434440'],
    [0.5, '#50504c'],
    [0.58, '#434440'],
    [0.72, '#51514d'],
    [1, '#686862'],
  ])
    asphalt.addColorStop(at, color)
  c.fillStyle = asphalt
  c.fillRect(0, 0, width, length)
  c.fillStyle = '#eeeeea'
  for (const x of [0.6, width - 1.5]) c.fillRect(x, 0, 0.9, length)
  const steps = Math.max(1, Math.floor((length - 220) / 60))
  for (let i = 0; i < steps; i++) {
    const y = length / 2 + (i - (steps - 1) / 2) * 60
    c.fillRect(width / 2 - 0.55, y - 15, 1.1, 30)
  }
  for (const [reverse, id] of [
    [false, start[0]],
    [true, end[0]],
  ]) {
    c.save()
    c.translate(width / 2, reverse ? 0 : length)
    if (reverse) c.rotate(Math.PI)
    const n = Math.max(2, Math.floor(width / 8))
    for (const side of [-1, 1]) {
      c.save()
      c.scale(side, 1)
      for (let i = 0; i < n; i++) c.fillRect(2.2 + 3.6 * i, -36, 1.85, 29)
      if (length >= 1000) c.fillRect(width * 0.19, -330, width * 0.13, 45)
      c.restore()
    }
    c.scale(1, 2.1)
    c.font = 'bold 15px sans-serif'
    c.textAlign = 'center'
    c.fillText(id, 0, -26, width * 0.76)
    c.restore()
  }
  return sheet
}

// Blend distant surfaces toward the horizon using Cesium's logarithmic depth.
// Skip the sky and UI. This effect is omitted in the performance profile.
export const aerialPerspective = `
uniform sampler2D colorTexture;
uniform sampler2D depthTexture;
uniform vec3 horizon;
in vec2 v_textureCoordinates;
void main() {
  vec4 color = texture(colorTexture, v_textureCoordinates);
  float depth = czm_unpackDepth(texture(depthTexture, v_textureCoordinates));
  if (depth > 0.0 && depth < 1.0) {
    vec4 eye = czm_windowToEyeCoordinates(gl_FragCoord.xy, depth);
    float distanceKm = length(eye.xyz) / (1000.0 * max(0.000001, eye.w));
    float haze = 1.0 - exp(-0.0036 * distanceKm * distanceKm);
    color.rgb = mix(color.rgb, horizon, haze);
  }
  out_FragColor = color;
}
`
