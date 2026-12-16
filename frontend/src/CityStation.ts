import type { Builder, Vec } from './CityMesh'

const ink = '#234357'
const steel = '#47667a'
const brick = '#ffdb99'
const ivory = '#fff0cc'
const tile = '#168e96'
const trim = '#59cfc3'
const copper = '#f58a45'

// The slanted enamel sign has a raised rim and a solid lightning bolt.
function badge(m: Builder, running: boolean) {
  const sign = m.group([-.61, 1.79, 1.53], [-.19, 0, 0])
  const disk = sign.group([0, 0, 0], [Math.PI / 2, 0, 0])
  disk.cyl([0, -.045, 0], .79, .79, .25, ink, 16)
  disk.cyl([0, .09, 0], .79, .74, .11, running ? '!#74ffda' : ivory, 16)
  disk.cyl([0, .15, 0], .655, .655, .036, running ? '#146278' : ink, 16)

  const top: Vec[] = [
    [-.04, .56, .245], [-.38, -.08, .245], [-.04, -.08, .245],
    [-.23, -.59, .245], [.39, .12, .245], [.08, .12, .245], [.36, .56, .245],
  ]
  const color = running ? '!#ffea53' : '#f5ae42'
  for (let i = 0; i < top.length; i++) {
    const a = top[i]
    const b = top[(i + 1) % top.length]
    sign.quad(a, [a[0], a[1], .165], [b[0], b[1], .165], b, '#dc6a2c')
  }
  const [a, b, c, d, e, f, g] = top
  sign.quad(a, b, c, f, color)
  sign.tri(a, f, g, color)
  sign.tri(c, d, e, color)
  sign.tri(c, e, f, color)
}

// The brick bands share the same tapered profile. The inset caps mark
// the smoke origins at (-1.50, 5.20, -1.08) and (0.12, 4.52, -1.08).
function stack(m: Builder, x: number, height: number, radius: number) {
  const z = -1.08
  m.cyl([x, 1.81, z], radius + .26, radius + .18, .42, steel, 12)
  m.cyl([x, 2.01, z], radius + .22, radius + .22, .13, copper, 12)
  const base = 2.07
  const band = (height - .16 - base) / 6
  for (let i = 0; i < 6; i++) {
    const r = radius + .06 + (6 - i) * .023
    m.cyl([x, base + (i + .5) * band, z], r, r - .023, band, i % 2 ? ivory : '#e95346', 12)
  }
  m.cyl([x, height - .10, z], radius + .115, radius + .115, .18, '#e95346', 12)
  m.cyl([x, height - .011, z], radius, radius, .022, '#283747', 12)
}

