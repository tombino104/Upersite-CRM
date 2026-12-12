// Upersite CRM — Mappa delle attività della zona (settings.map)
// Ogni attività ha uno stato: chi ha già un sito, chi no, quelle fatte da me e quelle ancora da guardare.
// La mappa è divisa in zone di circa 1 km e nei comuni: zone e comuni si conquistano revisionando tutte le loro attività
// (e almeno una a mano: cercare da solo non basta).
// Punti ed esperienza si calcolano dalle attività, quindi non vanno salvati a parte.

export const PLACE_STATUSES = [
  { id: 'todo', label: 'Non revisionato', short: 'Da vedere', color: '#E3A93C' },
  { id: 'none', label: 'Senza sito', short: 'Senza sito', color: '#2F6FA8' },
  { id: 'has', label: "Ce l'hanno già", short: 'Hanno il sito', color: '#C24E36' },
  { id: 'mine', label: 'Fatto da me', short: 'Fatti da me', color: '#1F8A5B' },
];

export const STATUS_BY_ID = Object.fromEntries(PLACE_STATUSES.map(s => [s.id, s]));
export const statusOf = p => (STATUS_BY_ID[p?.status] ? p.status : 'todo');
export const isReviewed = p => statusOf(p) !== 'todo';
// Revisionata a mano: lo stato l'ha scelto l'utente (quelle importate con il sito non danno punti)
export const isReviewedByMe = p => isReviewed(p) && !!p.reviewedAt;

// Zone: celle di circa 1 km × 1 km alle nostre latitudini
const ZONE_LAT = 0.009;
const ZONE_LNG = 0.0125;

export function zoneKey(lat, lng) {
  return `${Math.floor(lat / ZONE_LAT)}:${Math.floor(lng / ZONE_LNG)}`;
}

export function zoneBounds(key) {
  const [a, b] = key.split(':').map(Number);
  return [[a * ZONE_LAT, b * ZONE_LNG], [(a + 1) * ZONE_LAT, (b + 1) * ZONE_LNG]];
}

export function computeZones(places = []) {
  const zones = new Map();
  for (const p of places) {
    const key = zoneKey(p.lat, p.lng);
    if (!zones.has(key)) zones.set(key, { key, total: 0, reviewed: 0, byMe: 0, mine: 0 });
    const z = zones.get(key);
    z.total += 1;
    if (isReviewed(p)) z.reviewed += 1;
    if (isReviewedByMe(p)) z.byMe += 1;
    if (statusOf(p) === 'mine') z.mine += 1;
  }
  for (const z of zones.values()) z.conquered = isConquered(z);
  return zones;
}

// Conquistata: nessuna attività ancora da vedere e almeno una revisionata a mano
// (una zona dove la ricerca ha trovato solo attività con il sito non si conquista da sola)
export const isConquered = a => a.total > 0 && a.reviewed === a.total && a.byMe > 0;

// Comuni: le attività sanno in che comune sono (comuneId); i nomi stanno in settings.map.comuni
export function computeComuni(places = [], meta = {}) {
  const comuni = new Map();
  for (const p of places) {
    if (!p.comuneId) continue;
    const id = String(p.comuneId);
    if (!comuni.has(id)) comuni.set(id, { id, name: meta[id]?.name || 'Comune', total: 0, reviewed: 0, byMe: 0, mine: 0 });
    const c = comuni.get(id);
    c.total += 1;
    if (isReviewed(p)) c.reviewed += 1;
    if (isReviewedByMe(p)) c.byMe += 1;
    if (statusOf(p) === 'mine') c.mine += 1;
  }
  for (const c of comuni.values()) {
    c.conquered = isConquered(c);
    c.searchedAt = meta[c.id]?.searchedAt || '';
  }
  return comuni;
}

// Esperienza: 10 punti per attività revisionata a mano, 50 per ogni sito fatto da me,
// 30 per zona conquistata, 100 per comune conquistato
export const XP = { reviewed: 10, mine: 50, zone: 30, comune: 100 };

const LEVEL_TITLES = [
  'Esploratore',
  'Esploratore di quartiere',
  'Cartografo',
  'Cacciatore di clienti',
  'Conquistatore di zone',
  'Signore della città',
  'Leggenda locale',
];

