import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Download, FileText, X } from 'lucide-react';
import { sanitizeHtml } from '../utils/sanitizeHtml';
import { VIEW_FILES_EVENT, viewKind } from '../utils/fileViewer';

// Foto e documenti in sovraimpressione: si apre da qualunque schermata con viewFiles() (utils/fileViewer.js).

const MAX_ROWS = 500;
const MAX_COLUMNS = 40;
const MAX_TEXT = 500000;

// I browser dei telefoni Android non mostrano i PDF dentro una pagina
const canShowPdf = () => navigator.pdfViewerEnabled !== false;

async function blobOf(file) {
    if (!file.url && !file.data.startsWith('data:')) return new Blob([file.data]); // testo salvato così com'è
    const response = await fetch(file.url || file.data).catch(() => null);
    if (!response) throw new Error('Il server del CRM non risponde.');
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'File non trovato.');
    return response.blob();
}

// Contenuto da mostrare: { src } per PDF e video, { text }, { html } oppure { sheets }
async function prepare(file, kind) {
    const blob = await blobOf(file);
    if (kind === 'text') return { text: (await blob.text()).slice(0, MAX_TEXT) };
    if (kind === 'docx') {
        const { default: mammoth } = await import('mammoth/mammoth.browser');
        const { value } = await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
        // mammoth non ripulisce il documento (link javascript: ecc.): il file può arrivare da un cliente
        return { html: sanitizeHtml(value || '') };
    }
    if (kind === 'sheet') {
        const XLSX = await import('xlsx');
        const book = XLSX.read(await blob.arrayBuffer(), { type: 'array' });
        return {
            sheets: book.SheetNames.slice(0, 20).map(name => {
                const rows = XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, raw: false });
                return { name, rows: rows.slice(0, MAX_ROWS).map(r => Array.from(r.slice(0, MAX_COLUMNS), c => c ?? '')), cut: rows.length > MAX_ROWS || rows.some(r => r.length > MAX_COLUMNS) };
            }),
        };
    }
    // Il tipo lo decide il CRM, mai il file: niente pagine HTML travestite da PDF
    return { src: URL.createObjectURL(new Blob([blob], { type: kind === 'pdf' ? 'application/pdf' : blob.type })) };
}

function Sheets({ sheets }) {
    const [active, setActive] = useState(0);
    const { rows, cut } = sheets[active] || { rows: [] };
    return (
        <div className="fv-paper fv-sheet">
            {sheets.length > 1 && (
                <div className="fv-tabs">
                    {sheets.map((s, i) => <button key={s.name} type="button" className={i === active ? 'on' : ''} aria-pressed={i === active} onClick={() => setActive(i)}>{s.name}</button>)}
                </div>
            )}
            <div className="fv-scroll">
                <table><tbody>{rows.map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c}>{String(cell)}</td>)}</tr>)}</tbody></table>
                {!rows.length && <p>Foglio vuoto.</p>}
            </div>
            {cut && <p className="fv-cut">Qui vedi le prime {MAX_ROWS} righe: per il resto scarica il file.</p>}
        </div>
    );
}

