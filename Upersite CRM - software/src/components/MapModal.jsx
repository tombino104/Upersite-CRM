import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  X, Search, Plus, ChevronLeft, ExternalLink, Phone, Trash2, Trophy, Target, LoaderCircle, UserPlus, LocateFixed, ScanSearch,
} from 'lucide-react';
import { generateId } from '../utils/storage';
import { newProspect } from '../utils/leads';
import {
  PLACE_STATUSES, STATUS_BY_ID, statusOf, computeProgress, nextMission, zoneBounds, zoneKey,
  fetchOsmPlaces, mergeOsmPlaces, geocode,
} from '../utils/mapPlaces';

// Mappa delle attività della zona (issue #9): chi ha già un sito, chi no, i siti fatti da me,
// con le zone da conquistare revisionando tutte le attività che contengono.
// Dati in settings.map = { places: [...], view: { center, zoom } }

const DEFAULT_VIEW = { center: [42.5, 12.5], zoom: 6 };
const MIN_IMPORT_ZOOM = 14;
const LIST_LIMIT = 150;

const customerLabel = c => c.company && c.name && c.company !== c.name ? `${c.name} · ${c.company}` : (c.name || c.company || 'Senza nome');

const CUSTOMER_STATUS = { prospect: 'Prospect', working: 'In lavorazione', paused: 'Sospeso', completed: 'Completato' };

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const siteHost = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

// Scheda che compare passando il mouse su un puntino (solo dove c'è un mouse)
function hoverCard(p, customer) {
  const st = STATUS_BY_ID[statusOf(p)];
  const rows = [];
  if (p.address) rows.push(`<div>📍 ${esc(p.address)}</div>`);
  if (p.phone) rows.push(`<div>📞 ${esc(p.phone)}</div>`);
  rows.push(p.website ? `<div>🌐 ${esc(siteHost(p.website))}</div>` : '<div class="map-tip-nosite">🌐 Nessun sito registrato</div>');
  if (customer) {
    const cs = CUSTOMER_STATUS[customer.status];
    rows.push(`<div class="map-tip-client">👤 ${esc(customerLabel(customer))}${cs ? ` · ${esc(cs)}` : ''}${customer.archivedAt ? ' · archiviato' : ''}</div>`);
  }
  if (p.note) rows.push(`<div class="map-tip-note">${esc(p.note.length > 90 ? `${p.note.slice(0, 90)}…` : p.note)}</div>`);
  return `<div class="map-tip">
    <div class="map-tip-name">${esc(p.name || 'Senza nome')}</div>
    <div class="map-tip-cat">${esc(p.category || 'Attività')}</div>
    <div class="map-tip-st" style="--chip:${st.color}"><i></i>${esc(st.label)}</div>
    ${rows.join('')}
  </div>`;
}

const canHover = () => typeof window !== 'undefined' && window.matchMedia?.('(hover: hover)').matches;