export function computeProgress(places = [], comuniMeta = {}) {
  const zones = computeZones(places);
  const comuni = computeComuni(places, comuniMeta);
  const reviewed = places.filter(isReviewedByMe).length;
  const mine = places.filter(p => statusOf(p) === 'mine').length;
  const conquered = [...zones.values()].filter(z => z.conquered).length;
  const comuniConquered = [...comuni.values()].filter(c => c.conquered).length;
  const xp = reviewed * XP.reviewed + mine * XP.mine + conquered * XP.zone + comuniConquered * XP.comune;
  // Livello n a partire da 50·(n-1)² punti: 0, 50, 200, 450, 800…
  const level = Math.floor(Math.sqrt(xp / 50)) + 1;
  const from = 50 * (level - 1) ** 2;
  const to = 50 * level ** 2;
  return {
    xp, level, from, to,
    pct: Math.round(((xp - from) / (to - from)) * 100),
    title: LEVEL_TITLES[Math.min(level - 1, LEVEL_TITLES.length - 1)],
    reviewed, mine, total: places.length,
    zonesTotal: zones.size, conquered, zones,
    comuniTotal: comuni.size, comuniConquered, comuni,
  };
}

// La zona da finire per prima: quella a cui mancano meno attività (a parità, la più grande)
export function nextMission(places = []) {
  const zones = [...computeZones(places).values()].filter(z => !z.conquered);
  if (!zones.length) return null;
  const missing = z => z.total - z.reviewed || 1; // tutte revisionate ma nessuna da te: ne basta una
  zones.sort((a, b) => missing(a) - missing(b) || b.total - a.total);
  const z = zones[0];
  return { ...z, missing: missing(z), needsMe: z.reviewed === z.total, bounds: zoneBounds(z.key) };
}

// ---------- Ricerca attività su OpenStreetMap (Overpass) ----------

// Massimo di attività per ricerca: oltre, conviene avvicinarsi e cercare un pezzo alla volta
export const OSM_LIMIT = 500;
// Ricerca in tutto un comune: il limite è più alto perché l'area è precisa
export const OSM_AREA_LIMIT = 2500;

// Pezzi di mappa: li scarica il server del CRM da OpenStreetMap (e li tiene da parte qualche giorno)
export const TILE_URL = '/api/map/tile/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

// Solo attività con un nome: negozi, locali, artigiani, uffici, alberghi, palestre, studi medici…
// Si cerca in un rettangolo ({ south, west, north, east }) o dentro i confini di un comune ({ area: id della relazione OSM })
export function overpassQuery(where) {
  const byArea = Number.isInteger(where.area);
  const bb = byArea ? 'area.a' : `${where.south},${where.west},${where.north},${where.east}`;
  const amenity = 'restaurant|cafe|bar|pub|fast_food|ice_cream|biergarten|pharmacy|dentist|doctors|clinic|veterinary|car_rental|car_wash|driving_school|kindergarten|language_school|music_school|dancing_school|nightclub|theatre|cinema|bicycle_rental|marketplace|childcare|events_venue|studio';
  const tourism = 'hotel|guest_house|hostel|motel|apartment|chalet|camp_site|museum|gallery';
  const leisure = 'fitness_centre|sports_centre|dance|spa|swimming_pool|horse_riding|escape_game|bowling_alley';
  return `[out:json][timeout:${byArea ? 80 : 25}];
${byArea ? `area(id:${3600000000 + where.area})->.a;\n` : ''}(
  nwr["name"]["shop"](${bb});
  nwr["name"]["craft"](${bb});
  nwr["name"]["office"~"^(company|estate_agent|lawyer|accountant|architect|insurance|travel_agent|financial|consulting|it|tax_advisor|notary|engineer|advertising_agency|coworking)$"](${bb});
  nwr["name"]["amenity"~"^(${amenity})$"](${bb});
  nwr["name"]["tourism"~"^(${tourism})$"](${bb});
  nwr["name"]["leisure"~"^(${leisure})$"](${bb});
  nwr["name"]["healthcare"](${bb});
  nwr["name"]["beauty"](${bb});
);
out center tags ${byArea ? OSM_AREA_LIMIT : OSM_LIMIT};`;
}