function Content({ file, kind }) {
    const [ready, setReady] = useState(null);
    const [error, setError] = useState('');
    const [zoom, setZoom] = useState(false);
    const direct = kind === 'image' || !kind || (kind === 'pdf' && !canShowPdf());

    useEffect(() => {
        if (direct) return undefined;
        let alive = true;
        let src = '';
        prepare(file, kind).then(content => {
            src = content.src || '';
            if (alive) setReady(content);
            else if (src) URL.revokeObjectURL(src);
        }, e => { if (alive) setError(e.message || 'Non riesco ad aprire questo file.'); });
        return () => { alive = false; if (src) URL.revokeObjectURL(src); };
    }, [file, kind, direct]);

    if (error) return <div className="fv-message"><FileText size={34} aria-hidden="true" /><p>{error}</p></div>;
    if (kind === 'image') {
        return (
            <div className={`fv-image${zoom ? ' zoom' : ''}`}>
                <img src={file.url || file.data} alt={file.name} draggable={false} onClick={() => setZoom(z => !z)} onError={() => setError('Non riesco ad aprire questa foto.')} />
            </div>
        );
    }
    if (direct) {
        return (
            <div className="fv-message">
                <FileText size={34} aria-hidden="true" />
                <p>{kind === 'pdf' ? 'Questo telefono non mostra i PDF dentro le pagine.' : 'Questo tipo di file si può solo scaricare.'}</p>
                {kind === 'pdf' && file.url && <a className="btn btn-primary" href={file.url} target="_blank" rel="noopener noreferrer">Apri il PDF</a>}
            </div>
        );
    }
    if (!ready) return <div className="fv-message" role="status"><p>Apro il file…</p></div>;
    if (kind === 'pdf') return <iframe className="fv-pdf" src={ready.src} title={file.name} />;
    if (kind === 'video') return <video className="fv-video" src={ready.src} controls playsInline />;
    if (kind === 'audio') return <audio src={ready.src} controls />;
    if (kind === 'text') return <pre className="fv-paper fv-scroll">{ready.text || 'File vuoto.'}</pre>;
    if (kind === 'sheet') return <Sheets sheets={ready.sheets} />;
    // Link di un documento: mai nella finestra del CRM
    const onLink = e => {
        const link = e.target.closest?.('a[href]');
        if (!link || link.getAttribute('href').startsWith('#')) return;
        e.preventDefault();
        if (/^https?:\/\//i.test(link.href)) window.open(link.href, '_blank', 'noopener,noreferrer');
    };
    return <div className="fv-paper fv-scroll fv-doc" onClick={onLink} dangerouslySetInnerHTML={{ __html: ready.html || '<p>Documento vuoto.</p>' }} />;
}

export default function FileViewer() {
    const [view, setView] = useState(null); // { files, index }
    const box = useRef(null);
    const swipe = useRef(null);
    const files = view?.files;
    const many = files?.length > 1;
    const close = () => setView(null);
    const step = useCallback(by => setView(v => v && ({ ...v, index: (v.index + by + v.files.length) % v.files.length })), []);

    useEffect(() => {
        const open = e => setView(e.detail);
        window.addEventListener(VIEW_FILES_EVENT, open);
        return () => window.removeEventListener(VIEW_FILES_EVENT, open);
    }, []);

    // Esc e frecce valgono solo per il file aperto, non per la finestra che c'è sotto
    const isOpen = !!view;
    useEffect(() => {
        if (!isOpen) return undefined;
        const before = document.activeElement;
        box.current?.focus();
        const onKey = e => {
            if (e.key === 'Escape') setView(null);
            else if (e.key === 'ArrowLeft') step(-1);
            else if (e.key === 'ArrowRight') step(1);
            else return;
            e.preventDefault();
            e.stopImmediatePropagation();
        };
        window.addEventListener('keydown', onKey, true);
        return () => { window.removeEventListener('keydown', onKey, true); before?.focus?.(); };
    }, [isOpen, step]);

    if (!view) return null;
    const file = files[view.index];
    const kind = viewKind(file);
    const onEnd = e => {
        const start = swipe.current;
        swipe.current = null;
        if (!start || !many || kind !== 'image' || e.target.closest('.zoom')) return;
        const dx = e.changedTouches[0].clientX - start.x;
        if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(e.changedTouches[0].clientY - start.y)) step(dx > 0 ? -1 : 1);
    };
    return createPortal(
        <div className="fv" role="dialog" aria-modal="true" aria-label={file.name} tabIndex={-1} ref={box} onClick={e => e.stopPropagation()}>
            <style>{CSS}</style>
            <header>
                <b title={file.name}>{file.name}</b>
                {many && <span>{view.index + 1} di {files.length}</span>}
                <a href={file.downloadUrl || file.url || (file.data.startsWith('data:') ? file.data : `data:text/plain;charset=utf-8,${encodeURIComponent(file.data)}`)} download={file.name} aria-label="Scarica" title="Scarica"><Download size={19} /></a>
                <button type="button" onClick={close} aria-label="Chiudi" title="Chiudi"><X size={21} /></button>
            </header>
            <div className="fv-body" onClick={e => { if (e.target === e.currentTarget || e.target.classList.contains('fv-image')) close(); }}
                onTouchStart={e => { swipe.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }} onTouchEnd={onEnd}>
                <Content key={`${view.index}-${file.url || file.name}`} file={file} kind={kind} />
                {many && <button type="button" className="fv-step prev" onClick={() => step(-1)} aria-label="Precedente"><ChevronLeft size={26} /></button>}
                {many && <button type="button" className="fv-step next" onClick={() => step(1)} aria-label="Successivo"><ChevronRight size={26} /></button>}
            </div>
        </div>, document.body);
}

