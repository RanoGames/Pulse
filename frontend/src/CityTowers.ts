import type { Builder, Vec } from './CityMesh'

type Kind = 'flat' | 'office' | 'tower'
const warm = '!#ffdb8d', cool = '!#7eddf9'
const bases = ['#da755d', '#2b9897', '#487dc0', '#ca6360', '#398c80', '#7669ad']
const flats = ['#ffcc92', '#fff0bd', '#ffb990', '#ffda91', '#ffeecc', '#ffc5a4']
const glass = ['#315783', '#286a82', '#665b9b', '#267d88', '#3e6096', '#554e80']
const edges = ['#629ccb', '#61b9b2', '#a495d4', '#78cbc3', '#7aa4d6', '#af98da']

// One quad per pane. The local wall frame always looks out along +Z.
function pane(m: Builder, x: number, y: number, w: number, h: number, color: string, z = .014) {
  const l = x - w / 2, r = l + w, b = y - h / 2, t = b + h
  m.quad([l,b,z], [r,b,z], [r,t,z], [l,t,z], color)
}

function skylight(m: Builder, x: number, y: number, z: number, w: number, d: number, color: string) {
  const l = x - w / 2, r = l + w, back = z - d / 2, front = back + d
  m.quad([l,y,front], [r,y,front], [r,y,back], [l,y,back], color)
}

function face(m: Builder, side: number, w: number, d: number) {
  const angle = side * Math.PI / 2, r = (side % 2 ? w : d) / 2
  return m.group([r * Math.sin(angle), 0, r * Math.cos(angle)], [0,angle,0])
}

// Replacing the whole stacked block with four walls and their clipped
// corners costs 16 triangles. The floor and roof slabs close both ends.
function storeys(m: Builder, kind: Kind, v: number, w: number, d: number,
                 from: number, to: number, rows: number, corner: string, windowColor: () => string) {
  const home = kind === 'flat', cut = home ? .11 : .21
  const story = (to - from) / rows
  for (let side = 0; side < 4; side++) {
    const wall = face(m, side, w, d)
    const span = (side % 2 ? d : w) - 2 * cut
    const a = span / 2, b = a + cut
    pane(wall, 0, (from + to) / 2, span, to - from, home ? flats[v] : glass[v], 0)
    wall.quad([a,from,0], [b,from,-cut], [b,to,-cut], [a,to,0], corner)
    const count = (kind === 'tower' ? 3 : 4) - side % 2
    const step = (span - .12) / count
    for (let row = 0; row < rows; row++) {
      const y = from + (row + .5) * story
      for (let col = 0; col < count; col++) {
        const x = step * (col - (count - 1) / 2)
        const width = home ? .62 : kind === 'office' ? .92 : .78
        pane(wall, x, y, step * width, story * (kind === 'tower' ? .71 : .56), windowColor())
      }
      if (home && side === 0) {
        const x = (v % 2 ? 1 : -1) * (v % 3 === 1 && row % 2 ? .5 : 1.5) * step
        const l = x - .42, r = x + .42, low = y - .42 * story, high = y - .12 * story
        wall.quad([l,low,.20], [r,low,.20], [r,high,.20], [l,high,.20], bases[v])
        wall.quad([l,high,.20], [r,high,.20], [r,high,0], [l,high,0], '#ffefc9')
        wall.quad([l,low,0], [l,low,.20], [l,high,.20], [l,high,0], bases[v])
        wall.quad([r,low,.20], [r,low,0], [r,high,0], [r,high,.20], bases[v])
      }
    }
  }
}

// A hipped, stepped or sloping crown with a closed top. The rise is
// the difference in height between the left and right roof edges.
function crown(m: Builder, base: Vec, top: Vec, color: string, rise = 0) {
  const [a,y,b] = base, [p,h,q] = top
  const left = h + Math.min(0,rise), right = h - Math.max(0,rise)
  const ll: Vec = [-p,left,q], lr: Vec = [p,right,q], rr: Vec = [p,right,-q], rl: Vec = [-p,left,-q]
  m.quad([-a,y,b], [a,y,b], lr, ll, color)
  m.quad([a,y,b], [a,y,-b], rr, lr, color)
  m.quad([a,y,-b], [-a,y,-b], rl, rr, color)
  m.quad([-a,y,-b], [-a,y,b], ll, rl, color)
  m.quad(ll, lr, rr, rl, color)
}

function antenna(m: Builder, x: number, z: number, low: number, high: number, lit: boolean) {
  m.cyl([x,(low + high - .14) / 2,z], .085, .042, high - low - .14, '#dae3f0', 4)
  m.cyl([x,high - .08,z], .105, 0, .16, lit ? warm : '#fa7659', 4)
}

