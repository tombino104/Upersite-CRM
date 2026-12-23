import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Inbox, FileText, Mail, Plus, Upload } from 'lucide-react';
import FRAME_CSS from './roiModalCss';
import MAIL_CSS from './mailCss';
import MailAccount from './MailAccount';
import { useMail, mailDate } from '../utils/mailClient';
import { DEFAULT_TEMPLATES, MAIL_FIELDS, MAIL_PACKAGES, templatesOf } from '../utils/mailTemplates';
import { generateId, uploadQuote } from '../utils/storage';

// Finestra "Email": cosa è in programma o da controllare, i modelli e la casella da cui partono.

// ── In corso ──

const RECENT = 30;

function QueueTab({ state, customers, onOpenCustomer }) {
    const byId = useMemo(() => new Map(customers.map(c => [String(c.id), c])), [customers]);
    const mails = state.items.filter(i => i.kind !== 'reply');
    const groups = [
        { title: 'Da controllare', items: mails.filter(i => ['held', 'failed', 'uncertain'].includes(i.status)), date: i => i.sendAt },
        { title: 'In programma', items: mails.filter(i => ['scheduled', 'sending'].includes(i.status)).sort((a, b) => a.sendAt.localeCompare(b.sendAt)), date: i => i.sendAt },
        { title: 'Bozze', items: mails.filter(i => i.status === 'draft').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), date: () => '' },
        { title: 'Ultime inviate', items: mails.filter(i => i.status === 'sent').sort((a, b) => b.sentAt.localeCompare(a.sentAt)).slice(0, RECENT), date: i => i.sentAt },
    ].filter(g => g.items.length);
    if (!groups.length) return <div className="roi-empty">Nessuna email. Apri un cliente, scheda Email, per scrivere la prima.</div>;
    return groups.map(g => (
        <section key={g.title} className="ml-section">
            <h4>{g.title} ({g.items.length})</h4>
            {g.items.map(item => {
                const customer = byId.get(String(item.customerId));
                return (
                    <button key={item.id} type="button" className="ml-row" disabled={!customer} onClick={() => onOpenCustomer(customer)}>
                        <b>{customer?.name || 'Cliente eliminato'}</b>
                        <time>{mailDate(g.date(item), state.tz)}</time>
                        <span>{item.subject || item.templateName || 'Senza oggetto'}</span>
                        {item.error && <span className="bad">{item.error}</span>}
                    </button>
                );
            })}
        </section>
    ));
}

// ── Modelli ──

const typeOf = t => (t.kind === 'brief' ? `brief:${t.packageId}` : t.kind);