const CSS = `
.fv { position: fixed; inset: 0; z-index: 9999; display: flex; flex-direction: column; background: rgba(14, 18, 16, .88); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); color: #fff; outline: none; animation: fv-in .16s ease-out; }
@keyframes fv-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .fv { animation: none; } }
.fv header { display: flex; align-items: center; gap: 6px; flex-shrink: 0; padding: calc(10px + env(safe-area-inset-top)) 14px 10px 20px; }
.fv header b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .95rem; font-weight: 600; }
.fv header span { margin-right: 8px; font-size: .82rem; opacity: .75; font-variant-numeric: tabular-nums; white-space: nowrap; }
.fv header a, .fv header button, .fv-step { display: grid; place-items: center; width: 40px; height: 40px; flex-shrink: 0; border: none; border-radius: 50%; background: none; color: #fff; cursor: pointer; }
.fv header a:hover, .fv header button:hover { background: rgba(255, 255, 255, .16); }
.fv a:focus-visible, .fv button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.fv-body { position: relative; flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 4px 20px calc(20px + env(safe-area-inset-bottom)); }
.fv-image { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
.fv-image img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 6px; cursor: zoom-in; background: repeating-conic-gradient(#fff 0 25%, #f1f2f1 0 50%) 0 0 / 18px 18px; }
.fv-image.zoom { display: block; overflow: auto; }
.fv-image.zoom img { display: block; width: max(200%, 100%); max-width: none; max-height: none; margin: auto; cursor: zoom-out; }
.fv-pdf { width: 100%; max-width: 1100px; height: 100%; border: none; border-radius: 10px; background: #fff; }
.fv-video { max-width: 100%; max-height: 100%; border-radius: 10px; }
.fv-paper { width: 100%; max-width: 860px; height: 100%; margin: 0; border-radius: 10px; background: #fff; color: #1d211f; text-align: left; }
pre.fv-paper { padding: 28px 32px; font: 14px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
.fv-scroll { overflow: auto; overscroll-behavior: contain; }
.fv-doc { padding: 40px 48px; font-size: .95rem; line-height: 1.6; overflow-wrap: anywhere; }
.fv-doc img { max-width: 100%; height: auto; }
.fv-doc table { border-collapse: collapse; }
.fv-doc td, .fv-doc th { border: 1px solid #d9dedb; padding: 5px 8px; vertical-align: top; }
.fv-doc a { color: #1F6B4F; }
.fv-sheet { max-width: 1200px; display: flex; flex-direction: column; overflow: hidden; }
.fv-sheet .fv-scroll { flex: 1; min-height: 0; }
.fv-sheet table { border-collapse: collapse; font-size: .84rem; font-variant-numeric: tabular-nums; }
.fv-sheet td { min-width: 70px; max-width: 360px; padding: 6px 10px; border: 1px solid #e2e6e4; vertical-align: top; white-space: pre-wrap; }
.fv-sheet p { margin: 0; padding: 14px 16px; }
.fv-sheet .fv-cut { border-top: 1px solid #e2e6e4; font-size: .78rem; color: #5a625e; }
.fv-tabs { display: flex; gap: 4px; flex-shrink: 0; overflow-x: auto; padding: 8px; border-bottom: 1px solid #e2e6e4; }
.fv-tabs button { padding: 6px 12px; border: none; border-radius: 8px; background: none; color: #4a524e; font: inherit; font-size: .82rem; font-weight: 600; white-space: nowrap; cursor: pointer; }
.fv-tabs button.on { background: #e7f0ec; color: #1F6B4F; }
.fv-message { display: flex; flex-direction: column; align-items: center; gap: 12px; max-width: 320px; text-align: center; }
.fv-message p { margin: 0; line-height: 1.5; }
.fv-message a { text-decoration: none; }
.fv-step { position: absolute; top: 50%; width: 46px; height: 46px; margin-top: -23px; background: rgba(0, 0, 0, .45); }
.fv-step:hover { background: rgba(0, 0, 0, .7); }
.fv-step.prev { left: 14px; }
.fv-step.next { right: 14px; }
@media (max-width: 640px) {
  .fv-body { padding: 0 8px calc(8px + env(safe-area-inset-bottom)); }
  .fv header { padding-left: 14px; padding-right: 6px; }
  .fv-doc { padding: 20px 18px; }
  pre.fv-paper { padding: 18px 16px; font-size: 13px; }
  .fv-step { top: auto; bottom: calc(16px + env(safe-area-inset-bottom)); margin: 0; }
}
`;