export function highrise(m: Builder, kind: Kind, variant: number, lit: boolean): void {
  const v = ((Math.trunc(variant) % 6) + 6) % 6
  const home = kind === 'flat', tower = kind === 'tower'
  const h = home ? 4.2 + v * .41 : tower ? 8.5 + v * .7 : 6.5 + v * .3
  const paint = home ? bases[v] : edges[v]
  const strip = lit ? (home || v === 3 ? warm : cool) : paint
  // Local deterministic lighting keeps apartments stable as the camera moves.
  let seed = Math.imul(variant + (home ? 17 : tower ? 97 : 53), 0x9e3779b1)
  function windowColor() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const n = seed >>> 24
    if (!lit || n < (home ? 93 : 119)) return n % 3 ? '#1c3455' : '#305274'
    return n < (home ? 236 : 155) ? warm : cool
  }

  // Street-level lobby, twin doors and projecting entrance canopy.
  m.box([0,.52,0], [4.06,1.04,3.39], home ? bases[v] : '#263c62')
  m.box([0,1.025,0], [4.25,.13,3.64], paint)
  for (let side = 0; side < 4; side++) {
    const wall = face(m, side, 4.06, 3.39)
    for (const sign of [-1,1]) {
      pane(wall, sign * (side ? .78 : 1.29), .55, side ? 1.2 : .92, .54, windowColor())
      if (!side) pane(wall, sign * .239, .474, .431, .86, lit ? warm : '#233658')
    }
    if (!side) pane(wall, 0, 1.026, 1.47, .089, strip, .13)
  }

  if (home) {
    const roof = h - .72, rows = 3 + Math.floor(v / 2)
    storeys(m, kind, v, 3.96, 3.20, 1.075, roof, rows, paint, windowColor)
    m.box([0,roof,0], [4.17,.155,3.45], paint)
    for (let side = 0; side < 4; side++) {
      pane(face(m, side, 4.17, 3.45), 0, roof, side % 2 ? 3.28 : 4, .059, strip)
    }
    const sign = v % 2 ? -1 : 1
    if (v % 3 === 0) {
      crown(m, [2.05,roof + .07,1.68], [1.32,h - .18,.78], paint)
      m.box([sign * .91,h - .22,-.38], [.42,.36,.45], flats[v])
      m.box([sign * .91,h - .04,-.38], [.55,.08,.54], '#734758')
    } else {
      m.box([sign * .82,roof + .31,-.42], [1.39,.51,1.36], flats[v])
      m.box([sign * .82,roof + .59,-.42], [1.54,.12,1.47], paint)
      m.box([-sign * .83,roof + .16,.36], [1.26,.2,1.48], '#35557a')
      for (const dz of [-.42,0,.42]) {
        skylight(m, -sign * .83, roof + .27, .36 + dz, 1.09, .325, '#7bbad4')
      }
      if (v % 3 === 1) antenna(m, sign * .67, .91, roof + .05, h, lit)
      else m.box([sign * .79,h - .045,-.43], [.58,.09,.63], '#4c697e')
    }
    return
  }

  if (!tower) {
    const roof = h - 1.04
    storeys(m, kind, v, 3.85, 3.13, 1.075, roof, 5 + Math.floor(v / 2), paint, windowColor)
    m.box([0,roof,0], [4.02,.105,3.28], strip)
    if (v % 3 === 0) {
      const rise = v ? -.68 : .68
      crown(m, [1.91,roof + .04,1.56], [1.7,h,1.36], glass[v], rise)
      const deck = m.group([0,h - .33,0], [0,0,-Math.atan(rise / 3.4)])
      for (const z of [-.78,0,.78]) skylight(deck, 0, 0, z, 2.92, .54, paint)
    } else {
      m.box([0,roof + .26,0], [3.15,.45,2.38], glass[v])
      m.box([0,roof + .516,0], [3.24,.091,2.5], paint)
      if (v % 3 === 1) {
        for (const x of [-.79,.79]) {
          m.box([x,h - .25,0], [1.12,.48,1.53], '#94b0cb')
          skylight(m, x, h, 0, .88, 1.33, '#435885')
        }
      } else antenna(m, v % 2 ? -.81 : .81, -.11, roof + .55, h, lit)
    }
    return
  }

  // Art deco towers get a narrower lantern level and a tapering spire.
  const rows = 6 + Math.ceil(v / 2), upper = 2 + v % 2
  const roof = h - 1.69 - .16 * (v % 3)
  const shoulder = roof - (roof - 1.075) * upper / rows
  const step = (v % 3 - 1) * .28, width = v % 2 ? 2.26 : 2.72
  storeys(m, kind, v, 3.58, 2.97, 1.075, shoulder, rows - upper, strip, windowColor)
  m.box([0,shoulder,0], [3.74,.147,3.12], paint)
  const head = m.group([step,0,0])
  storeys(head, kind, v, width, 2.22, shoulder + .05, roof, upper, paint, windowColor)
  head.box([0,roof,0], [width + .16,.128,2.36], strip)
  crown(head, [width / 2,roof + .05,1.11], [.65,roof + .58,.56], paint)
  head.box([0,roof + .646,0], [1.12,.154,.93], glass[v])
  antenna(head, 0, 0, roof + .7, h, lit)
}