export default function MapModal({ places = [], view, focusId, customers = [], onChangeMap, onAddCustomer, onOpenCustomer, onClose }) {
  const overlayRef = useRef(null);
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef(null);
  const zonesRef = useRef(null);
  const placesRef = useRef(places);
  const addModeRef = useRef(false);
  const createAtRef = useRef(null);
  const onChangeMapRef = useRef(onChangeMap);

  const [filter, setFilter] = useState(() => new Set(PLACE_STATUSES.map(s => s.id)));
  const [selectedId, setSelectedId] = useState(() => (places.some(p => p.id === focusId) ? focusId : null));
  const [addMode, setAddMode] = useState(false);
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useState(null);
  const [bounds, setBounds] = useState(null);
  const [query, setQuery] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => { placesRef.current = places; }, [places]);
  useEffect(() => { addModeRef.current = addMode; }, [addMode]);
  useEffect(() => { onChangeMapRef.current = onChangeMap; }, [onChangeMap]);

  const progress = useMemo(() => computeProgress(places), [places]);
  const mission = useMemo(() => nextMission(places), [places]);
  const selected = places.find(p => p.id === selectedId) || null;
  const customersById = useMemo(() => Object.fromEntries(customers.map(c => [c.id, c])), [customers]);
  const sortedCustomers = useMemo(() => [...customers].sort((a, b) => customerLabel(a).localeCompare(customerLabel(b), 'it')), [customers]);

  const counts = useMemo(() => {
    const c = Object.fromEntries(PLACE_STATUSES.map(s => [s.id, 0]));
    for (const p of places) c[statusOf(p)] += 1;
    return c;
  }, [places]);

  // Avvisi in alto sulla mappa: spariscono da soli
  const showToast = (text, kind = 'info', action = null) => {
    setToast({ text, kind, action, id: Date.now() });
  };
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), toast.action ? 7000 : toast.kind === 'win' ? 4500 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const changePlaces = fn => onChangeMapRef.current(m => ({ ...m, places: fn(m.places || []) }));

  const updatePlace = (id, patch) => {
    if ('status' in patch) {
      patch = { ...patch, reviewedAt: new Date().toISOString() };
      const before = placesRef.current;
      const target = before.find(p => p.id === id);
      const after = before.map(p => (p.id === id ? { ...p, ...patch } : p));
      const pb = computeProgress(before);
      const pa = computeProgress(after);
      const key = target ? zoneKey(target.lat, target.lng) : null;
      if (key && !pb.zones.get(key)?.conquered && pa.zones.get(key)?.conquered) {
        showToast('🏆 Zona conquistata! +30 punti', 'win');
      } else if (pa.level > pb.level) {
        showToast(`⭐ Livello ${pa.level}: ${pa.title}!`, 'win');
      }
    }
    changePlaces(list => list.map(p => (p.id === id ? { ...p, ...patch } : p)));
  };

  const createAt = latlng => {
    const place = {
      id: generateId(), source: 'manual', name: '', category: 'Attività',
      lat: latlng.lat, lng: latlng.lng, address: '', phone: '', website: '', social: '',
      status: 'todo', customerId: '', note: '', createdAt: new Date().toISOString(),
    };
    changePlaces(list => [...list, place]);
    setAddMode(false);
    setSelectedId(place.id);
    setConfirmDelete(false);
  };
  useEffect(() => { createAtRef.current = createAt; });

  // ---------- Mappa (Leaflet) ----------
  useEffect(() => {
    // Aperta dalla scheda di un cliente: parte centrata sulla sua attività
    const focus = placesRef.current.find(p => p.id === focusId);
    const start = focus ? { center: [focus.lat, focus.lng], zoom: 17 } : view?.center ? view : DEFAULT_VIEW;
    const map = L.map(mapEl.current, { preferCanvas: true, zoomControl: true }).setView(start.center, start.zoom);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(map);
    map.createPane('zones');
    map.getPane('zones').style.zIndex = 350;
    zonesRef.current = L.layerGroup().addTo(map);
    markersRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    let saveTimer = null;
    const onMove = () => {
      setBounds(map.getBounds());
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        const c = map.getCenter();
        onChangeMapRef.current(m => ({ ...m, view: { center: [+c.lat.toFixed(5), +c.lng.toFixed(5)], zoom: map.getZoom() } }));
      }, 800);
    };
    map.on('moveend', onMove);
    map.on('click', e => { if (addModeRef.current) createAtRef.current?.(e.latlng); });
    setBounds(map.getBounds());

    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(mapEl.current);
    const t = setTimeout(() => map.invalidateSize(), 80);
    return () => { clearTimeout(t); clearTimeout(saveTimer); ro.disconnect(); map.remove(); mapRef.current = null; };
    // La vista iniziale serve solo all'apertura
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Zone: verdi e luminose quelle conquistate, velate e tratteggiate quelle ancora da sbloccare
  useEffect(() => {
    const layer = zonesRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const z of progress.zones.values()) {
      const rect = L.rectangle(zoneBounds(z.key), z.conquered
        ? { pane: 'zones', color: '#1F8A5B', weight: 2.5, fillColor: '#2FAE76', fillOpacity: 0.12 }
        // Zone ancora da sbloccare: velate di grigio, come nella nebbia
        : { pane: 'zones', color: '#B7791F', weight: 1.5, dashArray: '6 5', fillColor: '#2B2F2C', fillOpacity: 0.22 });
      rect.bindTooltip(z.conquered
        ? `🏆 Zona conquistata · ${z.total} attività${z.mine ? ` · ${z.mine} tuoi siti` : ''}`
        : `Zona da conquistare: ${z.reviewed} di ${z.total} revisionate`, { sticky: true });
      rect.on('click', e => { if (addModeRef.current) createAtRef.current?.(e.latlng); });
      rect.addTo(layer);
    }
  }, [progress]);

  // Puntini delle attività, colorati per stato
  useEffect(() => {
    const layer = markersRef.current;
    if (!layer) return;
    layer.clearLayers();
    const hover = canHover();
    for (const p of places) {
      const st = statusOf(p);
      if (!filter.has(st)) continue;
      const isSel = p.id === selectedId;
      L.circleMarker([p.lat, p.lng], {
        radius: isSel ? 11 : 7, color: isSel ? '#17201C' : '#fff', weight: isSel ? 3 : 2,
        fillColor: STATUS_BY_ID[st].color, fillOpacity: 1,
      })
        .bindTooltip(hover ? hoverCard(p, customersById[p.customerId]) : esc(p.name || 'Senza nome'), {
          direction: 'top', offset: [0, -8], className: hover ? 'map-tip-wrap' : '',
        })
        .on('click', e => { L.DomEvent.stopPropagation(e); setSelectedId(p.id); setConfirmDelete(false); })
        .addTo(layer);
    }
  }, [places, filter, selectedId, customersById]);

  const flyTo = p => {
    const map = mapRef.current;
    if (map) map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 17), { duration: 0.6 });
  };

  // ---------- Azioni ----------
  const importHere = async () => {
    const map = mapRef.current;
    if (!map || busy) return;
    if (map.getZoom() < MIN_IMPORT_ZOOM) {
      showToast('Avvicinati di più: le attività si cercano un quartiere alla volta.');
      return;
    }
    const b = map.getBounds();
    setBusy('import');
    try {
      const { places: found, capped } = await fetchOsmPlaces({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() }, generateId);
      const { added } = mergeOsmPlaces(placesRef.current, found);
      if (added.length) changePlaces(list => mergeOsmPlaces(list, found).places);
      const withSite = added.filter(p => p.status === 'has').length;
      const text = added.length
        ? `Trovate ${added.length} attività nuove: ${withSite} hanno già un sito, ${added.length - withSite} da revisionare.`
        : found.length ? 'Nessuna attività nuova: quelle di questa zona sono già sulla mappa.' : 'Nessuna attività trovata qui su OpenStreetMap.';
      showToast(capped ? `${text} Zona molto piena: avvicinati e cerca di nuovo per trovare le altre.` : text);
    } catch (err) {
      showToast(err.message || 'Ricerca non riuscita.', 'error');
    } finally {
      setBusy('');
    }
  };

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

  const createProspect = p => {
    const c = newProspect(generateId, {
      name: p.name || 'Nuova attività', company: p.name || '', phone: p.phone || '', website: p.website || '', leadSource: 'Mappa',
    });
    onAddCustomer(c);
    updatePlace(p.id, { customerId: c.id });
    showToast(`${p.name || 'Attività'} aggiunta alla Pipeline come prospect.`);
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

  // Elenco: attività visibili nella mappa, prima quelle da revisionare
  const visible = useMemo(() => {
    const order = { todo: 0, none: 1, has: 2, mine: 3 };
    return places
      .filter(p => filter.has(statusOf(p)) && (!bounds || bounds.contains([p.lat, p.lng])))
      .sort((a, b) => order[statusOf(a)] - order[statusOf(b)] || (a.name || '').localeCompare(b.name || '', 'it'));
  }, [places, filter, bounds]);

  const linked = selected?.customerId ? customersById[selected.customerId] : null;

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
              <div className="map-level-meta">{progress.xp} / {progress.to} punti · <Trophy size={11} /> {progress.conquered}/{progress.zonesTotal} zone</div>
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
            <button className="btn btn-secondary btn-sm" onClick={locateMe} title="La mia posizione" aria-label="La mia posizione"><LocateFixed size={16} /></button>
            <button className={`btn btn-sm ${addMode ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAddMode(v => !v)}>
              <Plus size={16} /> <span>Aggiungi</span>
            </button>
            <button className="btn btn-primary btn-sm" onClick={importHere} disabled={busy === 'import'}>
              {busy === 'import' ? <LoaderCircle size={16} className="map-spin" /> : <ScanSearch size={16} />} <span>{busy === 'import' ? 'Cerco…' : 'Cerca attività qui'}</span>
            </button>
          </div>
          <div className="map-filters">
            {PLACE_STATUSES.map(s => (
              <button key={s.id} className={`map-chip ${filter.has(s.id) ? 'on' : ''}`} onClick={() => toggleFilter(s.id)}
                style={{ '--chip': s.color }} title={s.label}>
                <i /> {s.short} <b>{counts[s.id]}</b>
              </button>
            ))}
          </div>
        </div>

        <div className="map-body">
          <div className={`map-canvas ${addMode ? 'adding' : ''}`}>
            <div ref={mapEl} className="map-leaflet" />
            {addMode && <div className="map-banner">Tocca la mappa dove si trova l'attività</div>}
            {toast && (
              <div key={toast.id} className={`map-toast ${toast.kind}`}>
                {toast.text}
                {toast.action && <button className="map-toast-action" onClick={toast.action.run}>{toast.action.label}</button>}
              </div>
            )}
          </div>

          <div className="map-panel">
            {selected ? (
              <div className="map-detail">
                <button className="map-back" onClick={() => { setSelectedId(null); setConfirmDelete(false); }}>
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

                <div className="map-field-row">
                  {selected.website
                    ? <a className="map-link" href={selected.website} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Apri il sito</a>
                    : <span className="map-nosite">Nessun sito registrato</span>}
                  {selected.social && <a className="map-link" href={selected.social} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Social</a>}
                  {selected.phone && <a className="map-link" href={`tel:${selected.phone.replace(/\s/g, '')}`}><Phone size={14} /> {selected.phone}</a>}
                </div>

                <label className="map-label">Cliente collegato</label>
                {linked ? (
                  <div className="map-linked">
                    <button className="map-link" onClick={() => onOpenCustomer(linked)}><ExternalLink size={14} /> {customerLabel(linked)}</button>
                    <button className="map-unlink" onClick={() => updatePlace(selected.id, { customerId: '' })}>Scollega</button>
                  </div>
                ) : (
                  <div className="map-linked">
                    <select value="" onChange={e => e.target.value && updatePlace(selected.id, { customerId: e.target.value })} aria-label="Collega a un cliente">
                      <option value="">Collega a un cliente…</option>
                      {sortedCustomers.map(c => <option key={c.id} value={c.id}>{customerLabel(c)}</option>)}
                    </select>
                    <button className="btn btn-secondary btn-sm" onClick={() => createProspect(selected)} title="Crea un prospect nella Pipeline">
                      <UserPlus size={15} /> <span>Prospect</span>
                    </button>
                  </div>
                )}

                <label className="map-label">Indirizzo</label>
                <input value={selected.address || ''} onChange={e => updatePlace(selected.id, { address: e.target.value })} placeholder="Via, città" />
                <label className="map-label">Sito web</label>
                <input value={selected.website || ''} onChange={e => updatePlace(selected.id, { website: e.target.value })} placeholder="https://…" />
                <label className="map-label">Telefono</label>
                <input value={selected.phone || ''} onChange={e => updatePlace(selected.id, { phone: e.target.value })} />
                <label className="map-label">Note</label>
                <textarea rows={3} value={selected.note || ''} onChange={e => updatePlace(selected.id, { note: e.target.value })} placeholder="Es. passato il 12/12, parlare con il titolare" />

                <div className="map-detail-foot">
                  <button className="btn btn-secondary btn-sm" onClick={() => flyTo(selected)}><Target size={15} /> Centra</button>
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
                      <li>Avvicinati a un quartiere.</li>
                      <li>Premi <b>Cerca attività qui</b>: arrivano le attività da OpenStreetMap, già divise tra chi ha un sito e chi è da guardare.</li>
                      <li>Revisiona le gialle per conquistare le zone e salire di livello.</li>
                    </ol>
                  </div>
                ) : mission ? (
                  <div className="map-card-note mission">
                    <div><Target size={16} /> <b>Prossima zona da conquistare</b></div>
                    <p>Ti {mission.missing === 1 ? 'manca 1 attività' : `mancano ${mission.missing} attività`} da revisionare ({mission.reviewed} di {mission.total} fatte).</p>
                    <button className="btn btn-secondary btn-sm" onClick={() => mapRef.current?.fitBounds(mission.bounds, { maxZoom: 17 })}>Vai alla zona</button>
                  </div>
                ) : (
                  <div className="map-card-note win"><Trophy size={16} /> <b>Tutte le zone conquistate!</b> Cerca attività in un quartiere nuovo per sbloccarne altre.</div>
                )}

                <div className="map-list-head">In questa vista: {visible.length}</div>
                <div className="map-list">
                  {visible.slice(0, LIST_LIMIT).map(p => {
                    const st = STATUS_BY_ID[statusOf(p)];
                    return (
                      <button key={p.id} className="map-item" onClick={() => { setSelectedId(p.id); setConfirmDelete(false); flyTo(p); }}>
                        <i style={{ background: st.color }} />
                        <span className="map-item-text">
                          <b>{p.name || 'Senza nome'}</b>
                          <small>{[p.category, p.address].filter(Boolean).join(' · ')}</small>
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
        </div>
      </div>

      <style>{`
        .map-overlay { position: fixed; inset: 0; z-index: 1500; display: flex; align-items: center; justify-content: center;
          background: rgba(8,8,24,0.6); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); animation: rmFadeIn .2s ease; }
        .map-card { background: var(--bg-card); border-radius: 24px; width: 96vw; max-width: 1400px; height: 93vh;
          display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 40px 120px rgba(0,0,0,.35); }
        .map-head { display: flex; align-items: center; gap: 16px; padding: 14px 20px; border-bottom: 1px solid var(--border-light);
          background: linear-gradient(135deg, rgba(31,138,91,.07), transparent 60%); flex-shrink: 0; }
        .map-title { flex: 1; min-width: 0; }
        .map-kicker { font-size: .66rem; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #1F8A5B; }
        .map-title h2 { margin: 2px 0 0; font-size: 1.4rem; font-weight: 800; color: var(--text-primary); }
        .map-level { display: flex; align-items: center; gap: 10px; padding: 6px 12px 6px 6px; border-radius: 14px; background: var(--bg-input); min-width: 0; }
        .map-level-badge { width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center; font-weight: 800; font-size: .85rem;
          color: #fff; background: linear-gradient(135deg, #2FAE76, #1F6B4F); box-shadow: 0 4px 12px rgba(31,138,91,.35); flex-shrink: 0; }
        .map-level-info { min-width: 150px; }
        .map-level-title { font-weight: 700; font-size: .85rem; color: var(--text-primary); white-space: nowrap; }
        .map-level-bar { height: 6px; border-radius: 99px; background: var(--border); margin: 4px 0 3px; overflow: hidden; }
        .map-level-bar span { display: block; height: 100%; background: linear-gradient(90deg, #E3A93C, #2FAE76); border-radius: 99px; transition: width .4s; }
        .map-level-meta { font-size: .7rem; color: var(--text-secondary); display: flex; align-items: center; gap: 3px; white-space: nowrap; }
        .map-close { width: 38px; height: 38px; border-radius: 50%; border: none; background: var(--bg-input); color: var(--text-primary);
          display: grid; place-items: center; cursor: pointer; flex-shrink: 0; }
        .map-close:hover { background: var(--bg-hover); }

        .map-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; padding: 10px 20px; border-bottom: 1px solid var(--border-light); flex-shrink: 0; }
        .map-search { display: flex; align-items: center; gap: 8px; flex: 1 1 240px; max-width: 360px; height: 36px; padding: 0 12px;
          border-radius: 10px; background: var(--bg-input); color: var(--text-secondary); }
        .map-search input { flex: 1; min-width: 0; border: none; background: none; outline: none; font: inherit; font-size: .9rem; color: var(--text-primary); }
        .map-actions { display: flex; gap: 6px; }
        .map-actions .btn { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
        .map-filters { display: flex; gap: 6px; flex-wrap: wrap; margin-left: auto; }
        .map-chip { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border-radius: 99px; cursor: pointer;
          border: 1px solid var(--border); background: var(--bg-card); color: var(--text-secondary); font: inherit; font-size: .78rem; opacity: .55; }
        .map-chip.on { opacity: 1; color: var(--text-primary); border-color: var(--chip); background: color-mix(in srgb, var(--chip) 10%, white); }
        .map-chip i, .map-status i { width: 10px; height: 10px; border-radius: 50%; background: var(--chip); flex-shrink: 0; }
        .map-chip b { font-weight: 700; }

        .map-body { flex: 1; display: flex; min-height: 0; }
        .map-canvas { flex: 1; position: relative; z-index: 0; min-width: 0; }
        .map-leaflet { position: absolute; inset: 0; background: #e8e6de; }
        .map-canvas .leaflet-tile-pane { filter: saturate(.8); }
        .map-canvas.adding .leaflet-container { cursor: crosshair; }
        .map-banner, .map-toast { position: absolute; left: 50%; transform: translateX(-50%); z-index: 1000; padding: 8px 14px; border-radius: 12px;
          font-size: .85rem; font-weight: 600; box-shadow: var(--shadow-md); max-width: calc(100% - 24px); text-align: center; }
        .map-banner { top: 12px; background: var(--primary); color: #fff; }
        .map-toast { bottom: 18px; background: #17201C; color: #fff; animation: mapToastIn .25s var(--ease-out); }
        .map-toast.error { background: var(--danger); }
        .map-toast-action { margin-left: 12px; padding: 4px 10px; border: none; border-radius: 8px; background: rgba(255,255,255,.18);
          color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
        .map-toast-action:hover { background: rgba(255,255,255,.3); }
        .leaflet-tooltip.map-tip-wrap { padding: 0; border: none; border-radius: 12px; box-shadow: 0 10px 30px rgba(23,32,28,.22); }
        .map-tip { padding: 10px 12px; min-width: 190px; max-width: 260px; white-space: normal; font-family: var(--font); font-size: .78rem;
          color: var(--text-secondary); line-height: 1.45; }
        .map-tip-name { font-size: .92rem; font-weight: 700; color: var(--text-primary); }
        .map-tip-cat { font-size: .72rem; margin-bottom: 6px; }
        .map-tip-st { display: inline-flex; align-items: center; gap: 6px; padding: 2px 8px; border-radius: 99px; margin-bottom: 6px;
          font-weight: 700; font-size: .72rem; color: var(--text-primary); background: color-mix(in srgb, var(--chip) 14%, white); }
        .map-tip-st i { width: 8px; height: 8px; border-radius: 50%; background: var(--chip); }
        .map-tip-nosite { color: #2F6FA8; font-weight: 600; }
        .map-tip-client { color: var(--primary); font-weight: 600; }
        .map-tip-note { margin-top: 4px; padding-top: 4px; border-top: 1px solid var(--border-light); font-style: italic; }
        .map-toast.win { background: linear-gradient(135deg, #2FAE76, #1F6B4F); font-size: 1rem; padding: 12px 18px; }
        @keyframes mapToastIn { from { opacity: 0; transform: translate(-50%, 10px); } to { opacity: 1; transform: translate(-50%, 0); } }

        .map-panel { width: 340px; flex-shrink: 0; border-left: 1px solid var(--border-light); overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
        .map-card-note { padding: 12px 14px; border-radius: 14px; background: var(--bg-input); font-size: .85rem; color: var(--text-secondary); line-height: 1.45; }
        .map-card-note b { color: var(--text-primary); }
        .map-card-note ol { margin: 6px 0 0; padding-left: 18px; }
        .map-card-note p { margin: 6px 0 8px; }
        .map-card-note.mission > div:first-child, .map-card-note.win { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .map-card-note.mission { background: rgba(227,169,60,.12); }
        .map-card-note.win { background: rgba(31,138,91,.1); }
        .map-list-head { font-size: .72rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--text-tertiary); }
        .map-list { display: flex; flex-direction: column; gap: 2px; }
        .map-item { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px; border: none; border-radius: 10px; background: none;
          text-align: left; cursor: pointer; font: inherit; color: var(--text-primary); }
        .map-item:hover { background: var(--bg-hover); }
        .map-item > i { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
        .map-item-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
        .map-item-text b { font-size: .88rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .map-item-text small { font-size: .74rem; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .map-item-st { font-size: .7rem; font-weight: 700; white-space: nowrap; }
        .map-more { font-size: .8rem; color: var(--text-tertiary); padding: 8px; }

        .map-detail { display: flex; flex-direction: column; gap: 8px; }
        .map-back { align-self: flex-start; display: inline-flex; align-items: center; gap: 2px; border: none; background: none; padding: 2px 0;
          color: var(--text-secondary); font: inherit; font-size: .82rem; cursor: pointer; }
        .map-detail input, .map-detail textarea, .map-detail select { width: 100%; box-sizing: border-box; border: 1px solid var(--border); border-radius: 10px;
          background: var(--bg-input); padding: 8px 10px; font: inherit; font-size: .88rem; color: var(--text-primary); }
        .map-detail textarea { resize: vertical; }
        .map-detail .map-name { font-size: 1.1rem; font-weight: 700; background: none; border-color: transparent; padding: 4px 6px; margin-left: -6px; }
        .map-detail .map-name:focus { border-color: var(--border); background: var(--bg-input); }
        .map-sub { font-size: .78rem; color: var(--text-secondary); margin-top: -6px; }
        .map-status-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
        .map-status { display: flex; align-items: center; gap: 8px; padding: 9px 10px; border-radius: 10px; border: 1.5px solid var(--border);
          background: var(--bg-card); font: inherit; font-size: .82rem; font-weight: 600; color: var(--text-secondary); cursor: pointer; text-align: left; }
        .map-status.on { border-color: var(--chip); color: var(--text-primary); background: color-mix(in srgb, var(--chip) 12%, white); }
        .map-field-row { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: .84rem; }
        .map-link { display: inline-flex; align-items: center; gap: 5px; color: var(--primary); font-weight: 600; text-decoration: none;
          border: none; background: none; padding: 0; font: inherit; font-size: .84rem; cursor: pointer; text-align: left; }
        .map-nosite { color: #2F6FA8; font-weight: 600; }
        .map-label { font-size: .72rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--text-tertiary); margin-top: 4px; }
        .map-linked { display: flex; gap: 6px; align-items: center; }
        .map-linked select { flex: 1; min-width: 0; }
        .map-linked .btn { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
        .map-unlink { border: none; background: none; color: var(--text-tertiary); font: inherit; font-size: .8rem; cursor: pointer; margin-left: auto; }
        .map-detail-foot { display: flex; gap: 6px; margin-top: 6px; }
        .map-detail-foot .btn { display: inline-flex; align-items: center; gap: 5px; }
        .map-danger { background: var(--danger); color: #fff; }
        .map-spin { animation: mapSpin 1s linear infinite; }
        @keyframes mapSpin { to { transform: rotate(360deg); } }

        @media (max-width: 900px) {
          .map-panel { width: 290px; }
          .map-filters { margin-left: 0; }
        }
        @media (max-width: 600px) {
          .map-head { padding: 8px 12px; gap: 8px; }
          .map-kicker { display: none; }
          .map-title h2 { font-size: 1.1rem; margin: 0; }
          .map-level { padding: 4px 8px 4px 4px; gap: 6px; border-radius: 12px; }
          .map-level-badge { width: 32px; height: 32px; border-radius: 9px; font-size: .72rem; }
          .map-level-info { min-width: 0; width: 112px; }
          .map-level-title { font-size: .72rem; overflow: hidden; text-overflow: ellipsis; }
          .map-level-meta { font-size: .62rem; }
          .map-close { width: 34px; height: 34px; }
          .map-tools { padding: 8px 10px; gap: 6px; }
          .map-search { flex: 1 1 100%; max-width: none; height: 36px; }
          .map-search input { font-size: 16px; }
          .map-actions { width: 100%; }
          .map-actions .btn:last-child { flex: 1; justify-content: center; }
          .map-filters { width: 100%; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
          .map-filters::-webkit-scrollbar { display: none; }
          .map-chip { flex-shrink: 0; height: 28px; font-size: .74rem; }
          .map-body { flex-direction: column; }
          .map-canvas { flex: 1 1 55%; min-height: 220px; }
          .map-panel { width: auto; flex: 0 1 45%; border-left: none; border-top: 1px solid var(--border-light); padding: 10px 12px calc(10px + env(safe-area-inset-bottom)); }
          .map-detail input, .map-detail textarea, .map-detail select { font-size: 16px; }
          .map-toast { bottom: 10px; font-size: .8rem; }
        }
      `}</style>
    </div>
  );
}
