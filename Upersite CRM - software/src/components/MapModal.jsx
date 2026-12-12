import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  X, Search, Plus, ChevronLeft, ExternalLink, Phone, Trash2, Trophy, Target, LoaderCircle, UserPlus, LocateFixed, ScanSearch,
  SquareDashed, Map as MapIcon, Table2, Download, Mail, Clock, Layers, Landmark,
} from 'lucide-react';
import { generateId } from '../utils/storage';
import { newProspect } from '../utils/leads';
import {
  PLACE_STATUSES, STATUS_BY_ID, statusOf, computeProgress, nextMission, zoneBounds, zoneKey,
  fetchOsmPlaces, mergeOsmPlaces, geocode, reverseGeocode, placeView, SHARED_FIELDS, TILE_URL, OSM_ATTRIBUTION,
  PLACE_TAGS, tagsOf, inComune, comuniCells, fetchComuniCell, COMUNI_MIN_ZOOM,
} from '../utils/mapPlaces';
import MAP_CSS from './mapModalCss';
import LinkFrame from './LinkFrame';

// Mappa delle attività della zona (issue #9): chi ha già un sito, chi no, i siti fatti da me,
// con le zone da conquistare revisionando tutte le attività che contengono.
// Dati in settings.map = { places: [...], view: { center, zoom }, layers: { zones, comuni, searched },
//   comuni: { [id]: { name, searchedAt } }, searched: [{ s, w, n, e, at }] }

const DEFAULT_VIEW = { center: [42.5, 12.5], zoom: 6 };
const MAX_AREA_DEG = 0.15; // lato massimo dell'area di ricerca (circa 15 km), lo stesso limite del server
const LIST_LIMIT = 150;
const SEARCHED_MAX = 300; // aree cercate che restano disegnate (le più vecchie si tolgono)
const LAYER_LABELS = { comuni: 'Confini dei comuni', zones: 'Zone di gioco (1 km)', searched: 'Aree già cercate' };
const TABLE_LIMIT = 400;

const customerLabel = c => c.company && c.name && c.company !== c.name ? `${c.name} · ${c.company}` : (c.name || c.company || 'Senza nome');
const CUSTOMER_STATUS = { prospect: 'Prospect', working: 'In lavorazione', paused: 'Sospeso', completed: 'Completato' };

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const siteHost = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
const safeUrl = url => (/^https?:\/\//i.test(url || '') ? url : '');
const canHover = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover)').matches;

const googleMapsUrl = p => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.address ? `${p.name} ${p.address}` : `${p.lat},${p.lng}`)}`;
const streetViewUrl = p => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat},${p.lng}`;
// Versioni fatte apposta per stare dentro altre pagine (nessuna chiave o account necessari)
const mapsQuery = p => (p.address ? `${p.name} ${p.address}` : `${p.lat},${p.lng}`);
const googleMapsEmbed = p => `https://maps.google.com/maps?q=${encodeURIComponent(mapsQuery(p))}&z=17&output=embed`;
const streetViewEmbed = p => `https://www.google.com/maps?layer=c&cbll=${p.lat},${p.lng}&cbp=11,0,0,0,0&output=svembed`;

// Collegamento da aprire nella finestra interna del CRM
function frameLink(kind, p) {
  if (kind === 'maps') return { url: googleMapsUrl(p), embedUrl: googleMapsEmbed(p), title: `${p.name || 'Attività'} · Google Maps` };
  if (kind === 'street') {
    return {
      url: streetViewUrl(p), embedUrl: streetViewEmbed(p), title: `${p.name || 'Attività'} · Street View`,
      hint: 'Se dice «non disponibile», qui non ci sono foto: «Apri fuori» cerca il punto più vicino.',
    };
  }
  if (kind === 'social') return { url: p.social, title: `${p.name || 'Attività'} · Social` };
  return { url: p.website, title: p.name || 'Sito' };
}
// Con Cmd/Ctrl o il tasto centrale si apre comunque in una scheda nuova del browser
const wantsNewTab = e => e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1;

// Icone (stesse forme di lucide) per la scheda sulla mappa, che è HTML semplice
const ICON = {
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
};
const svg = name => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;

// Scheda dell'attività sulla mappa, in stile Mappe: nome, stato, pulsanti rapidi e dati
function buildCard(v, customer, onDetails, onLink) {
  const st = STATUS_BY_ID[statusOf(v)];
  const site = safeUrl(v.website);
  const actions = [
    site ? `<a class="mp-act" data-frame="site" href="${esc(site)}" target="_blank" rel="noopener noreferrer">${svg('globe')}<span>Sito</span></a>` : '',
    v.phone ? `<a class="mp-act" href="tel:${esc(v.phone.replace(/\s/g, ''))}">${svg('phone')}<span>Chiama</span></a>` : '',
    `<a class="mp-act" data-frame="maps" href="${esc(googleMapsUrl(v))}" target="_blank" rel="noopener noreferrer">${svg('pin')}<span>Google Maps</span></a>`,
    `<a class="mp-act" data-frame="street" href="${esc(streetViewUrl(v))}" target="_blank" rel="noopener noreferrer">${svg('camera')}<span>Street View</span></a>`,
  ].join('');
  const rows = [];
  if (v.address) rows.push(`<div class="mp-row"><b>Indirizzo</b><span>${esc(v.address)}${v.addressApprox ? ' <em>(approssimativo)</em>' : ''}</span></div>`);
  if (v.phone) rows.push(`<div class="mp-row"><b>Telefono</b><span>${esc(v.phone)}</span></div>`);
  if (v.email) rows.push(`<div class="mp-row"><b>Email</b><span>${esc(v.email)}</span></div>`);
  rows.push(`<div class="mp-row"><b>Sito</b><span>${site ? `<a data-frame="site" href="${esc(site)}" target="_blank" rel="noopener noreferrer">${esc(siteHost(site))} ↗</a>` : '<i class="mp-nosite">Nessun sito registrato</i>'}</span></div>`);
  if (v.openingHours) rows.push(`<div class="mp-row"><b>Orari</b><span>${esc(v.openingHours)}</span></div>`);
  if (customer) {
    const cs = CUSTOMER_STATUS[customer.status];
    rows.push(`<div class="mp-row"><b>Cliente</b><span class="mp-client">${esc(customerLabel(customer))}${cs ? ` · ${esc(cs)}` : ''}${customer.archivedAt ? ' · archiviato' : ''}</span></div>`);
  }
  if (v.note) rows.push(`<div class="mp-note">${esc(v.note.length > 160 ? `${v.note.slice(0, 160)}…` : v.note)}</div>`);

  const node = document.createElement('div');
  node.className = 'mp';
  node.innerHTML = `
    <div class="mp-name">${esc(v.name || 'Senza nome')}</div>
    <div class="mp-cat">${esc(v.category || 'Attività')}</div>
    <div class="mp-tags"><span class="mp-st" style="--chip:${st.color}"><i></i>${esc(st.label)}</span>${tagsOf(v).map(t => `<span class="mp-tag" style="--chip:${t.color}">${esc(t.label)}</span>`).join('')}</div>
    <div class="mp-actions">${actions}</div>
    <div class="mp-rows">${rows.join('')}</div>
    <button type="button" class="mp-more">Apri la scheda completa ›</button>`;
  node.querySelector('.mp-more').addEventListener('click', onDetails);
  node.addEventListener('click', e => {
    const a = e.target.closest('a[data-frame]');
    if (!a || wantsNewTab(e)) return;
    e.preventDefault();
    onLink(a.dataset.frame);
  });
  return node;
}

