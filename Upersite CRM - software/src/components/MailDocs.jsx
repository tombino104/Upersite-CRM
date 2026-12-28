import { useRef, useState } from 'react';
import { Eye, FileUp, RefreshCw, Trash2 } from 'lucide-react';
import { uploadMailFile, viewMailFiles } from '../utils/mailClient';
import { MAIL_FILE_TYPES } from '../utils/mailTemplates';
import { generateId } from '../utils/storage';

const extensionOf = name => (String(name).match(/\.[a-z0-9]{1,8}$/i) || [''])[0];
const titleOf = name => String(name).slice(0, String(name).length - extensionOf(name).length);
const day = iso => new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const withoutDoc = (list, id) => list.map(entry => ({ ...entry, attachments: (entry.attachments || []).filter(a => a.doc !== id) }));

function DocRow({ doc, busy, onRename, onReplace, onRemove, onOpen, onPackage }) {
    const [title, setTitle] = useState(titleOf(doc.name));
    const input = useRef(null);
    const rename = () => {
        const clean = title.trim();
        if (clean) onRename(clean + extensionOf(doc.name));
        else setTitle(titleOf(doc.name));
    };
    return (
        <div className="md-row">
            <div className="md-name">
                <input className="cm-field" value={title} maxLength={150} aria-label="Nome del documento" onChange={e => setTitle(e.target.value)} onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
                <small>{extensionOf(doc.name).slice(1).toUpperCase()} · aggiornato il {day(doc.updatedAt)}</small>
                <label className="cm-check"><input type="checkbox" checked={!!doc.inPackage} onChange={e => onPackage(e.target.checked)} /> Allega a ogni preventivo</label>
            </div>
            <div className="md-tools">
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => input.current?.click()}><RefreshCw size={14} aria-hidden="true" /> Carica nuova versione</button>
                <button type="button" className="mb-icon" title="Apri" aria-label={`Apri ${doc.name}`} onClick={onOpen}><Eye size={17} /></button>
                <button type="button" className="mb-icon" title="Elimina" aria-label={`Elimina ${doc.name}`} disabled={busy} onClick={onRemove}><Trash2 size={16} /></button>
                <input ref={input} type="file" accept={MAIL_FILE_TYPES} hidden aria-label={`Nuova versione di ${doc.name}`} onChange={e => { if (e.target.files[0]) onReplace(e.target.files[0]); e.target.value = ''; }} />
            </div>
        </div>
    );
}

export default function MailDocs({ docs, settings, onChange }) {
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState(null);
    const input = useRef(null);
    const save = update => onChange(now => ({ mailDocs: update(now.mailDocs || []) }));
    const change = (id, changes) => save(list => list.map(d => (d.id === id ? { ...d, ...changes } : d)));

    const upload = async (files, target) => {
        setBusy(true);
        setMessage(null);
        try {
            for (const file of files) {
                const path = await uploadMailFile(file, file.name);
                const updatedAt = new Date().toISOString();
                if (target) change(target.id, { path, updatedAt, name: titleOf(target.name) + extensionOf(file.name) });
                else save(list => [...list, { id: generateId(), name: file.name, path, updatedAt }]);
            }
            if (target) setMessage({ text: `«${titleOf(target.name)}» aggiornato: modelli, bozze ed email programmate useranno la versione nuova.` });
        } catch (e) { setMessage({ bad: true, text: e.message }); }
        setBusy(false);
    };
    const remove = doc => {
        const used = [...(settings.mailTemplates || []), ...(settings.mailSequences || []).flatMap(s => s.steps || [])].some(entry => (entry.attachments || []).some(a => a.doc === doc.id));
        if (!window.confirm(`Elimino «${titleOf(doc.name)}»?${used ? ' Lo tolgo anche dai modelli e dalle sequenze che lo allegano.' : ''} Le email già preparate lo tengono.`)) return;
        onChange(now => ({
            mailDocs: (now.mailDocs || []).filter(d => d.id !== doc.id),
            ...(now.mailTemplates ? { mailTemplates: withoutDoc(now.mailTemplates, doc.id) } : {}),
            ...(now.mailSequences ? { mailSequences: now.mailSequences.map(s => ({ ...s, steps: withoutDoc(s.steps || [], doc.id) })) } : {}),
        }));
    };

    return (
        <div className="md">
            <p className="sq-intro">Privacy policy, contratti, listini: li carichi una volta e li alleghi alle email con la graffetta, anche nei modelli e nelle sequenze. Quando ne cambia uno, carichi la nuova versione qui.</p>
            {docs.length > 0 && <p className="sq-intro">Quelli con <b>Allega a ogni preventivo</b> partono da soli insieme al preventivo e alla scheda confronto.</p>}
            {docs.map(doc => (
                <DocRow key={`${doc.id}-${doc.name}`} doc={doc} busy={busy} onRename={name => { if (name !== doc.name) change(doc.id, { name }); }} onReplace={file => upload([file], doc)} onRemove={() => remove(doc)} onOpen={() => viewMailFiles(docs, doc)} onPackage={inPackage => change(doc.id, { inPackage })} />
            ))}
            {message && <div className={`ml-message ${message.bad ? 'bad' : 'ok'}`} role="status">{message.text}</div>}
            <div className="ml-actions">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => input.current?.click()}><FileUp size={16} aria-hidden="true" /> {busy ? 'Carico…' : 'Carica documenti'}</button>
                <input ref={input} type="file" accept={MAIL_FILE_TYPES} multiple hidden aria-label="Carica documenti" onChange={e => { upload([...e.target.files]); e.target.value = ''; }} />
            </div>
        </div>
    );
}