const CATEGORY_LABELS = {
  restaurant: 'Ristorante', cafe: 'Bar / Caffè', bar: 'Bar', pub: 'Pub', fast_food: 'Fast food', ice_cream: 'Gelateria',
  biergarten: 'Birreria', pharmacy: 'Farmacia', dentist: 'Dentista', doctors: 'Studio medico', clinic: 'Clinica',
  veterinary: 'Veterinario', car_rental: 'Noleggio auto', car_wash: 'Autolavaggio', driving_school: 'Autoscuola',
  kindergarten: 'Scuola materna', language_school: 'Scuola di lingue', music_school: 'Scuola di musica',
  dancing_school: 'Scuola di danza', nightclub: 'Discoteca', theatre: 'Teatro', cinema: 'Cinema',
  bicycle_rental: 'Noleggio bici', marketplace: 'Mercato', childcare: 'Asilo', events_venue: 'Location eventi', studio: 'Studio',
  hotel: 'Hotel', guest_house: 'B&B', hostel: 'Ostello', motel: 'Motel', apartment: 'Appartamenti', chalet: 'Chalet',
  camp_site: 'Campeggio', museum: 'Museo', gallery: 'Galleria',
  fitness_centre: 'Palestra', sports_centre: 'Centro sportivo', dance: 'Danza', spa: 'Spa', swimming_pool: 'Piscina',
  horse_riding: 'Maneggio', escape_game: 'Escape room', bowling_alley: 'Bowling',
  bakery: 'Panificio', butcher: 'Macelleria', hairdresser: 'Parrucchiere', beauty: 'Estetista', clothes: 'Abbigliamento',
  shoes: 'Scarpe', florist: 'Fiorista', optician: 'Ottico', jewelry: 'Gioielleria', supermarket: 'Supermercato',
  convenience: 'Alimentari', greengrocer: 'Frutta e verdura', car: 'Concessionaria', car_repair: 'Autofficina',
  bicycle: 'Bici', hardware: 'Ferramenta', furniture: 'Arredamento', electronics: 'Elettronica', mobile_phone: 'Telefonia',
  books: 'Libreria', gift: 'Regali', pet: 'Animali', tobacco: 'Tabaccheria', wine: 'Enoteca', alcohol: 'Alcolici',
  pastry: 'Pasticceria', confectionery: 'Dolciumi', deli: 'Gastronomia', cosmetics: 'Cosmetici', tattoo: 'Tatuaggi',
  travel_agency: 'Agenzia viaggi', laundry: 'Lavanderia', dry_cleaning: 'Lavasecco', photo: 'Fotografo', toys: 'Giocattoli',
  sports: 'Articoli sportivi', garden_centre: 'Vivaio', kitchen: 'Cucine', interior_decoration: 'Arredo interni',
  copyshop: 'Copisteria', stationery: 'Cartoleria', massage: 'Massaggi', nails: 'Unghie',
  company: 'Azienda', estate_agent: 'Agenzia immobiliare', lawyer: 'Avvocato', accountant: 'Commercialista',
  architect: 'Architetto', insurance: 'Assicurazioni', travel_agent: 'Agenzia viaggi', financial: 'Finanza',
  consulting: 'Consulenza', it: 'Informatica', tax_advisor: 'Consulente fiscale', notary: 'Notaio', engineer: 'Ingegnere',
  advertising_agency: 'Agenzia pubblicitaria', coworking: 'Coworking',
  carpenter: 'Falegname', electrician: 'Elettricista', plumber: 'Idraulico', painter: 'Imbianchino', builder: 'Edile',
  shoemaker: 'Calzolaio', tailor: 'Sarto', winery: 'Cantina', brewery: 'Birrificio', gardener: 'Giardiniere',
  physiotherapist: 'Fisioterapista', psychotherapist: 'Psicoterapeuta', optometrist: 'Optometrista',
};

const pretty = v => (CATEGORY_LABELS[v] || String(v).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()));

export function categoryOf(tags = {}) {
  for (const k of ['amenity', 'shop', 'craft', 'office', 'tourism', 'leisure', 'healthcare', 'beauty']) {
    if (tags[k] && tags[k] !== 'yes') return pretty(tags[k]);
  }
  return 'Attività';
}

function addressOf(t) {
  const street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
  return [street, t['addr:city']].filter(Boolean).join(', ');
}

