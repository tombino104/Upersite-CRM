// Mappa attività: il server del CRM fa da tramite verso OpenStreetMap.
// - I pezzi di mappa, la ricerca dei luoghi e la ricerca delle attività partono dal server,
//   con un nome che identifica l'app come chiedono le regole di OpenStreetMap
//   (il browser non manda il "Referer" perché il CRM lo nasconde, e OpenStreetMap blocca le richieste anonime).
// - OpenStreetMap vede solo il server, non il dispositivo di chi usa il CRM.
// - I pezzi di mappa restano in memoria qualche giorno: meno richieste ai server dei volontari.

import { Buffer } from 'buffer'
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
// Il server principale è spesso sovraccarico: se non risponde si provano quelli di riserva
const OVERPASS_SERVERS = [
  { url: 'https://overpass-api.de/api/interpreter', timeout: 90000 },
  { url: 'https://overpass.private.coffee/api/interpreter', timeout: 45000 },
  { url: 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', timeout: 45000 },
]

const TILE_CACHE_MAX = 1500 // circa 20-30 MB
const TILE_TTL_MS = 7 * 24 * 3600 * 1000
const TILE_PARALLEL = 6
const MAX_BBOX_DEG = 0.15 // circa 15 km: la mappa chiede le attività solo da vicino
const MAX_BODY_BYTES = 4096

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

export function createMapProxy({ rejectForeignRequest }) {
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
      if (!r.ok) throw Object.assign(new Error(`OpenStreetMap ha risposto ${r.status}`), { status: 502 })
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
        throw Object.assign(new Error('Ricerca del luogo non riuscita: riprova tra poco.'), { status: 502 })
      }
      const json = await r.json()
      searchCache.set(key, json)
      if (searchCache.size > 500) searchCache.delete(searchCache.keys().next().value)
      return json
    })
    searchChain = run.catch(() => {})
    return run
  }
  const search = q => nominatim(`q:${q.toLowerCase()}`,
    `${NOMINATIM_URL}?format=jsonv2&limit=1&accept-language=it&q=${encodeURIComponent(q)}`)
  const reverse = (lat, lng) => nominatim(`r:${lat.toFixed(5)},${lng.toFixed(5)}`,
    `${NOMINATIM_REVERSE_URL}?format=jsonv2&zoom=18&addressdetails=1&accept-language=it&lat=${lat}&lon=${lng}`)

  // ---------- Ricerca delle attività: una alla volta ----------
  let placesBusy = false
  async function places(b) {
    if (placesBusy) throw Object.assign(new Error('Sto già cercando le attività: aspetta che finisca.'), { status: 429 })
    placesBusy = true
    try {
      const body = 'data=' + encodeURIComponent(overpassQuery(b))
      for (const server of OVERPASS_SERVERS) {
        const host = new URL(server.url).host
        try {
          const r = await fetchWithTimeout(server.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
            body,
          }, server.timeout)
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
    } finally {
      placesBusy = false
    }
  }

  const fail = (res, e) => {
    if (!e.status) console.error('[CRM] Mappa:', e.name === 'AbortError' ? 'tempo scaduto' : e.message)
    const status = e.name === 'AbortError' ? 504 : (e.status || 502)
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

    if (route === 'places' && req.method === 'POST') {
      if (rejectForeignRequest(req, res)) return
      try {
        const body = await readJsonBody(req)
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
