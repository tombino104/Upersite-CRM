// Mappa attività: il server del CRM fa da tramite verso OpenStreetMap.
// - I pezzi di mappa, la ricerca dei luoghi e la ricerca delle attività partono dal server,
//   con un nome che identifica l'app come chiedono le regole di OpenStreetMap
//   (il browser non manda il "Referer" perché il CRM lo nasconde, e OpenStreetMap blocca le richieste anonime).
// - OpenStreetMap vede solo il server, non il dispositivo di chi usa il CRM.
// - I pezzi di mappa restano in memoria qualche giorno: meno richieste ai server dei volontari.

import { Buffer } from 'buffer'
import dns from 'dns/promises'
import net from 'net'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { overpassQuery } from '../src/utils/mapPlaces.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))

function appVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(HERE, '..', 'package.json'), 'utf-8')).version || 'dev' } catch { return 'dev' }
}

const USER_AGENT = `Upersite-CRM/${appVersion()} (+https://github.com/tombino104/Upersite-CRM)`
const TILE_URL = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'
const NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse'
// Server Overpass pubblici, in ordine: se uno non risponde (o risponde con un errore) si prova il successivo.
// Nelle prove (dicembre 2026) openstreetmap.fr risponde in 1-2 secondi in tutto il mondo,
// mail.ru in pochi secondi, overpass-api.de è spesso al completo.
const OVERPASS_SERVERS = [
  { url: 'https://overpass.openstreetmap.fr/api/interpreter', timeout: 45000 },
  { url: 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', timeout: 45000 },
  { url: 'https://overpass-api.de/api/interpreter', timeout: 90000 },
]

const TILE_CACHE_MAX = 1500 // circa 20-30 MB
const TILE_TTL_MS = 7 * 24 * 3600 * 1000
const TILE_PARALLEL = 6
const MAX_BBOX_DEG = 0.15 // circa 15 km: la mappa chiede le attività solo da vicino
const MAX_BODY_BYTES = 4096
// Confini dei comuni: quadrati di 0,25° (come COMUNI_CELL nel browser), tenuti su disco per 90 giorni
const COMUNI_CELL = 0.25
const COMUNI_TTL_MS = 90 * 24 * 3600 * 1000
const COMUNI_MEM_MAX = 200
const SIMPLIFY_DEG = 0.00012 // circa 10 m: confini leggeri ma precisi

// ---------- Geometria dei confini ----------

// Unisce i pezzi di confine (vie) in anelli chiusi
function joinRings(ways) {
  const key = p => `${p[0].toFixed(7)},${p[1].toFixed(7)}`
  const left = ways.filter(w => w.length > 1).map(w => w.slice())
  const rings = []
  while (left.length) {
    let ring = left.shift()
    let grown = true
    while (grown && key(ring[0]) !== key(ring[ring.length - 1])) {
      grown = false
      const end = key(ring[ring.length - 1])
      for (let i = 0; i < left.length; i++) {
        const w = left[i]
        if (key(w[0]) === end) ring = ring.concat(w.slice(1))
        else if (key(w[w.length - 1]) === end) ring = ring.concat(w.slice(0, -1).reverse())
        else continue
        left.splice(i, 1)
        grown = true
        break
      }
    }
    if (ring.length >= 4) rings.push(ring)
  }
  return rings
}

// Douglas-Peucker: toglie i punti che non cambiano la forma
function simplify(points, eps) {
  if (points.length < 5) return points
  // Anello chiuso (inizio = fine): si divide nel punto più lontano dall'inizio e si semplificano le due metà
  const [fy, fx] = points[0]
  const [ly, lx] = points[points.length - 1]
  if (fy === ly && fx === lx) {
    let far = 1
    let best = -1
    for (let i = 1; i < points.length - 1; i++) {
      const d = (points[i][0] - fy) ** 2 + (points[i][1] - fx) ** 2
      if (d > best) { best = d; far = i }
    }
    return simplifyOpen(points.slice(0, far + 1), eps).concat(simplifyOpen(points.slice(far), eps).slice(1))
  }
  return simplifyOpen(points, eps)
}

function simplifyOpen(points, eps) {
  if (points.length < 3) return points
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [ay, ax] = points[a]
    const [by, bx] = points[b]
    const dx = bx - ax
    const dy = by - ay
    const len = Math.hypot(dx, dy) || 1e-12
    let max = 0
    let idx = -1
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * (points[i][1] - ax) - dx * (points[i][0] - ay)) / len
      if (d > max) { max = d; idx = i }
    }
    if (idx > 0 && max > eps) { keep[idx] = 1; stack.push([a, idx], [idx, b]) }
  }
  return points.filter((_, i) => keep[i])
}

