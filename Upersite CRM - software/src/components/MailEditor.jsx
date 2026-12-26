import { useEffect, useRef, useState } from 'react';
import { Eye, FileText, ImagePlus, Paperclip, Pencil, Sparkles, X } from 'lucide-react';
import FieldText from './FieldText';
import MailText from './MailText';
import MailAssistant from './MailAssistant';
import { mailFileUrl, preparePhoto, uploadMailFile, viewMailFiles } from '../utils/mailClient';
import { MAIL_FILE_TYPES, QUOTE_SLOT, asksQuote, photoToken, withCurrentDoc } from '../utils/mailTemplates';

// Testo di un'email con foto e allegati: lo usano la scrittura delle email e i modelli.
// Una foto sta nel testo come [foto 1]; si può incollare, trascinare o scegliere.

// Toglie il segno di una foto, con la riga che occupava
const withoutToken = (body, n) => body.replace(new RegExp(`\\n?\\[foto ${n}\\]`, 'gi'), '');

export default function MailEditor({ id, body, files, onChange, customerFiles = [], docs = [], placeholder, className = '', textRef, onFocus, actualValue, ai }) {
    const own = useRef(null);
    const area = textRef || own;
    const photoInput = useRef(null);
    const fileInput = useRef(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [preview, setPreview] = useState(false);
    const [over, setOver] = useState(false);
    const [assistant, setAssistant] = useState(false);
    const [writing, setWriting] = useState(false);
    // Il caricamento dura: intanto il testo può essere cambiato
    const latest = useRef({ body, files });
    useEffect(() => { latest.current = { body, files }; });

    // Mette i segni delle foto dov'è il cursore, ognuno su una riga sua
    const withTokens = (text, numbers) => {
        const at = Math.min(area.current?.selectionStart ?? text.length, text.length);
        const before = text.slice(0, at);
        const after = text.slice(at);
        const block = `${before && !before.endsWith('\n') ? '\n' : ''}${numbers.map(photoToken).join('\n')}${after.startsWith('\n') ? '' : '\n'}`;
        requestAnimationFrame(() => { const end = at + block.length; area.current?.setSelectionRange(end, end); });
        return before + block + after;
    };

    const add = async (list, asPhoto) => {
        const chosen = [...(list || [])];
        if (!chosen.length) return;
        setBusy(true);
        setError('');
        const added = [];
        try {
            for (const file of chosen) {
                if (asPhoto) {
                    const { blob, name, width } = await preparePhoto(file);
                    added.push({ name, path: await uploadMailFile(blob, name), width });
                } else added.push({ name: file.name, path: await uploadMailFile(file, file.name) });
            }
        } catch (e) { setError(e.message); }
        setBusy(false);
        if (!added.length) return;
        const now = latest.current;
        if (!asPhoto) { onChange({ attachments: [...now.files, ...added.filter(a => !now.files.some(f => f.path === a.path))] }); return; }
        const first = Math.max(0, ...now.files.map(f => f.photo || 0)) + 1;
        const photos = added.map((a, i) => ({ ...a, photo: first + i }));
        onChange({ attachments: [...now.files, ...photos], body: withTokens(now.body, photos.map(p => p.photo)) });
    };
    const imagesOf = data => [...(data?.files || [])].filter(f => f.type.startsWith('image/'));
    const drop = e => {
        e.preventDefault();
        setOver(false);
        const images = imagesOf(e.dataTransfer);
        const others = [...e.dataTransfer.files].filter(f => !images.includes(f));
        if (images.length) add(images, true);
        else add(others, false);
    };

    const photos = files.filter(f => f.photo);
    const others = files.filter(f => !f.photo);
    const shown = others.map(f => withCurrentDoc(f, docs));
    const freeDocs = docs.filter(d => !files.some(f => f.doc === d.id));
    const isPlaced = f => body.toLowerCase().includes(photoToken(f.photo));
    const canPreview = photos.length > 0 || asksQuote({ body });
    const showPreview = preview && canPreview;
    return (
        <>
            {showPreview ? <div className={`cm-field cm-preview ${className}`}><MailText text={body} files={files} /></div> : (
                <FieldText
                    id={id} textRef={area} className={`cm-text ${className}${over ? ' over' : ''}${writing ? ' writing' : ''}`} value={body} placeholder={placeholder} onFocus={onFocus} actualValue={actualValue} readOnly={writing} aria-busy={writing}
                    onChange={text => onChange({ body: text })}
                    onPaste={e => { const images = imagesOf(e.clipboardData); if (images.length) { e.preventDefault(); add(images, true); } }}
                    onDragOver={e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setOver(true); } }}
                    onDragLeave={() => setOver(false)} onDrop={drop}
                />
            )}
            {ai && assistant && <MailAssistant id={id} body={body} context={ai} busy={writing} onBusy={setWriting} onChange={onChange} />}
            {photos.length > 0 && (
                <div className="cm-photos">
                    {photos.map(f => (
                        <div key={f.photo} className="cm-photo">
                            <button type="button" className="cm-photo-open" title="Ingrandisci" onClick={() => viewMailFiles(photos, f)}><img src={mailFileUrl(f)} alt={f.name} /></button>
                            {isPlaced(f) ? <span>foto {f.photo}</span>
                                : <button type="button" className="cm-link" title="Non è nel testo: partirebbe come allegato" onClick={() => onChange({ body: withTokens(body, [f.photo]) })}>Metti nel testo</button>}
                            <button type="button" className="cm-photo-x" aria-label={`Togli la foto ${f.photo}`} onClick={() => onChange({ attachments: files.filter(x => x !== f), body: withoutToken(body, f.photo) })}><X size={13} /></button>
                        </div>
                    ))}
                </div>
            )}
            <div className="cm-files">
                {shown.map((a, i) => (
                    <span key={a.doc || a.path || 'quote'} className="cm-file">
                        <button type="button" className="cm-file-open" disabled={!a.path} title={`Apri ${a.name}`} onClick={() => viewMailFiles(shown, a)}>{a.name}</button>
                        <button type="button" aria-label={`Togli ${a.name}`} onClick={() => onChange({ attachments: files.filter(x => x !== others[i]) })}><X size={14} /></button>
                    </span>
                ))}
                {ai && <button type="button" className={`cm-chip cm-tool${assistant ? ' on' : ''}`} aria-expanded={assistant} title="Scrivi o correggi con l'AI" onClick={() => { setAssistant(a => !a); setWriting(false); }}><Sparkles size={15} /> AI</button>}
                <button type="button" className="cm-chip cm-tool" disabled={busy || showPreview} onClick={() => photoInput.current?.click()}><ImagePlus size={15} /> Foto</button>
                <button type="button" className="cm-chip cm-tool" disabled={busy} onClick={() => fileInput.current?.click()}><Paperclip size={15} /> Allegato</button>
                {!files.some(f => f.quote) && <button type="button" className="cm-chip cm-tool" disabled={busy} title="Allega l'ultimo preventivo del cliente" onClick={() => onChange({ attachments: [...files, QUOTE_SLOT] })}><FileText size={15} /> Preventivo</button>}
                {freeDocs.length > 0 && (
                    <select className="cm-field" value="" disabled={busy} aria-label="Allega un documento" onChange={e => {
                        const doc = docs.find(d => d.id === e.target.value);
                        if (doc) onChange({ attachments: [...files, { name: doc.name, path: doc.path, doc: doc.id }] });
                    }}>
                        <option value="">Documento…</option>
                        {freeDocs.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                )}
                {customerFiles.length > 0 && (
                    <select className="cm-field" value="" aria-label="Allega un file della scheda" onChange={e => {
                        const file = customerFiles.find(f => f.storedPath === e.target.value);
                        if (file) onChange({ attachments: [...files, { name: file.name, path: file.storedPath }] });
                    }}>
                        <option value="">Dalla scheda…</option>
                        {customerFiles.map(f => <option key={f.storedPath} value={f.storedPath}>{f.name}</option>)}
                    </select>
                )}
                {canPreview && <button type="button" className="cm-chip cm-tool" aria-pressed={showPreview} onClick={() => setPreview(p => !p)}>{showPreview ? <><Pencil size={14} /> Modifica</> : <><Eye size={15} /> Anteprima</>}</button>}
                {busy && <span className="cm-saved" role="status">Carico…</span>}
                <input ref={photoInput} type="file" accept="image/*" multiple hidden onChange={e => { add(e.target.files, true); e.target.value = ''; }} />
                <input ref={fileInput} type="file" accept={MAIL_FILE_TYPES} multiple hidden onChange={e => { add(e.target.files, false); e.target.value = ''; }} />
            </div>
            {error && <div className="cm-error" role="alert">{error}</div>}
        </>
    );
}
