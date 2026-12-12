import { useEffect, useState } from 'react';
import { X, ExternalLink, RotateCw, LoaderCircle, ShieldAlert } from 'lucide-react';

// Finestra grande sopra il CRM che apre un collegamento al suo interno (sito, Google Maps, Street View),
// così non si esce dal CRM. Alcuni siti non si lasciano aprire dentro altre pagine: lo decide il sito,
// e in quel caso si offre di aprirlo in una nuova finestra.
// link = { url, title, embedUrl? } — con embedUrl (Google Maps, Street View) si apre quello, senza controlli.

const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

const REASONS = {
  blocked: 'Questo sito non si lascia aprire dentro altre pagine: è una scelta del sito, non del CRM.',
  mixed: 'Questo sito non usa una connessione sicura (http) e il browser non lo mostra dentro il CRM.',
  unreachable: 'Il sito non risponde in questo momento.',
  error: 'Il sito ha risposto con un errore.',
  local: 'Questo indirizzo non si può aprire da qui.',
};

export default function LinkFrame({ link, onClose }) {
  const [check, setCheck] = useState(() => (link.embedUrl ? { embeddable: true, src: link.embedUrl } : null));
  const [loaded, setLoaded] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Prima si chiede al server se il sito si lascia mostrare qui dentro
  useEffect(() => {
    if (link.embedUrl) return undefined;
    const ctrl = new AbortController();
    fetch(`/api/map/frame-check?url=${encodeURIComponent(link.url)}`, { signal: ctrl.signal, headers: { Accept: 'application/json' } })
      .then(r => (r.ok ? r.json() : { embeddable: false, reason: 'unreachable' }))
      .then(data => {
        const src = data.finalUrl || link.url;
        if (data.embeddable && window.location.protocol === 'https:' && src.startsWith('http:')) {
          setCheck({ embeddable: false, reason: 'mixed' });
        } else {
          setCheck({ ...data, src });
        }
      })
      .catch(err => { if (err.name !== 'AbortError') setCheck({ embeddable: false, reason: 'unreachable' }); });
    return () => ctrl.abort();
  }, [link]);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const openOutside = () => { window.open(link.url, '_blank', 'noopener,noreferrer'); };

  return (
    <div className="lf-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="lf-card" role="dialog" aria-label={link.title || hostOf(link.url)}>
        <div className="lf-head">
          <div className="lf-title">
            <b>{link.title || hostOf(link.url)}</b>
            <small>{link.hint || hostOf(link.url)}</small>
          </div>
          {check?.embeddable && (
            <button className="lf-btn" onClick={() => { setLoaded(false); setReloadKey(k => k + 1); }} title="Ricarica" aria-label="Ricarica"><RotateCw size={16} /></button>
          )}
          <button className="lf-btn wide" onClick={openOutside} title="Apri in una nuova finestra del browser">
            <ExternalLink size={16} /> <span className="phone-hide">Apri fuori</span>
          </button>
          <button className="lf-btn" onClick={onClose} title="Chiudi (Esc)" aria-label="Chiudi"><X size={18} /></button>
        </div>
        <div className="lf-body">
          {!check && <div className="lf-state"><LoaderCircle size={26} className="lf-spin" /> Apro {hostOf(link.url)}…</div>}
          {check && !check.embeddable && (
            <div className="lf-state">
              <ShieldAlert size={30} />
              <p>{REASONS[check.reason] || REASONS.blocked}</p>
              <button className="btn btn-primary" onClick={openOutside}><ExternalLink size={16} /> Apri in una nuova finestra</button>
            </div>
          )}
          {check?.embeddable && (
            <>
              {!loaded && <div className="lf-state lf-loading"><LoaderCircle size={26} className="lf-spin" /></div>}
              <iframe
                key={reloadKey}
                src={check.src}
                title={link.title || hostOf(link.url)}
                onLoad={() => setLoaded(true)}
                referrerPolicy="no-referrer"
                allow="fullscreen; geolocation; clipboard-write"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
              />
            </>
          )}
        </div>
      </div>

      <style>{`
        .lf-overlay { position: fixed; inset: 0; z-index: 2000; display: flex; align-items: center; justify-content: center;
          background: rgba(8,8,24,.55); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); animation: rmFadeIn .18s ease; }
        .lf-card { width: 96vw; max-width: 1500px; height: 93vh; background: var(--bg-card); border-radius: 22px; overflow: hidden;
          display: flex; flex-direction: column; box-shadow: 0 40px 120px rgba(0,0,0,.4); }
        .lf-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px 10px 18px; border-bottom: 1px solid var(--border-light); flex-shrink: 0; }
        .lf-title { flex: 1; min-width: 0; display: flex; flex-direction: column; }
        .lf-title b { font-size: .95rem; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .lf-title small { font-size: .74rem; color: var(--text-tertiary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .lf-btn { height: 36px; min-width: 36px; padding: 0 10px; border: none; border-radius: 10px; background: var(--bg-input); color: var(--text-primary);
          display: inline-flex; align-items: center; justify-content: center; gap: 6px; font: inherit; font-size: .84rem; font-weight: 600; cursor: pointer; }
        .lf-btn:hover { background: var(--bg-hover); }
        .lf-body { position: relative; flex: 1; min-height: 0; background: #fff; }
        .lf-body iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: none; }
        .lf-state { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
          padding: 24px; text-align: center; color: var(--text-secondary); background: var(--bg-card); font-size: .95rem; }
        .lf-state p { max-width: 420px; margin: 0; line-height: 1.5; }
        .lf-state .btn { display: inline-flex; align-items: center; gap: 8px; }
        .lf-loading { background: transparent; pointer-events: none; }
        .lf-spin { animation: lfSpin 1s linear infinite; }
        @keyframes lfSpin { to { transform: rotate(360deg); } }
        @media (max-width: 600px) {
          .lf-card { width: 100vw; height: 100%; max-height: none; border-radius: 0; padding-bottom: env(safe-area-inset-bottom); }
          .lf-head { padding: calc(8px + env(safe-area-inset-top)) 10px 8px 14px; }
        }
      `}</style>
    </div>
  );
}
