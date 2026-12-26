import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Eye, LoaderCircle, Pencil, Globe } from 'lucide-react';
import LinkFrame from './LinkFrame';
import { checkLink, hostOf } from '../utils/linkCheck';

const WIDTH = 340;
const PAGE = 1280;
const NOTES = {
  blocked: 'Questo sito non si lascia mostrare qui',
  mixed: 'Sito senza connessione sicura',
  unreachable: 'Il sito non risponde',
  error: 'Il sito ha risposto con un errore',
  local: 'Indirizzo non raggiungibile da qui',
};

export default function LinkPreview({ link, onClose, onEdit, onEnter, onLeave, onFull }) {
  const { href, rect } = link;
  const cardRef = useRef(null);
  const [check, setCheck] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [imageOk, setImageOk] = useState(true);
  const [full, setFull] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    checkLink(href, ctrl.signal).then(data => { if (!ctrl.signal.aborted) setCheck(data); }).catch(() => {});
    return () => ctrl.abort();
  }, [href]);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const height = window.visualViewport?.height || window.innerHeight;
    const width = Math.min(WIDTH, window.innerWidth - 20);
    const below = rect.bottom + 8 + card.offsetHeight <= height - 8;
    const top = below ? rect.bottom + 8 : Math.max(8, rect.top - 8 - card.offsetHeight);
    card.style.top = `${top}px`;
    card.style.left = `${Math.max(10, Math.min(rect.left, window.innerWidth - width - 10))}px`;
  }, [rect, check]);

  useEffect(() => {
    if (full) return undefined;
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    const onDown = e => { if (!cardRef.current?.contains(e.target)) onClose(); };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [full, onClose]);

  const stop = e => e.stopPropagation();
  const hold = e => { e.stopPropagation(); if (!full) e.preventDefault(); };
  const openFull = () => { onFull?.(); setFull(true); };
  const image = check && !check.embeddable && imageOk && /^https:/i.test(check.image || '') ? check.image : '';

  return createPortal(
    <div className="lp-root" onClick={stop} onMouseDown={hold} onPointerDown={stop} onTouchStart={stop}>
      {full ? <LinkFrame link={{ url: href, title: check?.title || hostOf(href), hint: hostOf(href) }} onClose={onClose} /> : (
        <div ref={cardRef} className="lp-card" role="dialog" aria-label={`Anteprima di ${hostOf(href)}`}
          onMouseEnter={onEnter} onMouseLeave={onLeave}>
          <div className={`lp-view ${check?.embeddable ? 'on' : ''}`} onClick={check?.embeddable ? openFull : undefined}>
            {check?.embeddable && (
              <iframe src={check.src} title={`Anteprima di ${hostOf(href)}`} tabIndex={-1} onLoad={() => setLoaded(true)}
                referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin" />
            )}
            {(!check || (check.embeddable && !loaded)) && <span className="lp-state"><LoaderCircle size={20} className="lp-spin" /></span>}
            {image && <img src={image} alt="" referrerPolicy="no-referrer" onError={() => setImageOk(false)} />}
            {check && !check.embeddable && !image && <span className="lp-state"><Globe size={22} />{NOTES[check.reason] || NOTES.blocked}</span>}
          </div>
          <div className="lp-text">
            <b>{check?.title || hostOf(href)}</b>
            {check?.description && <p>{check.description}</p>}
            <small>{hostOf(href)}</small>
          </div>
          <div className="lp-actions">
            {check?.embeddable && <button type="button" className="lp-main" onClick={openFull}><Eye size={15} /> Guarda la pagina</button>}
            <button type="button" onClick={() => { window.open(href, '_blank', 'noopener,noreferrer'); onClose(); }}><ExternalLink size={15} /> Apri fuori</button>
            {onEdit && <button type="button" onClick={onEdit}><Pencil size={15} /> Modifica</button>}
          </div>
        </div>
      )}
      <style>{`
        .lp-root { position: relative; z-index: 10050; }
        .lp-card { position: fixed; width: ${WIDTH}px; max-width: calc(100vw - 20px); box-sizing: border-box; background: var(--bg-card);
          border: 1px solid var(--border-light); border-radius: 14px; box-shadow: var(--shadow-lg); overflow: hidden; font-family: var(--font); }
        .lp-view { position: relative; display: block; width: 100%; height: 190px; padding: 0; border: none; border-bottom: 1px solid var(--border-light);
          background: var(--bg-input); overflow: hidden; }
        .lp-view.on { cursor: pointer; }
        .lp-view iframe { position: absolute; top: 0; left: 0; width: ${PAGE}px; height: ${Math.ceil(190 / (WIDTH / PAGE))}px; border: none; background: #fff;
          transform: scale(${WIDTH / PAGE}); transform-origin: 0 0; pointer-events: none; }
        .lp-view img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .lp-state { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
          padding: 0 20px; text-align: center; font-family: var(--font); font-size: .82rem; color: var(--text-secondary); background: var(--bg-input); }
        .lp-text { padding: 10px 14px 0; }
        .lp-text b { display: block; font-size: .92rem; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .lp-text p { margin: 3px 0 0; font-size: .8rem; line-height: 1.4; color: var(--text-secondary); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        .lp-text small { font-size: .74rem; color: var(--text-tertiary); }
        .lp-actions { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 14px 12px; }
        .lp-actions button { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 11px; border: none; border-radius: 9px;
          background: var(--bg-input); color: var(--text-primary); font: inherit; font-size: .8rem; font-weight: 600; cursor: pointer; }
        .lp-actions button:hover { background: var(--bg-hover); }
        .lp-actions .lp-main { background: var(--primary); color: #fff; }
        .lp-actions .lp-main:hover { background: var(--primary); filter: brightness(1.06); }
        .lp-spin { animation: lpSpin 1s linear infinite; }
        @keyframes lpSpin { to { transform: rotate(360deg); } }
      `}</style>
    </div>, document.body);
}