function comuneFromRelation(rel) {
  const ways = (rel.members || [])
    .filter(m => m.type === 'way' && m.role !== 'inner' && Array.isArray(m.geometry))
    .map(m => m.geometry.map(g => [g.lat, g.lon]))
  const rings = joinRings(ways)
    .map(r => simplify(r, SIMPLIFY_DEG).map(([lat, lng]) => [+lat.toFixed(5), +lng.toFixed(5)]))
    .filter(r => r.length >= 4)
  if (!rings.length) return null
  let s = 90, w = 180, n = -90, e = -180
  for (const r of rings) for (const [lat, lng] of r) {
    if (lat < s) s = lat; if (lat > n) n = lat; if (lng < w) w = lng; if (lng > e) e = lng
  }
  const t = rel.tags || {}
  return { id: rel.id, name: t['name:it'] || t.name || 'Comune', bbox: [s, w, n, e], rings }
}

function sendJson(res, status, data) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(data))
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', c => {
      size += c.length
      if (size > MAX_BODY_BYTES) { reject(Object.assign(new Error('Richiesta troppo grande'), { status: 413 })); req.destroy(); return }
      chunks.push(c)
    })
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf-8') || '{}')) } catch { reject(Object.assign(new Error('Richiesta non valida'), { status: 400 })) }
    })
    req.on('error', reject)
  })
}

async function fetchWithTimeout(url, options = {}, ms = 30000) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), ms)
  try {
    return await fetch(url, { ...options, signal: ctrl.signal, headers: { 'User-Agent': USER_AGENT, ...(options.headers || {}) } })
  } finally {
    clearTimeout(t)
  }
}

// ---------- Siti dentro il CRM: si possono mostrare in una finestra interna? ----------
// Ogni sito decide se farsi aprire dentro altre pagine (X-Frame-Options, Content-Security-Policy frame-ancestors).
// Il server guarda solo le intestazioni della risposta, e solo verso indirizzi pubblici (mai la rete di casa).

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number)
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  }
  const v = ip.toLowerCase()
  if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7))
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80')
}

async function assertPublicHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '')
  if (/^(localhost|.*\.local|.*\.internal|.*\.lan|.*\.home)$/i.test(host)) throw new Error('indirizzo locale')
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true })
  if (!addrs.length || addrs.some(a => isPrivateIp(a.address))) throw new Error('indirizzo locale')
}

function blocksFraming(headers) {
  const xfo = (headers.get('x-frame-options') || '').toLowerCase()
  if (xfo.includes('deny') || xfo.includes('sameorigin')) return true
  const csp = headers.get('content-security-policy') || ''
  const fa = csp.split(';').map(s => s.trim()).find(s => s.toLowerCase().startsWith('frame-ancestors'))
  if (!fa) return false
  const sources = fa.split(/\s+/).slice(1)
  return !sources.includes('*')
}

async function readStart(r, limit = 300000) {
  const reader = r.body?.getReader()
  if (!reader) return ''
  const parts = []
  let size = 0
  while (size < limit) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    size += value.length
  }
  reader.cancel().catch(() => {})
  const bytes = Buffer.concat(parts)
  const charset = /charset=["']?([\w-]+)/i.exec(r.headers.get('content-type') || '')?.[1] || /<meta[^>]+charset=["']?([\w-]+)/i.exec(bytes.toString('latin1', 0, 2048))?.[1] || 'utf-8'
  try { return new TextDecoder(charset).decode(bytes) } catch { return bytes.toString('utf-8') }
}

function pageInfo(html, base) {
  const metas = {}
  for (const [tag] of html.matchAll(/<meta\s[^>]{1,3000}>/gi)) {
    const attr = name => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m ? m[1] ?? m[2] ?? m[3] : '' }
    const key = (attr('property') || attr('name')).toLowerCase()
    if (key && !metas[key]) metas[key] = attr('content')
  }
  const title = metas['og:title'] || metas['twitter:title'] || /<title[^>]*>([^<]{1,1000})/i.exec(html)?.[1] || ''
  let image = metas['og:image'] || metas['twitter:image'] || ''
  try { image = image ? new URL(image.replace(/&amp;/g, '&'), base).href : '' } catch { image = '' }
  return {
    title: title.slice(0, 300),
    description: (metas['og:description'] || metas.description || '').slice(0, 600),
    image: image.startsWith('https://') && image.length < 2000 ? image : '',
  }
}

