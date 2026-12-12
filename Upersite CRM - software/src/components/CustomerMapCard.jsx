import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin } from 'lucide-react';
import { STATUS_BY_ID, statusOf } from '../utils/mapPlaces';

// Piccola mappa in fondo alla scheda "Informazioni" del cliente:
// mostra dove si trova l'attività collegata dalla Mappa attività.

export default function CustomerMapCard({ places, onOpenMap }) {
  const el = useRef(null);
  const first = places[0];

  useEffect(() => {
    if (!el.current || !places.length) return undefined;
    const map = L.map(el.current, {
      preferCanvas: true, zoomControl: false, attributionControl: true,
      scrollWheelZoom: false, dragging: !L.Browser.mobile, doubleClickZoom: true,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(map);
    for (const p of places) {
      L.circleMarker([p.lat, p.lng], {
        radius: 9, color: '#fff', weight: 3, fillColor: STATUS_BY_ID[statusOf(p)].color, fillOpacity: 1,
      }).addTo(map);
    }
    if (places.length === 1) map.setView([places[0].lat, places[0].lng], 16);
    else map.fitBounds(places.map(p => [p.lat, p.lng]), { padding: [30, 30], maxZoom: 16 });
    const t = setTimeout(() => map.invalidateSize(), 80);
    return () => { clearTimeout(t); map.remove(); };
  }, [places]);

  if (!first) return null;

  return (
    <div className="cmap">
      <div className="cmap-head">
        <div className="cmap-title"><MapPin size={15} /> Posizione</div>
        <div className="cmap-addr">
          {places.length === 1 ? (first.address || first.name || 'Attività sulla mappa') : `${places.length} attività collegate`}
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenMap?.(first.id)}>Apri nella mappa</button>
      </div>
      <div ref={el} className="cmap-map" />
      <style>{`
        .cmap { margin-top: 20px; border: 1px solid var(--border-light); border-radius: 14px; overflow: hidden; background: var(--bg-card); }
        .cmap-head { display: flex; align-items: center; gap: 10px; padding: 10px 12px; flex-wrap: wrap; }
        .cmap-title { display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: .85rem; color: var(--text-primary); }
        .cmap-addr { flex: 1; min-width: 0; font-size: .82rem; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .cmap-map { height: 180px; position: relative; z-index: 0; background: #e8e6de; }
        .cmap-map .leaflet-tile-pane { filter: saturate(.8); }
        @media (max-width: 600px) {
          .cmap { margin-top: 14px; }
          .cmap-map { height: 150px; }
        }
      `}</style>
    </div>
  );
}