const cleanUrl = u => {
  const s = String(u || '').trim().split(';')[0].trim();
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
};

export function placeFromOsm(el, generateId) {
  const t = el.tags || {};
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (!t.name || typeof lat !== 'number' || typeof lng !== 'number') return null;
  const website = cleanUrl(t.website || t['contact:website'] || t.url);
  const social = cleanUrl(t['contact:facebook'] || t.facebook || t['contact:instagram'] || t.instagram);
  return {
    id: generateId(),
    osmId: `${el.type}/${el.id}`,
    source: 'osm',
    name: t.name,
    category: categoryOf(t),
    lat, lng,
    address: addressOf(t),
    phone: t.phone || t['contact:phone'] || t['contact:mobile'] || '',
    email: t.email || t['contact:email'] || '',
    openingHours: t.opening_hours || '',
    website,
    social,
    // OpenStreetMap dice già se hanno un sito; quelle senza vanno comunque controllate a mano
    status: website ? 'has' : 'todo',
    customerId: '',
    note: '',
    createdAt: new Date().toISOString(),
  };
}

// La ricerca passa dal server del CRM (server/mapProxy.js), che la inoltra a OpenStreetMap
const CRM_HEADERS = { 'Content-Type': 'application/json', 'X-Upersite-CRM': '1' };

async function errorText(res, fallback) {
  try { return (await res.json()).error || fallback; } catch { return fallback; }
}

export async function fetchOsmPlaces(bounds, generateId, signal) {
  const res = await fetch('/api/map/places', {
    method: 'POST', headers: CRM_HEADERS, body: JSON.stringify(bounds), signal,
  });
  if (res.status === 401) throw new Error('Sessione scaduta: accedi di nuovo.');
  if (!res.ok) throw new Error(await errorText(res, `Ricerca non riuscita (${res.status}).`));
  const json = await res.json();
  const seen = new Set();
  const elements = json.elements || [];
  const places = elements
    .map(el => placeFromOsm(el, generateId))
    .filter(p => p && !seen.has(p.osmId) && seen.add(p.osmId));
  return { places, capped: elements.length >= (Number.isInteger(bounds.area) ? OSM_AREA_LIMIT : OSM_LIMIT) };
}

// Unisce le attività trovate a quelle già salvate: quelle già presenti (stesso elemento OSM) restano come sono
export function mergeOsmPlaces(existing = [], found = []) {
  const known = new Set(existing.map(p => p.osmId).filter(Boolean));
  const added = found.filter(p => !known.has(p.osmId));
  return { places: [...existing, ...added], added };
}

// Indirizzo più vicino a un punto, per le attività che su OpenStreetMap non ce l'hanno
export async function reverseGeocode(lat, lng, signal) {
  const res = await fetch(`/api/map/reverse?lat=${lat}&lng=${lng}`, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) return '';
  return (await res.json()).address || '';
}

// Etichette rapide per le attività: dicono che tipo di occasione è
export const PLACE_TAGS = [
  { id: 'old-site', label: 'Sito migliorabile', color: '#C77D1A', hint: 'Brutto, datato o fatto male' },
  { id: 'no-mobile', label: 'Non va da telefono', color: '#B4532A', hint: 'Si legge male o si rompe sullo smartphone' },
  { id: 'broken-site', label: 'Sito non funziona', color: '#B42318', hint: 'Non si apre, errori, dominio scaduto' },
  { id: 'social-only', label: 'Solo social', color: '#7A4FB5', hint: 'Ha solo Facebook o Instagram' },
  { id: 'no-booking', label: 'Senza prenotazioni online', color: '#2F6FA8', hint: 'Potrebbe servirgli prenotare o vendere dal sito' },
  { id: 'agency', label: 'Ha già un\'agenzia', color: '#5F6B66', hint: 'Seguito da qualcun altro' },
  { id: 'call-back', label: 'Da richiamare', color: '#1F8A5B', hint: 'Ricontattare più avanti' },
  { id: 'interested', label: 'Interessato', color: '#2FAE76', hint: 'Ha mostrato interesse' },
  { id: 'not-interested', label: 'Non interessato', color: '#8A8F8C', hint: 'Ha detto di no' },
];
export const TAG_BY_ID = Object.fromEntries(PLACE_TAGS.map(t => [t.id, t]));