async function checkFrame(rawUrl) {
  let url = new URL(rawUrl)
  for (let hop = 0; hop < 6; hop++) {
    if (!/^https?:$/.test(url.protocol)) return { embeddable: false, reason: 'link' }
    await assertPublicHost(url.hostname)
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 8000)
    let r
    let html = ''
    try {
      r = await fetch(url, {
        redirect: 'manual', signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Upersite-CRM)', Accept: 'text/html,*/*', 'Accept-Language': 'it,en;q=0.7' },
      })
      if (r.ok && /html/i.test(r.headers.get('content-type') || '')) html = await readStart(r).catch(() => '')
    } finally {
      clearTimeout(t)
    }
    try { if (!html) await r.body?.cancel() } catch { /* corpo non letto */ }
    const next = r.headers.get('location')
    if (r.status >= 300 && r.status < 400 && next) { url = new URL(next, url); continue }
    if (r.status >= 400) return { embeddable: false, reason: 'error', status: r.status, finalUrl: url.href }
    return { embeddable: !blocksFraming(r.headers), reason: blocksFraming(r.headers) ? 'blocked' : '', finalUrl: url.href, ...pageInfo(html, url) }
  }
  return { embeddable: false, reason: 'redirects' }
}

export function createMapProxy({ rejectForeignRequest, cacheDir }) {
  // ---------- Pezzi di mappa ----------
  const tiles = new Map() // chiave -> { body, type, at }
  const inflight = new Map()
  let active = 0
  const queue = []
  const runLimited = fn => new Promise((resolve, reject) => {
    const start = () => {
      active++
      fn().then(resolve, reject).finally(() => { active--; queue.shift()?.() })
    }
    if (active < TILE_PARALLEL) start(); else queue.push(start)
  })

  async function getTile(z, x, y) {
    const key = `${z}/${x}/${y}`
    const hit = tiles.get(key)
    if (hit && Date.now() - hit.at < TILE_TTL_MS) {
      tiles.delete(key); tiles.set(key, hit) // più recente in fondo
      return hit
    }
    if (inflight.has(key)) return inflight.get(key)
    const p = runLimited(async () => {
      const r = await fetchWithTimeout(TILE_URL(z, x, y), { headers: { Accept: 'image/png' } }, 20000)
      if (!r.ok) throw Object.assign(new Error(`OpenStreetMap ha risposto ${r.status}`), { status: 424 })
      const tile = { body: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') || 'image/png', at: Date.now() }
      tiles.set(key, tile)
      while (tiles.size > TILE_CACHE_MAX) tiles.delete(tiles.keys().next().value)
      return tile
    }).finally(() => inflight.delete(key))
    inflight.set(key, p)
    return p
  }

  // ---------- Ricerca dei luoghi e degli indirizzi (Nominatim): al massimo una al secondo ----------
  let lastSearch = 0
  let searchChain = Promise.resolve()
  const searchCache = new Map()
  function nominatim(key, url) {
    if (searchCache.has(key)) return Promise.resolve(searchCache.get(key))
    const run = searchChain.then(async () => {
      const wait = lastSearch + 1100 - Date.now()
      if (wait > 0) await new Promise(r => setTimeout(r, wait))
      lastSearch = Date.now()
      const r = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 15000)
      if (!r.ok) {
        console.error(`[CRM] Mappa: Nominatim ha risposto ${r.status}`)
        throw Object.assign(new Error('Ricerca del luogo non riuscita: riprova tra poco.'), { status: 424 })
      }
      const json = await r.json()
      searchCache.set(key, json)
      if (searchCache.size > 500) searchCache.delete(searchCache.keys().next().value)
      return json
    })
    searchChain = run.catch(() => {})
    return run
  }
  // Con i confini del luogo (se è un comune, una città…), semplificati per restare leggeri
  const search = q => nominatim(`q:${q.toLowerCase()}`,
    `${NOMINATIM_URL}?format=jsonv2&limit=1&accept-language=it&polygon_geojson=1&polygon_threshold=0.0002&q=${encodeURIComponent(q)}`)
  const reverse = (lat, lng) => nominatim(`r:${lat.toFixed(5)},${lng.toFixed(5)}`,
    `${NOMINATIM_REVERSE_URL}?format=jsonv2&zoom=18&addressdetails=1&accept-language=it&lat=${lat}&lon=${lng}`)

  // ---------- Overpass: prova il server principale e poi quelli di riserva ----------
  async function overpass(query, slow = false) {
      const body = 'data=' + encodeURIComponent(query)
      for (const server of OVERPASS_SERVERS) {
        const host = new URL(server.url).host
        try {
          const r = await fetchWithTimeout(server.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
            body,
          }, slow ? server.timeout * 1.5 : server.timeout)
          const text = await r.text()
          let json = null
          try { json = JSON.parse(text) } catch { /* risposta non JSON: pagina di errore */ }
          // Overpass a volte risponde 200 con una pagina di errore o un "remark" di errore
          if (r.ok && json && Array.isArray(json.elements) && !/error/i.test(json.remark || '')) {
            return { elements: json.elements, server: host }
          }
          console.error(`[CRM] Mappa: ${host} ha risposto ${r.status}${json?.remark ? ` (${json.remark.slice(0, 120)})` : ''}`)
        } catch (e) {
          console.error(`[CRM] Mappa: ${host} non risponde (${e.name === 'AbortError' ? 'tempo scaduto' : e.message})`)
        }
      }
      throw Object.assign(new Error('I server di OpenStreetMap sono sovraccarichi in questo momento. Riprova tra qualche minuto, magari su un\'area più piccola.'), { status: 503 })
  }

  // ---------- Ricerca delle attività: una alla volta ----------
  let placesBusy = false
  async function places(where) {
    if (placesBusy) throw Object.assign(new Error('Sto già cercando le attività: aspetta che finisca.'), { status: 429 })
    placesBusy = true
    try {
      return await overpass(overpassQuery(where), Number.isInteger(where.area))
    } finally {
      placesBusy = false
    }
  }

  const frameCache = new Map()

  // ---------- Confini dei comuni: uno alla volta, poi su disco ----------
  const comuniMem = new Map()
  const comuniInflight = new Map()
  let comuniChain = Promise.resolve()
  const cacheFile = key => (cacheDir ? path.join(cacheDir, `comuni-${key}.json`) : null)

  function readCell(key) {
    const mem = comuniMem.get(key)
    if (mem && Date.now() - mem.at < COMUNI_TTL_MS) return mem
    const file = cacheFile(key)
    if (!file) return null
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf-8'))
      if (Date.now() - data.at < COMUNI_TTL_MS && Array.isArray(data.comuni)) { rememberCell(key, data); return data }
    } catch { /* non c'è ancora */ }
    return null
  }
  function rememberCell(key, data) {
    comuniMem.set(key, data)
    while (comuniMem.size > COMUNI_MEM_MAX) comuniMem.delete(comuniMem.keys().next().value)
  }

  function comuniCell(key) {
    const hit = readCell(key)
    if (hit) return Promise.resolve(hit)
    if (comuniInflight.has(key)) return comuniInflight.get(key)
    const [i, j] = key.split('_').map(Number)
    const s = i * COMUNI_CELL
    const w = j * COMUNI_CELL
    const run = comuniChain.then(async () => {
      const again = readCell(key)
      if (again) return again
      // admin_level 8 = comune in Italia (e il livello equivalente in quasi tutto il mondo)
      const q = `[out:json][timeout:90];relation["boundary"="administrative"]["admin_level"="8"](${s},${w},${s + COMUNI_CELL},${w + COMUNI_CELL});out geom;`
      const { elements } = await overpass(q, true)
      const data = { at: Date.now(), comuni: elements.filter(el => el.type === 'relation').map(comuneFromRelation).filter(Boolean) }
      rememberCell(key, data)
      const file = cacheFile(key)
      // Un quadrato vuoto (mare, o un server che ha risposto male) non si salva su disco: si riprova la prossima volta
      if (file && data.comuni.length) {
        try {
          fs.mkdirSync(cacheDir, { recursive: true })
          fs.writeFileSync(file, JSON.stringify(data))
        } catch (e) { console.error('[CRM] Mappa: confini non salvati su disco:', e.message) }
      }
      return data
    }).finally(() => comuniInflight.delete(key))
    comuniChain = run.catch(() => {})
    comuniInflight.set(key, run)
    return run
  }

  const fail = (res, e) => {
    if (!e.status) console.error('[CRM] Mappa:', e.name === 'AbortError' ? 'tempo scaduto' : e.message)
    const status = e.name === 'AbortError' ? 424 : (e.status || 424)
    const message = e.name === 'AbortError' ? 'OpenStreetMap non ha risposto in tempo: riprova.' : (e.status ? e.message : 'OpenStreetMap non raggiungibile da Umbrel.')
    if (!res.headersSent) sendJson(res, status, { error: message })
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost')
    const route = url.pathname.slice('/api/map/'.length)

    const tile = route.match(/^tile\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})\.png$/)
    if (tile && req.method === 'GET') {
      const [z, x, y] = tile.slice(1).map(Number)
      const n = 2 ** z
      if (z > 19 || x >= n || y >= n) { sendJson(res, 404, { error: 'Pezzo di mappa inesistente' }); return }
      try {
        const t = await getTile(z, x, y)
        res.statusCode = 200
        res.setHeader('Content-Type', t.type)
        res.setHeader('Cache-Control', 'private, max-age=604800')
        res.end(t.body)
      } catch (e) { fail(res, e) }
      return
    }

    if (route === 'search' && req.method === 'GET') {
      const q = (url.searchParams.get('q') || '').trim()
      if (!q || q.length > 200) { sendJson(res, 400, { error: 'Scrivi un luogo da cercare' }); return }
      try { sendJson(res, 200, await search(q)) } catch (e) { fail(res, e) }
      return
    }

    if (route === 'reverse' && req.method === 'GET') {
      const lat = Number(url.searchParams.get('lat'))
      const lng = Number(url.searchParams.get('lng'))
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        sendJson(res, 400, { error: 'Posizione non valida' }); return
      }
      try {
        const json = await reverse(lat, lng)
        const a = json?.address || {}
        const street = [a.road || a.pedestrian || a.square, a.house_number].filter(Boolean).join(' ')
        const city = a.city || a.town || a.village || a.hamlet || a.municipality || ''
        sendJson(res, 200, { address: [street, city].filter(Boolean).join(', ') })
      } catch (e) { fail(res, e) }
      return
    }

    if (route === 'frame-check' && req.method === 'GET') {
      const target = url.searchParams.get('url') || ''
      if (!/^https?:\/\//i.test(target) || target.length > 2000) { sendJson(res, 400, { error: 'Indirizzo non valido' }); return }
      const hit = frameCache.get(target)
      if (hit && Date.now() - hit.at < 3600 * 1000) { sendJson(res, 200, hit.data); return }
      try {
        const data = await checkFrame(target)
        frameCache.set(target, { at: Date.now(), data })
        if (frameCache.size > 500) frameCache.delete(frameCache.keys().next().value)
        sendJson(res, 200, data)
      } catch (e) {
        // Sito che non risponde o indirizzo non pubblico: si offre solo di aprirlo fuori
        sendJson(res, 200, { embeddable: false, reason: e.message === 'indirizzo locale' ? 'local' : 'unreachable' })
      }
      return
    }

    if (route === 'bounds' && req.method === 'GET') {
      const cell = url.searchParams.get('cell') || ''
      const m = cell.match(/^(-?\d{1,3})_(-?\d{1,4})$/)
      if (!m || Math.abs(+m[1] * COMUNI_CELL) > 90 || Math.abs(+m[2] * COMUNI_CELL) > 180) { sendJson(res, 400, { error: 'Zona non valida' }); return }
      try {
        const data = await comuniCell(`${+m[1]}_${+m[2]}`)
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'private, max-age=86400')
        res.end(JSON.stringify({ comuni: data.comuni }))
      } catch (e) { fail(res, e) }
      return
    }

    if (route === 'places' && req.method === 'POST') {
      if (rejectForeignRequest(req, res)) return
      try {
        const body = await readJsonBody(req)
        if (body.area !== undefined) {
          const area = Number(body.area)
          if (!Number.isInteger(area) || area <= 0 || area >= 600000000) { sendJson(res, 400, { error: 'Comune non valido' }); return }
          sendJson(res, 200, await places({ area }))
          return
        }
        const b = Object.fromEntries(['south', 'west', 'north', 'east'].map(k => [k, Number(body[k])]))
        const valid = Object.values(b).every(Number.isFinite) && b.south < b.north && b.west < b.east
          && b.south >= -90 && b.north <= 90 && b.west >= -180 && b.east <= 180
        if (!valid) { sendJson(res, 400, { error: 'Zona non valida' }); return }
        if (b.north - b.south > MAX_BBOX_DEG || b.east - b.west > MAX_BBOX_DEG) {
          sendJson(res, 400, { error: 'Zona troppo grande: avvicinati di più.' }); return
        }
        sendJson(res, 200, await places(b))
      } catch (e) { fail(res, e) }
      return
    }

    sendJson(res, 404, { error: 'Non trovato' })
  }

  return { handle }
}
