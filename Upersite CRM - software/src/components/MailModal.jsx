import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Inbox, Clock, FileText, ListOrdered, Settings2, Plus, Paperclip } from 'lucide-react';
import FRAME_CSS from './roiModalCss';
import MAIL_CSS from './mailCss';
import MailAccount from './MailAccount';
import FieldText, { FieldButtons } from './FieldText';
import MailEditor from './MailEditor';
import MailDocs from './MailDocs';
import MailInbox from './MailInbox';
import MailSequences from './MailSequences';
import MailValues from './MailValues';
import { useMail, mailDate } from '../utils/mailClient';
import { isOverlayOpen } from '../utils/fileViewer';
import { DEFAULT_TEMPLATES, packagesOf, templatesOf, withMailValues } from '../utils/mailTemplates';
import { sequencesOf } from '../utils/sequences';
import { generateId } from '../utils/storage';

// Finestra "Email", a tutto schermo: la posta dei clienti, cosa è in programma o da controllare, le sequenze, i modelli e il collegamento a Gmail.

// ── In corso ──

const RECENT = 30;

function QueueTab({ state, customers, onOpenCustomer }) {
    const byId = useMemo(() => new Map(customers.map(c => [String(c.id), c])), [customers]);
    // Di una sequenza si mostra solo la prossima email: le altre sono nella scheda Sequenze
    const unsent = new Set(state.items.filter(i => i.status !== 'sent').map(i => i.id));
    const mails = state.items.filter(i => i.kind !== 'reply' && !i.empty && !(i.seq && i.status === 'scheduled' && unsent.has(i.afterId)));
    const groups = [
        { title: 'Da controllare', items: mails.filter(i => ['held', 'failed', 'uncertain'].includes(i.status)), date: i => i.sendAt },
        { title: 'In programma', items: mails.filter(i => ['scheduled', 'sending'].includes(i.status)).sort((a, b) => a.sendAt.localeCompare(b.sendAt)), date: i => i.sendAt },
        { title: 'Bozze', items: mails.filter(i => i.status === 'draft').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), date: () => '' },
        { title: 'Ultime inviate', items: mails.filter(i => i.status === 'sent').sort((a, b) => b.sentAt.localeCompare(a.sentAt)).slice(0, RECENT), date: i => i.sentAt },
    ].filter(g => g.items.length);
    if (!groups.length) return <div className="roi-empty">Niente in programma o da controllare.</div>;
    return groups.map(g => (
        <section key={g.title} className="ml-section">
            <h4>{g.title} ({g.items.length})</h4>
            {g.items.map(item => {
                const customer = byId.get(String(item.customerId));
                return (
                    <button key={item.id} type="button" className="ml-row" disabled={!customer} onClick={() => onOpenCustomer(customer)}>
                        <b>{customer?.name || 'Cliente eliminato'}</b>
                        <time>{mailDate(g.date(item), state.tz)}</time>
                        <span>{item.subject || item.templateName || 'Senza oggetto'}{item.seq && ` · sequenza «${item.seq.name}», ${item.seq.step} di ${item.seq.total}`}</span>
                        {item.error && <span className="bad">{item.error}</span>}
                    </button>
                );
            })}
        </section>
    ));
}

// ── Modelli ──

const typeOf = t => (t.kind === 'brief' ? `brief:${t.packageId}` : t.kind);