function TemplatesTab({ templates, onChange }) {
    const [selectedId, setSelectedId] = useState(templates[0]?.id || '');
    const [askDelete, setAskDelete] = useState(false);
    const [error, setError] = useState('');
    const target = useRef('body'); // campo in cui inserire i dati: l'ultimo toccato
    const subjectInput = useRef(null);
    const bodyInput = useRef(null);
    const fileInput = useRef(null);
    const selected = templates.find(t => t.id === selectedId) || templates[0];

    const select = id => { setSelectedId(id); setAskDelete(false); setError(''); };
    const set = changes => onChange(templates.map(t => (t.id === selected.id ? { ...t, ...changes } : t)));
    const add = () => {
        const id = generateId();
        onChange([...templates, { id, name: 'Nuovo modello', kind: 'other', packageId: '', subject: '', body: 'Ciao [nome],\n\n\n\nA presto,\n[firma]', attachments: [] }]);
        select(id);
    };
    const insert = token => {
        const key = target.current;
        const el = (key === 'subject' ? subjectInput : bodyInput).current;
        const text = selected[key] || '';
        const start = el?.selectionStart ?? text.length;
        const end = el?.selectionEnd ?? start;
        set({ [key]: text.slice(0, start) + token + text.slice(end) });
        requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + token.length, start + token.length); });
    };
    const upload = async file => {
        if (!file) return;
        setError('');
        try {
            const path = await uploadQuote(file, file.name, 'Modelli email');
            set({ attachments: [...(selected.attachments || []), { name: file.name, path }] });
        } catch (e) { setError(e.message); }
    };

    return (
        <div className="ml-templates">
            <div className="ml-list">
                {templates.map(t => <button key={t.id} type="button" className={t.id === selected?.id ? 'on' : ''} onClick={() => select(t.id)}>{t.name || 'Senza nome'}</button>)}
                <button type="button" className="btn btn-secondary btn-sm" onClick={add}><Plus size={14} /> Nuovo</button>
            </div>
            {!selected ? (
                <div className="roi-empty">
                    Nessun modello.
                    <div className="ml-actions" style={{ justifyContent: 'center' }}><button type="button" className="btn btn-primary btn-sm" onClick={() => onChange(DEFAULT_TEMPLATES)}>Rimetti quelli iniziali</button></div>
                </div>
            ) : (
                <div>
                    <div className="ml-two">
                        <div>
                            <label className="cm-label" style={{ marginTop: 0 }} htmlFor="ml-name">Nome del modello</label>
                            <input id="ml-name" className="cm-field" value={selected.name} onChange={e => set({ name: e.target.value })} />
                        </div>
                        <div>
                            <label className="cm-label" style={{ marginTop: 0 }} htmlFor="ml-type">A cosa serve</label>
                            <select id="ml-type" className="cm-field" value={typeOf(selected)} onChange={e => { const [kind, packageId = ''] = e.target.value.split(':'); set({ kind, packageId }); }}>
                                {Object.entries(MAIL_PACKAGES).map(([id, p]) => <option key={id} value={`brief:${id}`}>Brief {p.label}</option>)}
                                <option value="followup">Sollecito</option>
                                <option value="other">Altro</option>
                            </select>
                        </div>
                    </div>
                    <label className="cm-label" htmlFor="ml-subject">Oggetto</label>
                    <input id="ml-subject" ref={subjectInput} className="cm-field" value={selected.subject} onFocus={() => { target.current = 'subject'; }} onChange={e => set({ subject: e.target.value })} />
                    <label className="cm-label" htmlFor="ml-body">Testo</label>
                    <textarea id="ml-body" ref={bodyInput} className="cm-field" rows={12} value={selected.body} onFocus={() => { target.current = 'body'; }} onChange={e => set({ body: e.target.value })} />
                    <span className="cm-label">Inserisci un dato della scheda</span>
                    <div className="cm-chips">
                        {MAIL_FIELDS.map(f => <button key={f.id} type="button" className="cm-chip" title={f.label} onClick={() => insert(`[${f.id}]`)}>[{f.id}]</button>)}
                    </div>
                    <div className="cm-files">
                        {(selected.attachments || []).map(a => (
                            <span key={a.path} className="cm-file">
                                <span title={a.name}>{a.name}</span>
                                <button type="button" aria-label={`Togli ${a.name}`} onClick={() => set({ attachments: selected.attachments.filter(x => x.path !== a.path) })}><X size={14} /></button>
                            </span>
                        ))}
                        <button type="button" className="cm-link" onClick={() => fileInput.current?.click()}><Upload size={13} style={{ verticalAlign: '-2px' }} /> Allega sempre un PDF o DOCX</button>
                        <input ref={fileInput} type="file" accept=".pdf,.docx" hidden onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />
                    </div>
                    {error && <div className="cm-error" role="alert">{error}</div>}
                    <div className="ml-actions">
                        <button type="button" className="cm-link muted" onClick={() => {
                            if (!askDelete) { setAskDelete(true); return; }
                            onChange(templates.filter(t => t.id !== selected.id));
                            select('');
                        }}>{askDelete ? 'Elimina davvero' : 'Elimina modello'}</button>
                        <span className="cm-saved">Le modifiche si salvano da sole</span>
                    </div>
                </div>
            )}
        </div>
    );
}

export default function MailModal({ initialTab = 'queue', customers, settings, onChangeTemplates, onOpenCustomer, onClose }) {
    const [tab, setTab] = useState(initialTab);
    const { state, error, reload } = useMail();
    const templates = useMemo(() => templatesOf(settings), [settings]);

    useEffect(() => {
        // In cattura: con la scheda del cliente aperta sotto, Esc chiude solo questa finestra
        const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [onClose]);

    const tabs = [
        { id: 'queue', label: 'In corso', Icon: Inbox },
        { id: 'templates', label: 'Modelli', Icon: FileText },
        { id: 'account', label: 'Casella', Icon: Mail },
    ];
    return (
        <div className="roi-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="roi-card" role="dialog" aria-label="Email">
                <div className="roi-head">
                    <h2>Email</h2>
                    <div className="roi-seg" role="tablist">
                        {tabs.map(t => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}><t.Icon size={15} /> {t.label}</button>)}
                    </div>
                    <button className="roi-close" onClick={onClose} title="Chiudi (Esc)" aria-label="Chiudi"><X size={18} /></button>
                </div>
                <div className="roi-body">
                    {!state ? <div className="roi-empty">{error || 'Carico le email…'}</div> : (
                        <>
                            {error && <div className="ml-message bad" role="alert">{error}</div>}
                            {tab === 'queue' && <QueueTab state={state} customers={customers} onOpenCustomer={onOpenCustomer} />}
                            {tab === 'templates' && <TemplatesTab templates={templates} onChange={onChangeTemplates} />}
                            {tab === 'account' && <MailAccount state={state} reload={reload} />}
                        </>
                    )}
                </div>
            </div>
            <style>{FRAME_CSS + MAIL_CSS}</style>
        </div>
    );
}