export default function MapModal({
  places = [], view, focusId, layers: layersPref, comuniMeta = {}, searched = [], customers = [],
  onChangeMap, onAddCustomer, onUpdateCustomer, onOpenCustomer, onClose,
}) {
  const overlayRef = useRef(null);
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef(null);
  const zonesRef = useRef(null);
  const comuniLayerRef = useRef(null);
  const searchedRef = useRef(null);
  const highlightRef = useRef(null);
  const cellsRef = useRef(new Set());
  const comuniGeoRef = useRef(new Map());
  const openComuneAtRef = useRef(null);
  const cardEl = useRef(null);
  const areaRectRef = useRef(null);
  const placesRef = useRef(places);
  const addModeRef = useRef(false);
  const createAtRef = useRef(null);
  const openCardRef = useRef(null);
  const onChangeMapRef = useRef(onChangeMap);
  const searchAreaRef = useRef(null);

  const [filter, setFilter] = useState(() => new Set(PLACE_STATUSES.map(s => s.id)));
  const [selectedId, setSelectedId] = useState(() => (places.some(p => p.id === focusId) ? focusId : null));
  const [addMode, setAddMode] = useState(false);
  const [areaMode, setAreaMode] = useState(false);
  const [mode, setMode] = useState('map');
  const [busy, setBusy] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [toast, setToast] = useState(null);
  const [bounds, setBounds] = useState(null);
  const [query, setQuery] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tableQuery, setTableQuery] = useState('');
  const [sort, setSort] = useState({ key: 'status', dir: 1 });
  const [cardId, setCardId] = useState(null);
  const [tagFilter, setTagFilter] = useState('');
  const [comuniGeo, setComuniGeo] = useState(() => new Map());
  const [comuniLoading, setComuniLoading] = useState(false);
  const [comuneCard, setComuneCard] = useState(null);
  const [showLayers, setShowLayers] = useState(false);
  const [frame, setFrame] = useState(null);
  const openFrame = (kind, p) => e => {
    if (wantsNewTab(e)) return;
    e.preventDefault();
    e.stopPropagation();
    setFrame(frameLink(kind, p));
  };
  const layers = { zones: true, comuni: true, searched: true, ...(layersPref || {}) };
  const hasTag = p => !tagFilter || tagsOf(p).some(t => t.id === tagFilter);

  useEffect(() => { placesRef.current = places; }, [places]);
  useEffect(() => { addModeRef.current = addMode; }, [addMode]);
  useEffect(() => { onChangeMapRef.current = onChangeMap; }, [onChangeMap]);

  const progress = useMemo(() => computeProgress(places, comuniMeta), [places, comuniMeta]);
  const mission = useMemo(() => nextMission(places), [places]);
  const customersById = useMemo(() => Object.fromEntries(customers.map(c => [c.id, c])), [customers]);
  const sortedCustomers = useMemo(() => [...customers].sort((a, b) => customerLabel(a).localeCompare(customerLabel(b), 'it')), [customers]);
  const selectedRaw = places.find(p => p.id === selectedId) || null;
  const linked = selectedRaw?.customerId ? customersById[selectedRaw.customerId] : null;
  const selected = selectedRaw ? placeView(selectedRaw, linked) : null;

  const counts = useMemo(() => {
    const c = Object.fromEntries(PLACE_STATUSES.map(s => [s.id, 0]));
    for (const p of places) c[statusOf(p)] += 1;
    return c;
  }, [places]);

  // ---------- Avvisi ----------
  const showToast = (text, kind = 'info', action = null) => setToast({ text, kind, action, id: Date.now() });
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), toast.action ? 7000 : toast.kind === 'win' ? 4500 : toast.kind === 'error' ? 6000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Secondi passati durante una ricerca lunga
  useEffect(() => {
    if (busy !== 'import') { setElapsed(0); return undefined; }
    const started = Date.now();
    const t = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(t);
  }, [busy]);

  // ---------- Modifiche ----------
  const changePlaces = fn => onChangeMapRef.current(m => ({ ...m, places: fn(m.places || []) }));

  const updatePlace = (id, patch) => {
    if ('status' in patch) {
      patch = { ...patch, reviewedAt: new Date().toISOString() };
      const before = placesRef.current;
      const target = before.find(p => p.id === id);
      const after = before.map(p => (p.id === id ? { ...p, ...patch } : p));
      const pb = computeProgress(before, comuniMeta);
      const pa = computeProgress(after, comuniMeta);
      const key = target ? zoneKey(target.lat, target.lng) : null;
      const cid = target?.comuneId ? String(target.comuneId) : null;
      if (cid && !pb.comuni.get(cid)?.conquered && pa.comuni.get(cid)?.conquered) {
        showToast(`👑 Comune di ${pa.comuni.get(cid).name} conquistato! +100 punti`, 'win');
      } else if (key && !pb.zones.get(key)?.conquered && pa.zones.get(key)?.conquered) {
        showToast('🏆 Zona conquistata! +30 punti', 'win');
      } else if (pa.level > pb.level) {
        showToast(`⭐ Livello ${pa.level}: ${pa.title}!`, 'win');
      }
    }
    changePlaces(list => list.map(p => (p.id === id ? { ...p, ...patch } : p)));
  };

  // Telefono, email, sito e indirizzo: se l'attività è collegata a un cliente si aggiornano anche nella sua scheda
  const updateShared = (place, key, value) => {
    const patch = { [key]: value, ...(key === 'address' ? { addressApprox: false } : {}) };
    updatePlace(place.id, patch);
    if (place.customerId && customersById[place.customerId]) onUpdateCustomer?.(place.customerId, { [key]: value });
  };

  const select = id => { setSelectedId(id); setConfirmDelete(false); };

  const createAt = latlng => {
    const place = {
      id: generateId(), source: 'manual', name: '', category: 'Attività',
      lat: latlng.lat, lng: latlng.lng, address: '', phone: '', email: '', website: '', social: '',
      status: 'todo', customerId: '', note: '', createdAt: new Date().toISOString(),
    };
    changePlaces(list => [...list, place]);
    setAddMode(false);
    select(place.id);
  };
  useEffect(() => { createAtRef.current = createAt; });

  // ---------- Mappa (Leaflet) ----------
  useEffect(() => {
    const focus = placesRef.current.find(p => p.id === focusId);
    const start = focus ? { center: [focus.lat, focus.lng], zoom: 17 } : view?.center ? view : DEFAULT_VIEW;
    // Zoom a piccoli passi: con la rotellina e il trackpad si avvicina in modo continuo, senza scatti
    const map = L.map(mapEl.current, {
      preferCanvas: true, zoomControl: true,
      zoomSnap: 0.1, zoomDelta: 0.5, wheelPxPerZoomLevel: 55, wheelDebounceTime: 8,
    }).setView(start.center, start.zoom);
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: OSM_ATTRIBUTION }).addTo(map);
    // Tutto sullo stesso disegno (canvas): comuni e zone sotto, puntini sopra
    searchedRef.current = L.layerGroup().addTo(map);
    comuniLayerRef.current = L.layerGroup().addTo(map);
    zonesRef.current = L.layerGroup().addTo(map);
    highlightRef.current = L.layerGroup().addTo(map);
    markersRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    let saveTimer = null;
    map.on('moveend', () => {
      setBounds(map.getBounds());
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        const c = map.getCenter();
        onChangeMapRef.current(m => ({ ...m, view: { center: [+c.lat.toFixed(5), +c.lng.toFixed(5)], zoom: +map.getZoom().toFixed(2) } }));
      }, 800);
    });
    map.on('click', e => {
      if (addModeRef.current) createAtRef.current?.(e.latlng);
      else { setCardId(null); setComuneCard(null); }
      setShowLayers(false);
    });
    const syncZoomClass = () => mapEl.current?.classList.toggle('far', map.getZoom() < 12);
    map.on('zoomend', syncZoomClass);
    syncZoomClass();
    setBounds(map.getBounds());

    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(mapEl.current);
    const t = setTimeout(() => map.invalidateSize(), 80);
    return () => { clearTimeout(t); clearTimeout(saveTimer); ro.disconnect(); map.remove(); mapRef.current = null; };
    // La vista iniziale serve solo all'apertura
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Scheda sulla mappa, ferma nell'angolo come in Mappe: resta aperta finché non la chiudi,
  // clicchi sulla mappa o passi su un'altra attività
  const openCard = place => { if (place) { setCardId(place.id); setComuneCard(null); } };
  useEffect(() => { openCardRef.current = openCard; });
  const cardPlace = cardId ? places.find(p => p.id === cardId) : null;
  useEffect(() => {
    const host = cardEl.current;
    if (!host) return;
    host.replaceChildren();
    if (!cardPlace) return;
    const customer = customersById[cardPlace.customerId];
    const v = placeView(cardPlace, customer);
    host.appendChild(buildCard(v, customer, () => select(cardPlace.id), kind => setFrame(frameLink(kind, v))));
  }, [cardPlace, customersById]);

  // Zone: verdi quelle conquistate, velate e tratteggiate quelle ancora da sbloccare
  useEffect(() => {
    const layer = zonesRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.zones) return;
    for (const z of progress.zones.values()) {
      const rect = L.rectangle(zoneBounds(z.key), z.conquered
        ? { color: '#1F8A5B', weight: 2.5, fillColor: '#2FAE76', fillOpacity: 0.12 }
        : { color: '#B7791F', weight: 1.5, dashArray: '6 5', fillColor: '#2B2F2C', fillOpacity: 0.16 });
      rect.bindTooltip(z.conquered
        ? `🏆 Zona conquistata · ${z.total} attività${z.mine ? ` · ${z.mine} tuoi siti` : ''}`
        : z.reviewed === z.total
          ? `Zona di gioco: revisiona almeno un'attività per conquistarla`
          : `Zona di gioco (circa 1 km): ${z.reviewed} di ${z.total} attività revisionate`, { sticky: true });
      rect.on('click', e => {
        L.DomEvent.stopPropagation(e);
        if (addModeRef.current) createAtRef.current?.(e.latlng);
        else openComuneAtRef.current?.(e.latlng);
      });
      rect.addTo(layer);
      rect.bringToBack();
    }
    for (const l of comuniLayerRef.current?.getLayers() || []) l.bringToBack?.();
    for (const l of searchedRef.current?.getLayers() || []) l.bringToBack?.();
  }, [progress, layers.zones]);

  // ---------- Comuni ----------
  // I confini si scaricano a quadrati attorno alla vista (prima quelli al centro) e restano in memoria finché la mappa è aperta
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !bounds || !layers.comuni || map.getZoom() < COMUNI_MIN_ZOOM) return undefined;
    const todo = comuniCells(bounds).filter(k => !cellsRef.current.has(k)).slice(0, 12);
    if (!todo.length) return undefined;
    let stopped = false;
    const ctrl = new AbortController();
    (async () => {
      setComuniLoading(true);
      for (const key of todo) {
        if (stopped) break;
        cellsRef.current.add(key);
        try {
          const list = await fetchComuniCell(key, ctrl.signal);
          if (stopped) break;
          setComuniGeo(prev => {
            const next = new Map(prev);
            for (const c of list) if (!next.has(String(c.id))) next.set(String(c.id), { ...c, id: String(c.id) });
            return next;
          });
        } catch {
          cellsRef.current.delete(key); // si riprova al prossimo spostamento
          if (stopped) break;
        }
      }
      if (!stopped) setComuniLoading(false);
    })();
    return () => { stopped = true; ctrl.abort(); setComuniLoading(false); };
  }, [bounds, layers.comuni]);
  useEffect(() => { comuniGeoRef.current = comuniGeo; }, [comuniGeo]);

  // Ogni attività si segna il suo comune (una volta sola) e il comune si segna il nome
  useEffect(() => {
    if (!comuniGeo.size) return;
    const list = [...comuniGeo.values()];
    const found = new Map();
    for (const p of placesRef.current) {
      if (p.comuneId) continue;
      const c = list.find(x => inComune(p.lat, p.lng, x));
      if (c) found.set(p.id, c);
    }
    if (!found.size) return;
    onChangeMapRef.current(m => {
      const comuni = { ...(m.comuni || {}) };
      for (const c of found.values()) comuni[c.id] = { ...(comuni[c.id] || {}), name: c.name };
      return { ...m, comuni, places: (m.places || []).map(p => (found.has(p.id) && !p.comuneId ? { ...p, comuneId: found.get(p.id).id } : p)) };
    });
  }, [comuniGeo, places.length]);

  const openComune = c => {
    setComuneCard(c);
    setCardId(null);
  };
  const openComuneAt = latlng => {
    const c = [...comuniGeoRef.current.values()].find(x => inComune(latlng.lat, latlng.lng, x));
    if (c) openComune(c); else { setCardId(null); setComuneCard(null); }
  };
  useEffect(() => { openComuneAtRef.current = openComuneAt; });

  // Confini disegnati con il nome; verdi quando il comune è conquistato
  useEffect(() => {
    const layer = comuniLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.comuni) return;
    for (const c of comuniGeo.values()) {
      const stats = progress.comuni.get(c.id);
      const searchedAt = comuniMeta[c.id]?.searchedAt;
      const poly = L.polygon(c.rings, stats?.conquered
        ? { color: '#1F8A5B', weight: 2.5, fillColor: '#2FAE76', fillOpacity: 0.08 }
        : { color: '#7A4FB5', weight: searchedAt ? 2.2 : 1.6, opacity: 0.75, fillColor: '#7A4FB5', fillOpacity: searchedAt ? 0.05 : 0.015 });
      poly.bindTooltip(`${esc(c.name)}${stats ? ` · ${stats.reviewed}/${stats.total}` : ''}${stats?.conquered ? ' 👑' : ''}`,
        { permanent: true, direction: 'center', className: 'map-comune-label', interactive: false });
      poly.on('click', e => {
        L.DomEvent.stopPropagation(e);
        if (addModeRef.current) createAtRef.current?.(e.latlng);
        else openComune(c);
      });
      poly.addTo(layer);
      poly.bringToBack();
    }
    for (const l of searchedRef.current?.getLayers() || []) l.bringToBack?.();
  }, [comuniGeo, progress, comuniMeta, layers.comuni]);

  // Aree già cercate: un velo verde leggero, così si vede dove manca la ricerca
  useEffect(() => {
    const layer = searchedRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.searched) return;
    for (const a of searched) {
      L.rectangle([[a.s, a.w], [a.n, a.e]], {
        color: '#1F6B4F', weight: 1, opacity: 0.5, dashArray: '2 4', fillColor: '#2FAE76', fillOpacity: 0.06, interactive: false,
      }).addTo(layer).bringToBack();
    }
  }, [searched, layers.searched]);

  // Puntini delle attività, colorati per stato
  useEffect(() => {
    const layer = markersRef.current;
    if (!layer) return;
    layer.clearLayers();
    const hover = canHover();
    for (const p of places) {
      const st = statusOf(p);
      if (!filter.has(st) || !hasTag(p)) continue;
      const isSel = p.id === selectedId;
      const marker = L.circleMarker([p.lat, p.lng], {
        radius: isSel ? 11 : 7, color: isSel ? '#17201C' : '#fff', weight: isSel ? 3 : 2,
        fillColor: STATUS_BY_ID[st].color, fillOpacity: 1,
      });
      if (hover) marker.on('mouseover', () => openCardRef.current?.(p));
      else marker.bindTooltip(esc(p.name || 'Senza nome'), { direction: 'top', offset: [0, -6] });
      marker.on('click', e => {
        L.DomEvent.stopPropagation(e);
        select(p.id);
        if (hover) openCardRef.current?.(p);
      });
      marker.addTo(layer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places, filter, tagFilter, selectedId, customersById]);

  // Indirizzo mancante: lo si cerca dalla posizione la prima volta che si apre l'attività
  useEffect(() => {
    if (!selectedRaw || selectedRaw.address || selectedRaw.addrChecked || linked?.address) return undefined;
    const ctrl = new AbortController();
    const id = selectedRaw.id;
    reverseGeocode(selectedRaw.lat, selectedRaw.lng, ctrl.signal)
      .then(address => {
        changePlaces(list => list.map(p => (p.id === id && !p.address
          ? { ...p, addrChecked: true, ...(address ? { address, addressApprox: true } : {}) }
          : p)));
      })
      .catch(() => {});
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRaw?.id]);

  const flyTo = p => {
    const map = mapRef.current;
    if (map) map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 17), { duration: 0.6 });
  };

  // ---------- Ricerca delle attività ----------
  const searchIn = async b => {
    if (busy) return;
    const box = { south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() };
    if (box.north - box.south > MAX_AREA_DEG || box.east - box.west > MAX_AREA_DEG) {
      showToast('Area troppo grande: avvicinati o disegna un\'area più piccola (massimo circa 15 km).', 'error');
      return;
    }
    await runImport(box);
  };

  // Ricerca in un rettangolo o in tutto un comune: le attività nuove si aggiungono, l'area si segna come cercata
  const runImport = async (where, comune = null) => {
    setBusy('import');
    try {
      const { places: found, capped } = await fetchOsmPlaces(where, generateId);
      const tagged = comune ? found.map(p => ({ ...p, comuneId: comune.id })) : found;
      const { added } = mergeOsmPlaces(placesRef.current, tagged);
      const now = new Date().toISOString();
      onChangeMapRef.current(m => {
        let list = mergeOsmPlaces(m.places || [], tagged).places;
        const next = { ...m };
        if (comune) {
          const inside = new Set(tagged.map(p => p.osmId));
          list = list.map(p => (!p.comuneId && inside.has(p.osmId) ? { ...p, comuneId: comune.id } : p));
          next.comuni = { ...(m.comuni || {}), [comune.id]: { ...(m.comuni?.[comune.id] || {}), name: comune.name, searchedAt: now } };
        } else {
          const r = v => +v.toFixed(5);
          next.searched = [...(m.searched || []), { s: r(where.south), w: r(where.west), n: r(where.north), e: r(where.east), at: now }].slice(-SEARCHED_MAX);
        }
        return { ...next, places: list };
      });
      const withSite = added.filter(p => p.status === 'has').length;
      const where_ = comune ? `a ${comune.name}` : 'in quest\'area';
      const text = added.length
        ? `Trovate ${added.length} attività nuove ${where_}: ${withSite} hanno già un sito, ${added.length - withSite} da revisionare.`
        : found.length ? `Nessuna attività nuova ${where_}: sono già tutte sulla mappa.` : `Nessuna attività trovata ${where_} su OpenStreetMap.`;
      showToast(capped
        ? `${text} ${comune ? 'Comune molto grande: per le altre usa Scegli area su pezzi più piccoli.' : 'Area molto piena: disegna aree più piccole per trovare le altre.'}`
        : text);
    } catch (err) {
      showToast(err.message || 'Ricerca non riuscita.', 'error');
    } finally {
      setBusy('');
      areaRectRef.current?.remove();
      areaRectRef.current = null;
    }
  };

  const searchComune = c => { if (!busy) runImport({ area: Number(c.id) }, { id: String(c.id), name: c.name }); };
  useEffect(() => { searchAreaRef.current = searchIn; });

  const searchHere = () => { if (mapRef.current) searchIn(mapRef.current.getBounds()); };

  // Disegno dell'area: si trascina un rettangolo sulla mappa e la ricerca parte da sola
  useEffect(() => {
    const map = mapRef.current;
    const el = mapEl.current;
    if (!areaMode || !map || !el) return undefined;
    map.dragging.disable();
    setCardId(null);
    let start = null;
    let rect = null;
    const toLatLng = e => {
      const r = el.getBoundingClientRect();
      return map.containerPointToLatLng(L.point(e.clientX - r.left, e.clientY - r.top));
    };
    const down = e => {
      if (e.button > 0 || e.target.closest('.leaflet-control')) return;
      start = toLatLng(e);
      areaRectRef.current?.remove();
      rect = L.rectangle([start, start], { color: '#1F6B4F', weight: 2, dashArray: '6 4', fillColor: '#2FAE76', fillOpacity: 0.1, interactive: false }).addTo(map);
      areaRectRef.current = rect;
      el.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    };
    const move = e => { if (start) rect.setBounds(L.latLngBounds(start, toLatLng(e))); };
    const up = e => {
      if (!start) return;
      const b = L.latLngBounds(start, toLatLng(e));
      start = null;
      const size = map.latLngToContainerPoint(b.getNorthEast()).subtract(map.latLngToContainerPoint(b.getSouthWest()));
      if (Math.abs(size.x) < 20 || Math.abs(size.y) < 20) {
        rect?.remove();
        showToast('Tieni premuto e trascina per disegnare un rettangolo.');
        return;
      }
      setAreaMode(false);
      searchAreaRef.current?.(b);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.classList.add('drawing');
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.classList.remove('drawing');
      map.dragging.enable();
    };
  }, [areaMode]);

  const goTo = async e => {
    e.preventDefault();
    const q = query.trim();
    if (!q || busy) return;
    setBusy('search');
    try {
      const hit = await geocode(q);
      if (!hit) { showToast('Luogo non trovato.', 'error'); return; }
      if (hit.bounds) mapRef.current.fitBounds(hit.bounds, { maxZoom: 16 });
      else mapRef.current.setView([hit.lat, hit.lng], 15);
      // Comune, città o quartiere con i suoi confini: si evidenzia il contorno e si apre la sua scheda
      highlightRef.current?.clearLayers();
      if (hit.area) {
        L.polygon(hit.area.rings, { color: '#2F6FA8', weight: 3.5, opacity: 0.9, fill: false, interactive: false }).addTo(highlightRef.current);
        openComune({ ...hit.area, id: String(hit.area.id) });
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const locateMe = () => {
    if (!navigator.geolocation) { showToast('Questo dispositivo non dà la posizione.', 'error'); return; }
    navigator.geolocation.getCurrentPosition(
      pos => mapRef.current?.setView([pos.coords.latitude, pos.coords.longitude], 16),
      () => showToast('Posizione non disponibile: il browser la dà solo da un indirizzo https.', 'error'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  // Prospect: la scheda cliente nasce già con i dati dell'attività
  const createProspect = p => {
    const c = newProspect(generateId, {
      name: p.name || 'Nuova attività', company: p.name || '',
      phone: p.phone || '', email: p.email || '', website: p.website || '', address: p.address || '',
      leadSource: 'Mappa',
    });
    onAddCustomer(c);
    updatePlace(p.id, { customerId: c.id });
    showToast(`${p.name || 'Attività'} aggiunta alla Pipeline come prospect, con i suoi dati.`);
  };

  // Collegando un cliente esistente, i dati che mancano nella sua scheda si prendono dall'attività
  const linkCustomer = (p, customerId) => {
    updatePlace(p.id, { customerId });
    const c = customersById[customerId];
    if (!c) return;
    const fill = Object.fromEntries(SHARED_FIELDS.filter(k => !c[k] && p[k]).map(k => [k, p[k]]));
    if (Object.keys(fill).length) onUpdateCustomer?.(customerId, fill);
  };

  // Eliminazione con "Annulla": l'attività torna com'era (stato, note, cliente collegato)
  const deletePlace = id => {
    const list = placesRef.current;
    const index = list.findIndex(p => p.id === id);
    const removed = list[index];
    changePlaces(l => l.filter(p => p.id !== id));
    setSelectedId(null);
    setConfirmDelete(false);
    if (!removed) return;
    showToast(`${removed.name || 'Attività'} eliminata dalla mappa.`, 'info', {
      label: 'Annulla',
      run: () => {
        changePlaces(l => (l.some(p => p.id === removed.id) ? l : [...l.slice(0, index), removed, ...l.slice(index)]));
        setSelectedId(removed.id);
        setToast(null);
      },
    });
  };

  const toggleFilter = id => setFilter(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next.size ? next : new Set(PLACE_STATUSES.map(s => s.id));
  });

  const toggleLayer = key => onChangeMapRef.current(m => {
    const cur = { zones: m.showZones !== false, comuni: true, searched: true, ...(m.layers || {}) };
    return { ...m, layers: { ...cur, [key]: !cur[key] } };
  });

  // Comuni con attività, per l'elenco a lato: prima quelli quasi finiti
  const comuniList = useMemo(() => [...progress.comuni.values()]
    .sort((a, b) => Number(a.conquered) - Number(b.conquered) || (a.total - a.reviewed) - (b.total - b.reviewed) || b.total - a.total),
  [progress]);
  const comuneStats = comuneCard ? progress.comuni.get(String(comuneCard.id)) : null;
  const comuneTooBig = comuneCard ? (comuneCard.bbox[2] - comuneCard.bbox[0] > 0.8 || comuneCard.bbox[3] - comuneCard.bbox[1] > 0.8) : false;
  const fitComune = c => mapRef.current?.fitBounds([[c.bbox[0], c.bbox[1]], [c.bbox[2], c.bbox[3]]], { padding: [20, 20] });
  const goToComune = id => {
    const c = comuniGeo.get(String(id));
    if (c) { fitComune(c); openComune(c); return; }
    // Confini non ancora caricati: si va sulle sue attività
    const pts = places.filter(p => String(p.comuneId) === String(id)).map(p => [p.lat, p.lng]);
    if (pts.length) mapRef.current?.fitBounds(pts, { padding: [30, 30], maxZoom: 15 });
  };

  // Elenco a lato: attività visibili nella mappa, prima quelle da revisionare
  const visible = useMemo(() => {
    const order = { todo: 0, none: 1, has: 2, mine: 3 };
    return places
      .filter(p => filter.has(statusOf(p)) && hasTag(p) && (!bounds || bounds.contains([p.lat, p.lng])))
      .sort((a, b) => order[statusOf(a)] - order[statusOf(b)] || (a.name || '').localeCompare(b.name || '', 'it'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places, filter, tagFilter, bounds]);

  // ---------- Tabella ----------
  const tableRows = useMemo(() => {
    const q = tableQuery.trim().toLowerCase();
    const order = { todo: 0, none: 1, has: 2, mine: 3 };
    const rows = places
      .map(p => {
        const c = customersById[p.customerId];
        return { ...placeView(p, c), customerName: c ? customerLabel(c) : '' };
      })
      .map(p => ({ ...p, tagNames: tagsOf(p).map(t => t.label).join(', ') }))
      .filter(p => filter.has(statusOf(p)) && hasTag(p))
      .filter(p => !q || [p.name, p.category, p.address, p.phone, p.email, p.website, p.note, p.customerName, p.tagNames]
        .some(v => (v || '').toLowerCase().includes(q)));
    const val = (p, k) => (k === 'status' ? order[statusOf(p)] : (p[k] || '').toString().toLowerCase());
    return rows.sort((a, b) => {
      const x = val(a, sort.key);
      const y = val(b, sort.key);
      return (x < y ? -1 : x > y ? 1 : (a.name || '').localeCompare(b.name || '', 'it')) * sort.dir;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places, customersById, filter, tagFilter, tableQuery, sort]);

  const sortBy = key => setSort(s => (s.key === key ? { key, dir: -s.dir } : { key, dir: 1 }));

  const downloadExcel = async () => {
    try {
      const XLSX = await import('xlsx');
      const data = tableRows.map(p => ({
        Nome: p.name || '',
        Tipo: p.category || '',
        Stato: STATUS_BY_ID[statusOf(p)].label,
        Etichette: p.tagNames,
        Indirizzo: p.address || '',
        Telefono: p.phone || '',
        Email: p.email || '',
        Sito: p.website || '',
        Social: p.social || '',
        Orari: p.openingHours || '',
        'Cliente collegato': p.customerName,
        Note: p.note || '',
        'Revisionata il': p.reviewedAt ? new Date(p.reviewedAt).toLocaleDateString('it-IT') : '',
        Origine: p.source === 'osm' ? 'OpenStreetMap' : 'Aggiunta a mano',
        Latitudine: p.lat,
        Longitudine: p.lng,
      }));
      const ws = XLSX.utils.json_to_sheet(data);
      ws['!cols'] = [28, 18, 16, 26, 34, 16, 26, 30, 30, 24, 24, 40, 14, 16, 11, 11].map(wch => ({ wch }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Attività');
      XLSX.writeFile(wb, `mappa-attivita-${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (err) {
      showToast(`File Excel non creato: ${err.message}`, 'error');
    }
  };

  const openInMap = id => {
    setMode('map');
    select(id);
    const p = placesRef.current.find(x => x.id === id);
    if (p) setTimeout(() => flyTo(p), 120);
  };

  const sortHead = (key, label) => (
    <th onClick={() => sortBy(key)} className={sort.key === key ? 'on' : ''}>
      {label}{sort.key === key ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}
    </th>
  );

  return (
    <div ref={overlayRef} className="phone-sheet-overlay map-overlay"
      onClick={e => { if (e.target === overlayRef.current) onClose(); }}>
      <div className="phone-sheet map-card">
        {/* Intestazione con livello e punti */}
        <div className="map-head">
          <div className="map-title">
            <div className="map-kicker">Upersite CRM · Mappa</div>
            <h2>Mappa attività</h2>
          </div>
          <div className="map-level" title={`${progress.xp} punti · ${progress.reviewed} attività revisionate da te · ${progress.mine} siti fatti da te`}>
            <div className="map-level-badge">Lv {progress.level}</div>
            <div className="map-level-info">
              <div className="map-level-title">{progress.title}</div>
              <div className="map-level-bar"><span style={{ width: `${progress.pct}%` }} /></div>
              <div className="map-level-meta">
                {progress.xp} / {progress.to}<span className="phone-hide"> punti</span>
                {' · '}<Trophy size={11} /> {progress.conquered}/{progress.zonesTotal}<span className="phone-hide"> zone</span>
                {' · '}<Landmark size={11} /> {progress.comuniConquered}/{progress.comuniTotal}<span className="phone-hide"> comuni</span>
              </div>
            </div>
          </div>
          <button className="map-close" onClick={onClose} aria-label="Chiudi" title="Chiudi"><X size={20} /></button>
        </div>

        {/* Strumenti */}
        <div className="map-tools">
          <form className="map-search" onSubmit={goTo}>
            <Search size={16} />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Vai a… (città, via)" aria-label="Cerca un luogo" />
            {busy === 'search' && <LoaderCircle size={16} className="map-spin" />}
          </form>
          <div className="map-actions">
            <div className="map-seg" role="tablist" aria-label="Vista">
              <button className={mode === 'map' ? 'on' : ''} onClick={() => setMode('map')} title="Mappa"><MapIcon size={15} /> <span className="phone-hide">Mappa</span></button>
              <button className={mode === 'table' ? 'on' : ''} onClick={() => { setMode('table'); setAreaMode(false); setAddMode(false); setCardId(null); }} title="Tabella"><Table2 size={15} /> <span className="phone-hide">Tabella</span></button>
            </div>
            {mode === 'map' && (
              <>
                <button className="btn btn-secondary btn-sm" onClick={locateMe} title="La mia posizione" aria-label="La mia posizione"><LocateFixed size={16} /></button>
                <div className="map-layers-wrap">
                  <button className={`btn btn-sm ${showLayers ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setShowLayers(v => !v)}
                    title="Cosa mostrare sulla mappa" aria-label="Livelli della mappa" aria-expanded={showLayers}>
                    <Layers size={16} /> <span className="phone-hide">Livelli</span>
                  </button>
                  {showLayers && (
                    <div className="map-layers" role="dialog" aria-label="Livelli della mappa">
                      {Object.entries(LAYER_LABELS).map(([key, label]) => (
                        <label key={key}>
                          <input type="checkbox" checked={layers[key]} onChange={() => toggleLayer(key)} /> {label}
                        </label>
                      ))}
                      <small>I confini dei comuni compaiono da vicino e restano salvati sul server: la seconda volta arrivano subito.</small>
                    </div>
                  )}
                </div>
                <button className={`btn btn-sm ${addMode ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setAddMode(v => !v); setAreaMode(false); }} title="Aggiungi un'attività a mano">
                  <Plus size={16} /> <span className="phone-hide">Aggiungi</span>
                </button>
                <button className={`btn btn-sm ${areaMode ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setAreaMode(v => !v); setAddMode(false); }}
                  disabled={busy === 'import'} title="Disegna l'area in cui cercare le attività">
                  <SquareDashed size={16} /> <span className="phone-hide">Scegli area</span>
                </button>
                <button className="btn btn-primary btn-sm map-search-btn" onClick={searchHere} disabled={busy === 'import'} title="Cerca le attività in tutta la parte di mappa che vedi">
                  {busy === 'import' ? <LoaderCircle size={16} className="map-spin" /> : <ScanSearch size={16} />}
                  <span>{busy === 'import' ? `Cerco… ${elapsed ? `${elapsed}s` : ''}` : 'Cerca qui'}</span>
                </button>
              </>
            )}
          </div>
          <div className="map-filters">
            {PLACE_STATUSES.map(s => (
              <button key={s.id} className={`map-chip ${filter.has(s.id) ? 'on' : ''}`} onClick={() => toggleFilter(s.id)}
                style={{ '--chip': s.color }} title={s.label}>
                <i /> {s.short} <b>{counts[s.id]}</b>
              </button>
            ))}
            <select className={`map-tag-filter ${tagFilter ? 'on' : ''}`} value={tagFilter} onChange={e => setTagFilter(e.target.value)} aria-label="Filtra per etichetta">
              <option value="">Tutte le etichette</option>
              {PLACE_TAGS.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
              <option value="no-https">Senza https</option>
            </select>
          </div>
        </div>

        <div className="map-body">
          <div className={`map-canvas ${addMode ? 'adding' : ''}`} style={{ display: mode === 'map' ? undefined : 'none' }}>
            <div ref={mapEl} className="map-leaflet" />
            {cardPlace && (
              <div className="map-float" key={cardPlace.id}>
                <button className="map-float-x" onClick={() => setCardId(null)} aria-label="Chiudi la scheda" title="Chiudi"><X size={15} /></button>
                <div ref={cardEl} />
              </div>
            )}
            {comuneCard && !cardPlace && (
              <div className="map-float map-comune" key={`c${comuneCard.id}`}>
                <button className="map-float-x" onClick={() => setComuneCard(null)} aria-label="Chiudi la scheda" title="Chiudi"><X size={15} /></button>
                <div className="mp">
                  <div className="mp-name"><Landmark size={17} /> {comuneCard.name}</div>
                  <div className="mp-cat">{comuneStats?.conquered ? '👑 Comune conquistato' : 'Confini da OpenStreetMap'}</div>
                  {comuneStats ? (
                    <>
                      <div className="map-cbar"><span style={{ width: `${Math.round((comuneStats.reviewed / comuneStats.total) * 100)}%` }} /></div>
                      <div className="mp-rows">
                        <div className="mp-row"><b>Attività trovate</b><span>{comuneStats.total}</span></div>
                        <div className="mp-row"><b>Revisionate</b><span>{comuneStats.reviewed} di {comuneStats.total}{comuneStats.mine ? ` · ${comuneStats.mine} fatte da te` : ''}</span></div>
                        <div className="mp-row"><b>Ricerca</b><span>{comuneStats.searchedAt ? `tutto il comune, il ${new Date(comuneStats.searchedAt).toLocaleDateString('it-IT')}` : 'solo a pezzi: non ancora in tutto il comune'}</span></div>
                      </div>
                      {!comuneStats.conquered && (
                        <div className="map-hint">{comuneStats.reviewed === comuneStats.total
                          ? 'Revisiona almeno un\'attività per conquistarlo: +100 punti.'
                          : `Revisiona le ${comuneStats.total - comuneStats.reviewed} ancora da vedere per conquistarlo: +100 punti.`}</div>
                      )}
                    </>
                  ) : (
                    <div className="map-hint">Ancora nessuna attività in questo comune.</div>
                  )}
                  <div className="map-comune-actions">
                    {comuneTooBig
                      ? <div className="map-hint">Area troppo grande per cercare tutto insieme: avvicinati e usa Scegli area.</div>
                      : (
                        <button className="btn btn-primary btn-sm" onClick={() => searchComune(comuneCard)} disabled={busy === 'import'}>
                          {busy === 'import' ? <LoaderCircle size={15} className="map-spin" /> : <ScanSearch size={15} />}
                          <span>{busy === 'import' ? `Cerco… ${elapsed ? `${elapsed}s` : ''}` : comuneStats?.searchedAt ? 'Cerca di nuovo in tutto il comune' : 'Cerca in tutto il comune'}</span>
                        </button>
                      )}
                    <button className="btn btn-secondary btn-sm" onClick={() => fitComune(comuneCard)}><Target size={15} /> Inquadra</button>
                  </div>
                </div>
              </div>
            )}
            {comuniLoading && layers.comuni && <div className="map-pill">Carico i confini dei comuni…</div>}
            {addMode && <div className="map-banner">Tocca la mappa dove si trova l'attività</div>}
            {areaMode && <div className="map-banner">Tieni premuto e trascina per disegnare l'area in cui cercare</div>}
            {busy === 'import' && elapsed >= 8 && (
              <div className="map-banner soft">OpenStreetMap è lento in questo periodo: può volerci fino a un minuto.</div>
            )}
            {toast && (
              <div key={toast.id} className={`map-toast ${toast.kind}`}>
                {toast.text}
                {toast.action && <button className="map-toast-action" onClick={toast.action.run}>{toast.action.label}</button>}
              </div>
            )}
          </div>

          {mode === 'table' && (
            <div className="map-table-wrap">
              <div className="map-table-tools">
                <div className="map-search">
                  <Search size={16} />
                  <input value={tableQuery} onChange={e => setTableQuery(e.target.value)} placeholder="Filtra per nome, via, telefono, note…" aria-label="Filtra la tabella" />
                </div>
                <span className="map-table-count">{tableRows.length} attività</span>
                <button className="btn btn-secondary btn-sm" onClick={downloadExcel} disabled={!tableRows.length}>
                  <Download size={15} /> <span>Scarica Excel</span>
                </button>
              </div>
              <div className="map-table-scroll">
                <table className="map-table">
                  <thead>
                    <tr>
                      {sortHead('status', 'Stato')}
                      {sortHead('name', 'Nome')}
                      {sortHead('category', 'Tipo')}
                      {sortHead('tagNames', 'Etichette')}
                      {sortHead('address', 'Indirizzo')}
                      {sortHead('phone', 'Telefono')}
                      {sortHead('website', 'Sito')}
                      {sortHead('customerName', 'Cliente')}
                      {sortHead('note', 'Note')}
                    </tr>
                  </thead>
                  <tbody>
                    {tableRows.slice(0, TABLE_LIMIT).map(p => {
                      const st = STATUS_BY_ID[statusOf(p)];
                      const site = safeUrl(p.website);
                      return (
                        <tr key={p.id} onClick={() => openInMap(p.id)} title="Mostra sulla mappa">
                          <td><span className="map-tst" style={{ '--chip': st.color }}><i />{st.short}</span></td>
                          <td className="strong">{p.name || 'Senza nome'}</td>
                          <td>{p.category}</td>
                          <td className="tags">{tagsOf(p).map(t => <span key={t.id} className="map-tag" style={{ '--chip': t.color }}>{t.label}</span>)}</td>
                          <td>{p.address}</td>
                          <td>{p.phone && <a href={`tel:${p.phone.replace(/\s/g, '')}`} onClick={e => e.stopPropagation()}>{p.phone}</a>}</td>
                          <td>{site && <a href={site} target="_blank" rel="noopener noreferrer" onClick={e => { e.stopPropagation(); openFrame('site', p)(e); }}>{siteHost(site)} ↗</a>}</td>
                          <td>{p.customerName}</td>
                          <td className="note">{p.note}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {tableRows.length > TABLE_LIMIT && (
                  <div className="map-more">Ne mostro {TABLE_LIMIT} su {tableRows.length}: filtra per trovare le altre. Il file Excel le contiene tutte.</div>
                )}
                {!tableRows.length && <div className="map-more">Nessuna attività con questi filtri.</div>}
              </div>
            </div>
          )}

          {mode === 'map' && (
            <div className="map-panel">
              {selected ? (
                <div className="map-detail">
                  <button className="map-back" onClick={() => setSelectedId(null)}>
                    <ChevronLeft size={16} /> Elenco
                  </button>
                  <input className="map-name" value={selected.name} placeholder="Nome dell'attività" autoFocus={!selected.name}
                    onChange={e => updatePlace(selected.id, { name: e.target.value })} />
                  <div className="map-sub">{selected.category}{selected.source === 'osm' ? ' · da OpenStreetMap' : ''}</div>

                  <div className="map-status-grid">
                    {PLACE_STATUSES.map(s => (
                      <button key={s.id} className={`map-status ${statusOf(selected) === s.id ? 'on' : ''}`} style={{ '--chip': s.color }}
                        onClick={() => updatePlace(selected.id, { status: s.id })}>
                        <i /> {s.label}
                      </button>
                    ))}
                  </div>

                  <label className="map-label">Etichette</label>
                  <div className="map-tag-pick">
                    {PLACE_TAGS.map(t => {
                      const on = (selectedRaw.tags || []).includes(t.id);
                      return (
                        <button key={t.id} type="button" title={t.hint} className={`map-tag ${on ? 'on' : ''}`} style={{ '--chip': t.color }}
                          onClick={() => updatePlace(selected.id, { tags: on ? selectedRaw.tags.filter(x => x !== t.id) : [...(selectedRaw.tags || []), t.id] })}>
                          {on ? '✓ ' : ''}{t.label}
                        </button>
                      );
                    })}
                    {tagsOf(selected).filter(t => t.auto).map(t => (
                      <span key={t.id} className="map-tag on" style={{ '--chip': t.color }} title="Messa in automatico: il sito non usa una connessione sicura">{t.label}</span>
                    ))}
                  </div>

                  <div className="map-quick">
                    {safeUrl(selected.website)
                      ? <a className="map-qbtn" href={safeUrl(selected.website)} target="_blank" rel="noopener noreferrer" onClick={openFrame('site', selected)}><ExternalLink size={16} /> Apri il sito</a>
                      : <span className="map-nosite">Nessun sito registrato</span>}
                    {selected.phone && <a className="map-qbtn" href={`tel:${selected.phone.replace(/\s/g, '')}`}><Phone size={16} /> Chiama</a>}
                    {selected.email && <a className="map-qbtn" href={`mailto:${selected.email}`}><Mail size={16} /> Email</a>}
                    {safeUrl(selected.social) && <a className="map-qbtn" href={safeUrl(selected.social)} target="_blank" rel="noopener noreferrer" onClick={openFrame('social', selected)}><ExternalLink size={16} /> Social</a>}
                    <a className="map-qbtn" href={googleMapsUrl(selected)} target="_blank" rel="noopener noreferrer" onClick={openFrame('maps', selected)}><ExternalLink size={16} /> Google Maps</a>
                    <a className="map-qbtn" href={streetViewUrl(selected)} target="_blank" rel="noopener noreferrer" onClick={openFrame('street', selected)}><ExternalLink size={16} /> Street View</a>
                  </div>
                  {selected.openingHours && <div className="map-hours"><Clock size={14} /> {selected.openingHours}</div>}

                  <label className="map-label">Cliente collegato</label>
                  {linked ? (
                    <>
                      <div className="map-linked">
                        <button className="map-link" onClick={() => onOpenCustomer(linked)}><ExternalLink size={14} /> {customerLabel(linked)}</button>
                        <button className="map-unlink" onClick={() => updatePlace(selected.id, { customerId: '' })}>Scollega</button>
                      </div>
                      <div className="map-hint">Telefono, email, sito e indirizzo sono gli stessi della scheda cliente: cambiandoli qui cambiano anche là.</div>
                    </>
                  ) : (
                    <div className="map-linked">
                      <select value="" onChange={e => e.target.value && linkCustomer(selected, e.target.value)} aria-label="Collega a un cliente">
                        <option value="">Collega a un cliente…</option>
                        {sortedCustomers.map(c => <option key={c.id} value={c.id}>{customerLabel(c)}</option>)}
                      </select>
                      <button className="btn btn-secondary btn-sm" onClick={() => createProspect(selected)} title="Crea un prospect nella Pipeline con questi dati">
                        <UserPlus size={15} /> <span>Prospect</span>
                      </button>
                    </div>
                  )}

                  <label className="map-label">Indirizzo{selected.addressApprox ? ' · approssimativo' : ''}</label>
                  <input value={selected.address || ''} onChange={e => updateShared(selectedRaw, 'address', e.target.value)}
                    placeholder={selectedRaw.addrChecked ? 'Via, città' : 'Cerco l\'indirizzo…'} />
                  <label className="map-label">Telefono</label>
                  <input value={selected.phone || ''} onChange={e => updateShared(selectedRaw, 'phone', e.target.value)} />
                  <label className="map-label">Email</label>
                  <input value={selected.email || ''} onChange={e => updateShared(selectedRaw, 'email', e.target.value)} placeholder="nome@esempio.it" />
                  <label className="map-label">Sito web</label>
                  <input value={selected.website || ''} onChange={e => updateShared(selectedRaw, 'website', e.target.value)} placeholder="https://…" />
                  <label className="map-label">Note</label>
                  <textarea rows={3} value={selected.note || ''} onChange={e => updatePlace(selected.id, { note: e.target.value })} placeholder="Es. passato il 12/12, parlare con il titolare" />

                  <div className="map-detail-foot">
                    <button className="btn btn-secondary btn-sm" onClick={() => { flyTo(selected); if (canHover()) openCard(selectedRaw); }}><Target size={15} /> Centra</button>
                    {confirmDelete ? (
                      <>
                        <button className="btn btn-sm map-danger" onClick={() => deletePlace(selected.id)}>Elimina davvero</button>
                        <button className="btn btn-secondary btn-sm" onClick={() => setConfirmDelete(false)}>Annulla</button>
                      </>
                    ) : (
                      <button className="btn btn-secondary btn-sm" onClick={() => setConfirmDelete(true)} title="Elimina dalla mappa" aria-label="Elimina dalla mappa"><Trash2 size={15} /></button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {places.length === 0 ? (
                    <div className="map-card-note">
                      <b>Come si comincia</b>
                      <ol>
                        <li>Scrivi la tua città in “Vai a…”.</li>
                        <li>Premi <b>Scegli area</b> e trascina un rettangolo sulla zona che ti interessa, oppure avvicinati e premi <b>Cerca qui</b>.</li>
                        <li>Arrivano le attività da OpenStreetMap, già divise tra chi ha un sito e chi è da guardare. Restano salvate: la ricerca serve solo per le zone nuove.</li>
                        <li>Revisiona le gialle per conquistare zone e comuni e salire di livello. Tocca un comune per cercare in tutto il suo territorio.</li>
                      </ol>
                    </div>
                  ) : mission ? (
                    <div className="map-card-note mission">
                      <div><Target size={16} /> <b>Prossima zona da conquistare</b></div>
                      <p>{mission.needsMe
                        ? 'Qui la ricerca ha trovato solo attività con il sito: revisionane almeno una per conquistare la zona.'
                        : `Ti ${mission.missing === 1 ? 'manca 1 attività' : `mancano ${mission.missing} attività`} da revisionare (${mission.reviewed} di ${mission.total} fatte).`} Le zone sono i quadrati di circa 1 km sulla mappa.</p>
                      <button className="btn btn-secondary btn-sm" onClick={() => mapRef.current?.fitBounds(mission.bounds, { maxZoom: 17 })}>Vai alla zona</button>
                    </div>
                  ) : (
                    <div className="map-card-note win"><Trophy size={16} /> <b>Tutte le zone conquistate!</b> Cerca attività in un quartiere nuovo per sbloccarne altre.</div>
                  )}

                  {comuniList.length > 0 && (
                    <>
                      <div className="map-list-head">Comuni</div>
                      <div className="map-comuni">
                        {comuniList.slice(0, 8).map(c => (
                          <button key={c.id} className={`map-comune-item ${c.conquered ? 'done' : ''}`} onClick={() => goToComune(c.id)}>
                            <span className="map-comune-name">{c.conquered ? '👑 ' : ''}{c.name}</span>
                            <span className="map-comune-count">{c.reviewed}/{c.total}</span>
                            <span className="map-cbar"><span style={{ width: `${Math.round((c.reviewed / c.total) * 100)}%` }} /></span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  <div className="map-list-head">In questa vista: {visible.length}</div>
                  <div className="map-list">
                    {visible.slice(0, LIST_LIMIT).map(p => {
                      const st = STATUS_BY_ID[statusOf(p)];
                      const v = placeView(p, customersById[p.customerId]);
                      return (
                        <button key={p.id} className="map-item" onClick={() => { select(p.id); flyTo(p); }}>
                          <i style={{ background: st.color }} />
                          <span className="map-item-text">
                            <b>{p.name || 'Senza nome'}</b>
                            <small>{[p.category, ...tagsOf(v).map(t => t.label), v.address].filter(Boolean).join(' · ')}</small>
                          </span>
                          <span className="map-item-st" style={{ color: st.color }}>{st.short}</span>
                        </button>
                      );
                    })}
                    {visible.length > LIST_LIMIT && <div className="map-more">Avvicinati per vedere le altre {visible.length - LIST_LIMIT}.</div>}
                    {places.length > 0 && visible.length === 0 && <div className="map-more">Nessuna attività in questa parte della mappa.</div>}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {frame && <LinkFrame link={frame} onClose={() => setFrame(null)} />}

      <style>{MAP_CSS}</style>
    </div>
  );
}