function TemplatesTab({ templates, docs, account, values, onChange, onChangeValues, onReload }) {
    const [selectedId, setSelectedId] = useState(templates[0]?.id || '');
    const [askDelete, setAskDelete] = useState(false);
    const [editing, setEditing] = useState(false);
    const target = useRef('body'); // campo in cui inserire i dati: l'ultimo toccato
    const subjectInput = useRef(null);
    const bodyInput = useRef(null);
    const selected = templates.find(t => t.id === selectedId) || templates[0];

    const select = id => { setSelectedId(id); setAskDelete(false); };
    const examples = DEFAULT_TEMPLATES.filter(d => !templates.some(t => t.id === d.id));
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

    return (
        <div className="ml-templates">
            <div className="ml-list">
                {templates.map(t => <button key={t.id} type="button" className={t.id === selected?.id ? 'on' : ''} onClick={() => select(t.id)}>{t.name || 'Senza nome'}</button>)}
                <button type="button" className="btn btn-secondary btn-sm" onClick={add}><Plus size={14} /> Nuovo</button>
                {templates.length > 0 && examples.length > 0 && (
                    <select className="cm-field cm-pick" value="" aria-label="Aggiungi un esempio" onChange={e => { onChange([...templates, examples.find(t => t.id === e.target.value)]); select(e.target.value); }}>
                        <option value="" disabled>Esempi…</option>
                        {examples.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                )}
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
                                {Object.entries(packagesOf(values)).map(([id, p]) => <option key={id} value={`brief:${id}`}>Brief {p.label}</option>)}
                                <option value="followup">Sollecito</option>
                                <option value="other">Altro</option>
                            </select>
                        </div>
                    </div>
                    <label className="cm-label" htmlFor="ml-subject">Oggetto</label>
                    <FieldText id="ml-subject" key={`s-${selected.id}`} single textRef={subjectInput} value={selected.subject} onFocus={() => { target.current = 'subject'; }} onChange={subject => set({ subject })} />
                    <label className="cm-label" htmlFor="ml-body">Testo</label>
                    <MailEditor key={selected.id} id="ml-body" textRef={bodyInput} body={selected.body} files={selected.attachments || []} docs={docs} onFocus={() => { target.current = 'body'; }} onChange={set} ai={{ subject: selected.subject, about: `modello «${selected.name}», da mandare a più clienti` }} />
                    <div className="mv-head">
                        <span className="cm-label">Dati che si riempiono da soli: scrivi <b className="ft-sample">[</b> nel testo, oppure tocca</span>
                        <button type="button" className="cm-link" aria-expanded={editing} onClick={() => setEditing(e => !e)}>{editing ? 'Chiudi i valori' : 'Modifica i valori'}</button>
                    </div>
                    {editing ? <MailValues account={account} values={values} onChange={onChangeValues} onReload={onReload} /> : <FieldButtons onPick={insert} />}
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

export default function MailModal({ initialTab = 'inbox', initialCustomer = null, initialAction = '', customers, settings, onChangeTemplates, onChangeSequences, onChangeDocs, onOpenCustomer, onUpdateCustomer, onAddCustomer, onCustomizeQuote, onClose }) {
    const [tab, setTab] = useState(initialTab);
    const [customerId, setCustomerId] = useState(initialCustomer);
    const [action, setAction] = useState(initialAction); // da fare una volta sola, aprendo la conversazione
    const read = id => { setCustomerId(id); setTab('inbox'); };
    const { state: mail, error, reload } = useMail();
    const values = settings?.mailValues;
    const state = useMemo(() => mail && { ...mail, account: withMailValues(mail.account, values) }, [mail, values]);
    const frame = useRef(null);
    const templates = useMemo(() => templatesOf(settings), [settings]);
    const sequences = useMemo(() => sequencesOf(settings), [settings]);
    const docs = settings?.mailDocs || [];

    useEffect(() => {
        // In cattura: con la scheda del cliente aperta sotto, Esc chiude solo questa finestra
        const onKey = e => { if (e.key === 'Escape' && !isOverlayOpen(frame.current)) { e.stopPropagation(); onClose(); } };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [onClose]);

    const tabs = [
        { id: 'inbox', label: 'Posta', Icon: Inbox },
        { id: 'queue', label: 'In corso', Icon: Clock },
        { id: 'sequences', label: 'Sequenze', Icon: ListOrdered },
        { id: 'templates', label: 'Modelli', Icon: FileText },
        { id: 'docs', label: 'Documenti', Icon: Paperclip },
        { id: 'account', label: 'Casella', Icon: Settings2 },
    ];
    return (
        <div className="roi-overlay" ref={frame} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="roi-card full" role="dialog" aria-label="Email">
                <div className="roi-head">
                    <h2>Email</h2>
                    <div className="roi-seg ml-tabs" role="tablist">
                        {tabs.map(t => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}><t.Icon size={15} /> {t.label}</button>)}
                    </div>
                    <button className="roi-close" onClick={onClose} title="Chiudi (Esc)" aria-label="Chiudi"><X size={18} /></button>
                </div>
                <div className={`roi-body${tab === 'inbox' ? ' flush' : ''}`}>
                    {!state ? <div className="roi-empty">{error || 'Carico le email…'}</div> : (
                        <>
                            {error && <div className="ml-message bad" role="alert">{error}</div>}
                            {tab === 'inbox' && (
                                <MailInbox
                                    state={state} customers={customers} settings={settings} customerId={customerId} onSelect={setCustomerId} action={action} onActionDone={() => setAction('')} onCustomizeQuote={onCustomizeQuote}
                                    onOpenCustomer={onOpenCustomer} onOpenAccount={to => setTab(to)} onUpdateCustomer={onUpdateCustomer}
                                    onAddCustomer={onAddCustomer} onWrite={(id, address) => { setAction(`to:${address}`); setCustomerId(id); }}
                                />
                            )}
                            {tab === 'queue' && <QueueTab state={state} customers={customers} onOpenCustomer={c => read(c.id)} />}
                            {tab === 'sequences' && <MailSequences settings={settings} onUpdateCustomer={onUpdateCustomer} onCustomizeQuote={onCustomizeQuote} sequences={sequences} templates={templates} state={state} customers={customers} onChange={onChangeSequences} onOpenCustomer={c => read(c.id)} onOpenAccount={() => setTab('account')} />}
                            {tab === 'templates' && <TemplatesTab templates={templates} docs={docs} account={mail.account} values={values} onChange={onChangeTemplates} onChangeValues={mailValues => onChangeDocs({ mailValues })} onReload={reload} />}
                            {tab === 'docs' && <MailDocs docs={docs} settings={settings} onChange={onChangeDocs} />}
                            {tab === 'account' && <MailAccount state={state} reload={reload} />}
                        </>
                    )}
                </div>
            </div>
            <style>{FRAME_CSS + MAIL_CSS}</style>
        </div>
    );
}