export function station(m: Builder, power: number, lit: boolean): void {
  const running = lit && power >= 100
  const glass = running ? (lit ? '!#fff096' : '!#ffc455') : '#345770'
  const beacon = running ? '!#6bffb4' : '!#ff654a'

  // Foundation, turbine hall and standing-seam roof.
  m.box([0, .1, 0], [5.4, .2, 3.8], '#89a2ad', .08)
  m.box([-.61, 1.06, .30], [3.66, 1.88, 2.10], brick, .055)
  m.box([-.61, .325, .30], [3.73, .26, 2.17], steel)
  for (const side of [-1, 1]) {
    const z = .30 + side * 1.055
    m.tri([-.61 - side * 1.83, 1.94, z], [-.61 + side * 1.83, 1.94, z], [-.61, 2.72, z], brick)
    const roof = m.group([-.61 + side * .99, 2.38, .37], [0, 0, -side * Math.atan2(.76, 1.98)])
    roof.box([0, 0, 0], [2.19, .23, 2.34], tile, .045)
    roof.box([0, -.01, 1.155], [2.18, .18, .075], trim)
    for (const seam of [-.78, -.04, .70]) roof.box([0, .119, seam], [2.12, .045, .052], trim)
  }
  m.box([-.61, 2.86, .37], [.22, .16, 2.41], trim, .055)

  // Entrance and tall glazed bays facing the street.
  m.box([-.61, .645, 1.40], [.99, .94, .18], ink)
  m.box([-.61, .255, 1.63], [1.15, .12, .49], ivory, .04)
  for (const side of [-1, 1]) {
    m.box([-.61 + side * .201, .66, 1.5], [.37, .73, .07], tile)
    const x = -.61 + side * 1.22
    m.box([x, 1.15, 1.377], [.76, 1.26, .105], ink)
    for (const dx of [-.158, .158]) m.box([x + dx, 1.15, 1.437], [.248, 1.08, .035], glass)
    m.box([x, 1.39, 1.46], [.69, .065, .04], ink)
    m.box([x, .515, 1.445], [.85, .105, .21], ivory)
  }
  badge(m, running)

  // Side windows, rain pipe and service wall.
  for (const z of [-.31, .30, .91]) {
    m.box([-2.461, 1.145, z], [.08, 1.24, .52], ink)
    m.box([-2.51, 1.145, z], [.035, 1.08, .39], glass)
    m.box([-2.53, 1.38, z], [.03, .069, .43], ink)
  }
  m.beam([-2.53, .35, 1.27], [-2.53, 2, 1.27], .076, copper)
  for (const y of [.5, 1.68]) m.cyl([-2.53, y, 1.27], .097, .097, .085, ink)
  m.box([-.61, .91, -1.10], [3.62, 1.54, 1.20], '#dfab77', .08)
  m.box([-.61, 1.64, -1.10], [3.78, .18, 1.29], tile, .055)
  m.box([-.61, .90, -1.717], [3.31, 1.02, .10], ink)
  for (const x of [-1.50, .12]) {
    for (const dx of [-.5, .5]) m.beam([x + dx, .4, -1.78], [x + dx, 1.16, -1.78], .085, copper)
    m.beam([x - .5, 1.16, -1.78], [x + .5, 1.16, -1.78], .086, copper)
    for (const y of [.65, .87]) m.box([x, y, -1.776], [.61, .095, .08], steel)
  }
  stack(m, -1.50, 5.20, .24)
  stack(m, .12, 4.52, .21)

  // Low annex. The fan and warning light stay visible from overhead.
  const wing = m.group([1.85, 0, 0])
  wing.box([0, .83, 0], [1.40, 1.38, 2.68], ivory, .07)
  wing.box([0, 1.52, 0], [1.53, .23, 2.84], tile, .06)
  wing.box([0, 1.64, 0], [1.37, .07, 2.67], trim)
  wing.cyl([0, 1.74, .47], .61, .56, .16, steel, 12)
  wing.cyl([0, 1.81, .47], .49, .49, .057, ink, 12)
  for (let i = 0; i < 3; i++) {
    const blade = wing.group([0, 1.858, .47], [0, i * Math.PI / 3, 0])
    blade.box([0, 0, 0], [.86, .047, .119], '#9cbccc')
  }
  wing.cyl([0, 1.90, .47], .15, .12, .103, copper)
  wing.box([0, 1.82, -.72], [1, .41, .71], steel, .08)
  wing.cyl([0, 2.02, -.72], .26, .225, .12, ink)
  wing.ball([0, 2.12, -.72], [.195, .225, .195], beacon)

  wing.box([.71, .86, 0], [.08, .95, 2.15], ink)
  for (const z of [-.76, -.38, 0, .38, .76]) {
    wing.box([.765, .86, z], [.078, .76, .17], steel)
  }
  wing.box([0, .86, 1.36], [1.16, .86, .13], ink, .04)
  for (let i = 0; i < 5; i++) {
    const color = power > i * 20 ? running ? '!#6bffb4' : '!#ffb446' : steel
    wing.box([-.4 + i * .2, .86, 1.445], [.14, .59, .07], color)
  }
}