// Etichette messe a mano più quella automatica "Senza https" (sito che si apre con http://)
export function tagsOf(p) {
  const tags = (p.tags || []).filter(id => TAG_BY_ID[id]).map(id => TAG_BY_ID[id]);
  if (/^http:\/\//i.test(p.website || '')) tags.push({ id: 'no-https', label: 'Senza https', color: '#B42318', auto: true });
  return tags;
}

// Dati condivisi con la scheda cliente: se l'attività è collegata a un cliente, valgono quelli del cliente
// (così modificandoli da una parte si vedono uguali anche dall'altra)
export const SHARED_FIELDS = ['phone', 'email', 'website', 'address'];

export function placeView(p, customer) {
  if (!customer) return p;
  const out = { ...p };
  for (const k of SHARED_FIELDS) if (customer[k]) out[k] = customer[k];
  return out;
}

// Ricerca di un luogo (città, via) per spostare la mappa: passa anche questa dal server
export async function geocode(query, signal) {
  const res = await fetch('/api/map/search?q=' + encodeURIComponent(query), { signal, headers: { Accept: 'application/json' } });
  if (res.status === 401) throw new Error('Sessione scaduta: accedi di nuovo.');
  if (!res.ok) throw new Error(await errorText(res, 'Ricerca del luogo non riuscita.'));
  const [hit] = await res.json();
  if (!hit) return null;
  const bb = (hit.boundingbox || []).map(Number);
  const rings = geojsonRings(hit.geojson);
  return {
    lat: Number(hit.lat), lng: Number(hit.lon),
    bounds: bb.length === 4 ? [[bb[0], bb[2]], [bb[1], bb[3]]] : null,
    name: hit.name || '',
    // Un'area con i suoi confini (comune, città…): si disegna il contorno e si può cercare dentro
    area: hit.osm_type === 'relation' && rings.length
      ? { id: Number(hit.osm_id), name: hit.name || '', rings, bbox: bb.length === 4 ? [bb[0], bb[2], bb[1], bb[3]] : ringsBbox(rings) }
      : null,
  };
}

// ---------- Confini dei comuni ----------

// I confini arrivano a quadrati di 0,25° (circa 25 km): il server li tiene da parte, così la seconda volta sono immediati
export const COMUNI_CELL = 0.25;
export const COMUNI_MIN_ZOOM = 11;

export function comuniCells(b) {
  const keys = [];
  const c = b.getCenter();
  for (let i = Math.floor(b.getSouth() / COMUNI_CELL); i <= Math.floor(b.getNorth() / COMUNI_CELL); i++) {
    for (let j = Math.floor(b.getWest() / COMUNI_CELL); j <= Math.floor(b.getEast() / COMUNI_CELL); j++) {
      const d = ((i + 0.5) * COMUNI_CELL - c.lat) ** 2 + ((j + 0.5) * COMUNI_CELL - c.lng) ** 2;
      keys.push({ key: `${i}_${j}`, d });
    }
  }
  return keys.sort((a, b) => a.d - b.d).map(k => k.key);
}

export async function fetchComuniCell(key, signal) {
  const res = await fetch(`/api/map/bounds?cell=${encodeURIComponent(key)}`, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(await errorText(res, 'Confini dei comuni non disponibili.'));
  return (await res.json()).comuni || [];
}

function geojsonRings(g) {
  if (!g) return [];
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return polys.flatMap(poly => poly.slice(0, 1)).map(ring => ring.map(([lng, lat]) => [lat, lng]));
}

export function ringsBbox(rings) {
  let s = 90, w = 180, n = -90, e = -180;
  for (const ring of rings) for (const [lat, lng] of ring) {
    if (lat < s) s = lat; if (lat > n) n = lat; if (lng < w) w = lng; if (lng > e) e = lng;
  }
  return [s, w, n, e];
}

// Il punto è dentro il comune? (bordo esterno dei suoi pezzi)
export function inComune(lat, lng, c) {
  const [s, w, n, e] = c.bbox;
  if (lat < s || lat > n || lng < w || lng > e) return false;
  let inside = false;
  for (const ring of c.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [yi, xi] = ring[i];
      const [yj, xj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}
