// Draws the SleepyGreenlight artwork for Steam. Everything is drawn here from scratch, no logos or images are used.
// Usage: npm i @resvg/resvg-js @expo-google-fonts/barlow && node make-art.js
// Font: Barlow, SIL Open Font License
const fs = require('fs'), { Resvg } = require('@resvg/resvg-js')
const path = require('path'), out = __dirname
const fonts = ['500Medium/Barlow_500Medium.ttf', '700Bold/Barlow_700Bold.ttf'].map((f) => path.join(path.dirname(require.resolve('@expo-google-fonts/barlow/package.json')), f))
const defs = `<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#090d14"/><stop offset=".45" stop-color="#0d2c33"/><stop offset="1" stop-color="#2f7350"/></linearGradient>
<linearGradient id="mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9fff0" stop-opacity=".2"/><stop offset=".6" stop-color="#d9fff0" stop-opacity="0"/></linearGradient>
<linearGradient id="cloud" gradientUnits="userSpaceOnUse" x1="0" y1="-1.2" x2="0" y2=".95"><stop offset="0" stop-color="#4fae35"/><stop offset="1" stop-color="#2c7f22"/></linearGradient>
<radialGradient id="moonglow"><stop offset="0" stop-color="#c9ffe6" stop-opacity=".3"/><stop offset="1" stop-color="#c9ffe6" stop-opacity="0"/></radialGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#5de05a" stop-opacity=".4"/><stop offset="1" stop-color="#5de05a" stop-opacity="0"/></radialGradient>
<linearGradient id="body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b444c"/><stop offset="1" stop-color="#181d22"/></linearGradient>
<linearGradient id="screen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#061018"/><stop offset=".62" stop-color="#14606a"/><stop offset=".63" stop-color="#0b3a44"/><stop offset="1" stop-color="#04141a"/></linearGradient>
<radialGradient id="knob"><stop offset="0" stop-color="#2a3138"/><stop offset="1" stop-color="#0d1114"/></radialGradient></defs>`
const at = (x, y, s, b, r = 0) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${b}</g>`
const crescent = `<path d="M.666-.746A1 1 0 1 1-.666-.746 .78 .78 0 1 0 .666-.746Z"/>`
const mark = `${crescent}<rect x="-.1" y="-1.12" width=".2" height=".86" rx=".1"/>`
const cloud = `<g fill="url(#cloud)"><circle cx="-1.08" cy=".33" r=".62"/><circle cx="-.12" cy="-.25" r=".95"/><circle cx=".98" cy=".2" r=".75"/><rect x="-1.08" y="0" width="2.06" height=".95"/></g>`
const badge = `${cloud}<g fill="#fff">${at(-.05, .1, .7, mark, 18)}</g>`
const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const stars = (w, h, n, seed, k = 1) => { const f = rng(seed); return Array.from({ length: n }, () => `<circle cx="${(f() * w).toFixed(1)}" cy="${(f() * h).toFixed(1)}" r="${(k * (.7 + f() * 1.3)).toFixed(2)}" fill="#fff" fill-opacity="${(.25 + f() * .6).toFixed(2)}"/>`).join('') }
// Overlapping translucent puffs, denser toward the bottom
const mist = (w, h, s, seed, top = .62) => { const f = rng(seed); let g = ''
  for (let row = 0; row < 4; row++) for (let x = -s; x < w + s; x += s * (.75 + f() * .5)) { const r = s * (.55 + f() * .6); g += `<circle cx="${x.toFixed(1)}" cy="${(h * (top + row * .13) + r * .6 + f() * s * .35).toFixed(1)}" r="${r.toFixed(1)}" fill="url(#mist)"/>` } return g }
const sky = (w, h, s, seed, k) => `<rect width="${w}" height="${h}" fill="url(#sky)"/>${stars(w, h * .6, Math.round(w * h / 9000 / (k * k)), seed, k)}`
const moon = `<circle r="2.6" fill="url(#moonglow)"/><g fill="#e6fff4" fill-opacity=".92" transform="rotate(35)">${crescent}</g>`
const stick = (x, y) => `<circle cx="${x}" cy="${y}" r=".5" fill="#0c0f12"/><circle cx="${x}" cy="${y}" r=".38" fill="url(#knob)" stroke="#4a545c" stroke-width=".04"/>`
const pad = (x, y) => `<rect x="${x - .52}" y="${y - .52}" width="1.04" height="1.04" rx=".16" fill="#1a1f24" stroke="#454e56" stroke-width=".035"/>`
const deck = `<rect x="-5.2" y="-2.1" width="10.4" height="4.3" rx="1.5" fill="#05080a" fill-opacity=".45"/><rect x="-5.2" y="-2.2" width="10.4" height="4.3" rx="1.5" fill="url(#body)" stroke="#57616a" stroke-width=".05"/>
<rect x="-3.05" y="-1.9" width="6.1" height="3.7" rx=".14" fill="#050708"/><rect x="-2.85" y="-1.7" width="5.7" height="3.3" fill="url(#screen)"/>
${at(.0, -.62, .5, moon)}<g fill="#c9ffe6">${[[.62, .5, .34], [.8, .74, .26], [.5, .98, .18], [.3, 1.2, .11]].map(([w, y, o]) => `<rect x="${-w / 2}" y="${y}" width="${w}" height=".07" rx=".035" fill-opacity="${o}"/>`).join('')}</g>
${[[-2.2, -1.3], [-1.5, -.7], [1.7, -1.2], [2.3, -.4], [1.2, -.2], [-2.5, -.1]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".03" fill="#fff" fill-opacity=".8"/>`).join('')}
<g fill="#0c0f12"><rect x="-4.68" y="-1.36" width=".72" height=".24" rx=".04"/><rect x="-4.44" y="-1.6" width=".24" height=".72" rx=".04"/></g>${stick(-3.68, -.32)}${pad(-3.95, .98)}
${[[4.32, -1.5], [4.32, -.98], [4.06, -1.24], [4.58, -1.24]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".13" fill="#0c0f12"/>`).join('')}${stick(3.68, -.32)}${pad(3.95, .98)}`
const words = (x, y, s, anchor = 'middle') => `<g font-family="Barlow" text-anchor="${anchor}" fill="#fff"><text x="${x}" y="${y}" font-size="${s}" font-weight="700">SLEEPY</text><text x="${x}" y="${y + s * .88}" font-size="${s}" font-weight="700">GREENLIGHT</text><text x="${x}" y="${y + s * 1.34}" font-size="${s * .33}" font-weight="500" letter-spacing="${s * .1}" fill="#cfe9dc">REMOTE PLAY</text></g>`
const svg = (w, h, b) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${defs}${b}</svg>`
const art = {
  icon: svg(512, 512, at(256, 285, 146, badge)),
  portrait: svg(600, 900, `${sky(600, 900, 1, 42, 1)}${mist(600, 900, 110, 7, .6)}<circle cx="300" cy="185" r="260" fill="url(#glow)"/>${at(300, 185, 92, badge)}${words(300, 385, 88)}${at(300, 706, 53, deck)}`),
  wide: svg(920, 430, `${sky(920, 430, 1, 9, 1)}${mist(920, 430, 80, 5, .55)}<circle cx="208" cy="125" r="200" fill="url(#glow)"/>${at(208, 126, 64, badge)}${words(208, 262, 62)}${at(706, 215, 53, deck)}`),
  hero: svg(3840, 1240, `${sky(3840, 1240, 1, 1234, 2.2)}${mist(3840, 1240, 260, 21, .5)}${at(2850, 590, 185, deck)}`),
  logo: svg(1360, 520, `${at(216, 190, 115, badge)}<g font-family="Barlow" font-weight="700" font-size="150" fill="#fff"><text x="450" y="160">SLEEPY</text><text x="450" y="292">GREENLIGHT</text></g><g font-family="Barlow" font-weight="500" font-size="66" fill="#fff"><text x="20" y="415">Xbox remote play for Steam Deck.</text><text x="20" y="492">Picks up where you left off after sleep.</text></g>`),
}
const render = (s) => new Resvg(s, { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Barlow' } }).render().asPng()
const png = {}; for (const [n, s] of Object.entries(art)) fs.writeFileSync(`${out}/${n}.png`, png[n] = render(s))
// Picture for the README
const img = (n, x, y, w, h) => `<image x="${x}" y="${y}" width="${w}" height="${h}" xlink:href="data:image/png;base64,${png[n].toString('base64')}"/>`
fs.writeFileSync(`${out}/banner.png`, render(svg(1280, 413, `${img('hero', 0, 0, 1280, 413)}${img('logo', 32, 200, 500, 191)}`)))
