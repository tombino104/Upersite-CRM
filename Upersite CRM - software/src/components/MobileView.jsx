import { useCallback, useMemo, useState } from 'react';
import { Phone, MessageCircle, Mail, Globe, ChevronLeft, RefreshCw, CalendarCheck, Users, Wallet, ChevronRight } from 'lucide-react';
import { buildDigest } from '../utils/dueDigest';
import { todayIso } from '../utils/subscriptions';
import { noteTitle, toMarkdown } from '../utils/noteMarkdown';
import { markdownToHtml } from '../utils/markdownToHtml';
import { sanitizeHtml } from '../utils/sanitizeHtml';
import CustomerLogo from './CustomerLogo';
import LinkPreview from './LinkPreview';

/*
 * Vista telefono: solo lettura, pochi comandi. Non modifica niente: non riceve funzioni di salvataggio
 * e non mostra password, file né impostazioni. Tre schede: Oggi, Clienti, Incassi.
 */

const TABS = [
    { id: 'oggi', label: 'Oggi', icon: CalendarCheck },
    { id: 'clienti', label: 'Clienti', icon: Users },
    { id: 'incassi', label: 'Incassi', icon: Wallet },
];
const STATUS_LABELS = { prospect: 'Prospect', working: 'In lavorazione', completed: 'Completato', paused: 'Sospeso' };
const money = (n) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 }).format(Number(n) || 0);
const day = (v) => String(v || '').slice(0, 10);
const dateIt = (iso) => {
    const d = day(iso);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return '';
    return new Date(`${d}T00:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
};
const amountOf = (i) => parseFloat(i.amount) || 0;

function dueLabel(due, today) {
    if (due === today) return 'Oggi';
    if (due < today) return `Scaduta il ${dateIt(due)}`;
    return dateIt(due);
}

function phoneLinks(raw) {
    const digits = String(raw || '').replace(/[^\d+]/g, '');
    if (digits.length < 6) return null;
    const international = digits.startsWith('+') ? digits.slice(1) : digits.startsWith('00') ? digits.slice(2) : digits.length >= 9 && digits.startsWith('3') ? `39${digits}` : digits;
    return { tel: `tel:${digits}`, wa: international.length >= 8 ? `https://wa.me/${international}` : null };
}

function safeUrl(url) {
    const u = String(url || '').trim();
    if (!u) return '';
    if (/^https?:\/\//i.test(u)) return u;
    if (/^[\w.-]+\.[a-z]{2,}/i.test(u)) return `https://${u}`;
    return '';
}

function flattenTodos(list, out = []) {
    for (const t of list || []) {
        out.push(t);
        if (Array.isArray(t.subtasks) && t.subtasks.length) flattenTodos(t.subtasks, out);
    }
    return out;
}

function NoteBody({ text }) {
    const html = useMemo(() => sanitizeHtml(markdownToHtml(toMarkdown(text), { forceBlocks: true }).html), [text]);
    const [link, setLink] = useState(null);
    const close = useCallback(() => setLink(null), []);
    const preview = (e) => {
        const a = e.target.closest?.('a[href^="http"]');
        if (!a) return;
        e.preventDefault();
        const { top, bottom, left } = a.getClientRects()[0] || a.getBoundingClientRect();
        setLink({ href: a.getAttribute('href'), rect: { top, bottom, left } });
    };
    return (
        <>
            <div className="m-note-body" onClick={preview} dangerouslySetInnerHTML={{ __html: html }} />
            {link && <LinkPreview link={link} onClose={close} />}
        </>
    );
}

function CustomerSheet({ customer, today, onBack }) {
    const phone = phoneLinks(customer.phone);
    const mail = String(customer.email || '').trim();
    const site = safeUrl(customer.website);
    const rates = [...(customer.installments || [])].sort((a, b) => (day(a.dueDate) < day(b.dueDate) ? -1 : 1));
    const total = rates.reduce((s, i) => s + amountOf(i), 0);
    const paid = rates.filter(i => i.paid).reduce((s, i) => s + amountOf(i), 0);
    const todos = flattenTodos(customer.todo);
    const openTodos = todos.filter(t => !t.completed);
    const notes = [...(customer.notes || [])].sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
    const links = (customer.links || []).filter(l => safeUrl(l.url));
    const [openNote, setOpenNote] = useState(null);

    return (
        <div className="m-sheet">
            <div className="m-sheet-bar">
                <button className="m-back" onClick={onBack}><ChevronLeft size={20} aria-hidden="true" /> Indietro</button>
            </div>
            <div className="m-sheet-body">
                <div className="m-sheet-head">
                    <div className="m-avatar big"><CustomerLogo customer={customer} /></div>
                    <h1>{customer.name}</h1>
                    {customer.company && <div className="m-muted">{customer.company}</div>}
                    <div className="m-chips">
                        <span className={`m-status m-status-${customer.status || 'prospect'}`}>{STATUS_LABELS[customer.status] || 'Prospect'}</span>
                        {(customer.tags || []).map(t => <span key={t} className="m-tag">{t}</span>)}
                    </div>
                </div>

                {(phone || mail || site) && (
                    <div className="m-actions">
                        {phone && <a className="m-action" href={phone.tel}><Phone size={20} aria-hidden="true" /><span>Chiama</span></a>}
                        {phone?.wa && <a className="m-action" href={phone.wa} target="_blank" rel="noopener noreferrer"><MessageCircle size={20} aria-hidden="true" /><span>WhatsApp</span></a>}
                        {mail.includes('@') && <a className="m-action" href={`mailto:${mail}`}><Mail size={20} aria-hidden="true" /><span>Email</span></a>}
                        {site && <a className="m-action" href={site} target="_blank" rel="noopener noreferrer"><Globe size={20} aria-hidden="true" /><span>Sito</span></a>}
                    </div>
                )}

                <section className="m-block">
                    <h2>Pagamenti</h2>
                    {rates.length === 0 ? <div className="m-muted">Nessuna rata.</div> : (
                        <>
                            <div className="m-sum"><strong>{money(paid)}</strong> incassati su {money(total)}</div>
                            <div className="m-bar"><div style={{ width: `${total ? Math.min(100, (paid / total) * 100) : 0}%` }} /></div>
                            {rates.map(i => {
                                const late = !i.paid && day(i.dueDate) && day(i.dueDate) < today;
                                return (
                                    <div key={i.id} className={`m-row ${i.paid ? 'done' : ''}`}>
                                        <div className="m-row-main">
                                            <div className="m-row-title">{i.description || 'Rata'}</div>
                                            <div className={`m-row-sub ${late ? 'late' : ''}`}>{i.paid ? 'Pagata' : dueLabel(day(i.dueDate), today)}</div>
                                        </div>
                                        <div className="m-amount">{money(amountOf(i))}</div>
                                    </div>
                                );
                            })}
                        </>
                    )}
                </section>

                <section className="m-block">
                    <h2>Attività{openTodos.length ? ` (${openTodos.length})` : ''}</h2>
                    {openTodos.length === 0 ? <div className="m-muted">Nessuna attività aperta.</div> : openTodos.map(t => {
                        const due = day(t.dueDate);
                        return (
                            <div key={t.id} className="m-row">
                                <div className="m-row-main">
                                    <div className="m-row-title">{t.text}</div>
                                    {due && <div className={`m-row-sub ${due < today ? 'late' : ''}`}>{dueLabel(due, today)}</div>}
                                </div>
                            </div>
                        );
                    })}
                </section>

                {notes.length > 0 && (
                    <section className="m-block">
                        <h2>Note ({notes.length})</h2>
                        {notes.map(n => (
                            <div key={n.id} className="m-note">
                                <button className="m-note-head" onClick={() => setOpenNote(openNote === n.id ? null : n.id)} aria-expanded={openNote === n.id}>
                                    <span>{noteTitle(toMarkdown(n.text), 60) || 'Nota'}</span>
                                    <ChevronRight size={18} className={openNote === n.id ? 'open' : ''} aria-hidden="true" />
                                </button>
                                {openNote === n.id && <NoteBody text={n.text} />}
                            </div>
                        ))}
                    </section>
                )}

                {links.length > 0 && (
                    <section className="m-block">
                        <h2>Link</h2>
                        {links.map(l => (
                            <a key={l.id} className="m-row m-link" href={safeUrl(l.url)} target="_blank" rel="noopener noreferrer">
                                <div className="m-row-main">
                                    <div className="m-row-title">{l.label || l.url}</div>
                                    {l.label && <div className="m-row-sub">{l.url}</div>}
                                </div>
                                <ChevronRight size={18} aria-hidden="true" />
                            </a>
                        ))}
                    </section>
                )}
            </div>
        </div>
    );
}

export default function MobileView({ customers, unreadMail = 0, onOpenMail, onOpenFull }) {
    const [tab, setTab] = useState('oggi');
    const [query, setQuery] = useState('');
    const [selectedId, setSelectedId] = useState(null);
    const today = todayIso();

    const digest = useMemo(() => buildDigest({ customers }, today, 7), [customers, today]);
    const unpaid = useMemo(() => {
        const list = [];
        let paid = 0;
        for (const c of customers) {
            for (const i of c.installments || []) {
                if (i.paid) { paid += amountOf(i); continue; }
                list.push({ customerId: c.id, customer: c.name || '', id: i.id, amount: amountOf(i), description: i.description || '', due: day(i.dueDate) });
            }
        }
        list.sort((a, b) => (a.due || '9999') < (b.due || '9999') ? -1 : 1);
        return { list, paid, due: list.reduce((s, r) => s + r.amount, 0), late: list.filter(r => r.due && r.due < today) };
    }, [customers, today]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        const list = [...customers].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'it'));
        if (!q) return list;
        return list.filter(c => [c.name, c.company, c.email, c.phone, ...(c.tags || [])].some(v => String(v || '').toLowerCase().includes(q)));
    }, [customers, query]);

    const selected = selectedId ? customers.find(c => c.id === selectedId) : null;
    const lateByCustomer = useMemo(() => {
        const m = new Map();
        unpaid.late.forEach(r => m.set(r.customerId, (m.get(r.customerId) || 0) + 1));
        return m;
    }, [unpaid]);

    const rateRow = (r) => (
        <button key={`${r.customerId}-${r.id}`} className="m-row m-tap" onClick={() => setSelectedId(r.customerId)}>
            <div className="m-row-main">
                <div className="m-row-title">{r.customer}</div>
                <div className={`m-row-sub ${r.due && r.due < today ? 'late' : ''}`}>{r.description || 'Rata'} · {r.due ? dueLabel(r.due, today) : 'senza data'}</div>
            </div>
            <div className="m-amount">{money(r.amount)}</div>
        </button>
    );

    const todoRow = (t) => (
        <button key={`${t.customerId}-${t.id}`} className="m-row m-tap" onClick={() => setSelectedId(t.customerId)}>
            <div className="m-row-main">
                <div className="m-row-title">{t.text}</div>
                <div className={`m-row-sub ${t.overdue ? 'late' : ''}`}>{t.customer} · {dueLabel(t.due, today)}</div>
            </div>
        </button>
    );

    return (
        <div className="m-app">
            <header className="m-top">
                <div>
                    <div className="m-title">Upersite CRM</div>
                    <div className="m-readonly">Sola lettura</div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                    <button className="m-icon-btn" style={{ position: 'relative' }} onClick={onOpenMail} aria-label={unreadMail ? `Email, ${unreadMail} da leggere` : 'Email'}>
                        <Mail size={18} aria-hidden="true" />
                        {unreadMail > 0 && <span className="m-count">{unreadMail}</span>}
                    </button>
                    <button className="m-icon-btn" onClick={() => window.location.reload()} aria-label="Aggiorna i dati"><RefreshCw size={18} aria-hidden="true" /></button>
                </div>
            </header>

            <main className="m-main">
                {tab === 'oggi' && (
                    <>
                        <div className="m-summary">
                            <div><span>Da incassare</span><strong>{money(unpaid.due)}</strong></div>
                            <div><span>Rate scadute</span><strong className={unpaid.late.length ? 'late' : ''}>{unpaid.late.length}</strong></div>
                        </div>

                        <h2 className="m-h">Attività in scadenza</h2>
                        {digest.todos.length === 0 ? <div className="m-empty">Nessuna attività da fare nei prossimi 7 giorni.</div> : <div className="m-list">{digest.todos.map(todoRow)}</div>}

                        <h2 className="m-h">Rate in scadenza</h2>
                        {digest.payments.length === 0 ? <div className="m-empty">Nessuna rata in scadenza nei prossimi 7 giorni.</div> : <div className="m-list">{digest.payments.map(p => rateRow({ ...p, due: p.due }))}</div>}

                        <button className="m-full-link" onClick={onOpenFull}>Apri la versione completa</button>
                    </>
                )}

                {tab === 'clienti' && (
                    <>
                        <input className="m-search" type="search" placeholder="Cerca cliente" value={query} onChange={e => setQuery(e.target.value)} />
                        {filtered.length === 0 ? <div className="m-empty">Nessun cliente trovato.</div> : (
                            <div className="m-list">
                                {filtered.map(c => (
                                    <button key={c.id} className="m-row m-tap" onClick={() => setSelectedId(c.id)}>
                                        <div className="m-avatar"><CustomerLogo customer={c} /></div>
                                        <div className="m-row-main">
                                            <div className="m-row-title">{c.name}</div>
                                            <div className="m-row-sub">{STATUS_LABELS[c.status] || 'Prospect'}{c.company ? ` · ${c.company}` : ''}</div>
                                        </div>
                                        {lateByCustomer.get(c.id) ? <span className="m-badge">{lateByCustomer.get(c.id)} scad.</span> : null}
                                    </button>
                                ))}
                            </div>
                        )}
                    </>
                )}

                {tab === 'incassi' && (
                    <>
                        <div className="m-summary">
                            <div><span>Incassato</span><strong>{money(unpaid.paid)}</strong></div>
                            <div><span>Da incassare</span><strong>{money(unpaid.due)}</strong></div>
                        </div>
                        {unpaid.list.length === 0 ? <div className="m-empty">Nessuna rata da incassare.</div> : (
                            <>
                                {unpaid.late.length > 0 && (<><h2 className="m-h late">Scadute</h2><div className="m-list">{unpaid.late.map(rateRow)}</div></>)}
                                {unpaid.list.length > unpaid.late.length && (<><h2 className="m-h">In arrivo</h2><div className="m-list">{unpaid.list.filter(r => !(r.due && r.due < today)).map(rateRow)}</div></>)}
                            </>
                        )}
                    </>
                )}
            </main>

            <nav className="m-nav" aria-label="Sezioni">
                {TABS.map(t => (
                    <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
                        <t.icon size={22} aria-hidden="true" />
                        <span>{t.label}</span>
                    </button>
                ))}
            </nav>

            {selected && <CustomerSheet customer={selected} today={today} onBack={() => setSelectedId(null)} />}

            <style>{`
                .m-app { position: fixed; inset: 0; display: flex; flex-direction: column; background: var(--bg, #F6F5F1); color: var(--text-primary, #17201C); font-size: 16px; }
                .m-top { display: flex; align-items: center; justify-content: space-between; padding: calc(14px + env(safe-area-inset-top, 0px)) 18px 10px; }
                .m-title { font-size: 1.25rem; font-weight: 800; letter-spacing: -0.02em; }
                .m-readonly { font-size: 0.72rem; color: var(--text-tertiary, #98A09A); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 700; margin-top: 2px; }
                .m-count { position: absolute; top: -3px; right: -3px; min-width: 18px; height: 18px; box-sizing: border-box; padding: 0 5px; border-radius: 9px; background: var(--danger, #C24E36); color: #fff; font-size: .68rem; font-weight: 700; line-height: 18px; text-align: center; }
                .m-icon-btn { width: 42px; height: 42px; border-radius: 50%; border: none; background: var(--bg-card, #fff); color: var(--text-secondary, #5E665F); display: flex; align-items: center; justify-content: center; box-shadow: var(--shadow-xs, 0 1px 2px rgba(0,0,0,0.06)); }
                .m-main { flex: 1; overflow-y: auto; padding: 4px 16px 24px; -webkit-overflow-scrolling: touch; }
                .m-summary { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 8px; }
                .m-summary > div { background: var(--bg-card, #fff); border-radius: 16px; padding: 14px 16px; border: 1px solid var(--border-light, #E8E6DE); display: flex; flex-direction: column; gap: 4px; }
                .m-summary span { font-size: 0.78rem; color: var(--text-secondary, #5E665F); }
                .m-summary strong { font-size: 1.3rem; letter-spacing: -0.02em; }
                .m-summary strong.late, .m-h.late, .m-row-sub.late { color: var(--danger, #B94A33); }
                .m-h { font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.07em; color: var(--text-tertiary, #98A09A); font-weight: 800; margin: 22px 4px 8px; }
                .m-list { background: var(--bg-card, #fff); border-radius: 16px; border: 1px solid var(--border-light, #E8E6DE); overflow: hidden; }
                .m-row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 14px 16px; background: transparent; border: none; border-bottom: 1px solid var(--border-light, #E8E6DE); text-align: left; font: inherit; color: inherit; text-decoration: none; min-height: 56px; }
                .m-list > .m-row:last-child, .m-block > .m-row:last-child { border-bottom: none; }
                .m-tap:active, .m-link:active { background: var(--bg-hover, #EFEEE8); }
                .m-row.done { opacity: 0.55; }
                .m-row-main { flex: 1; min-width: 0; }
                .m-row-title { font-weight: 600; overflow-wrap: anywhere; }
                .m-row-sub { font-size: 0.82rem; color: var(--text-secondary, #5E665F); margin-top: 2px; }
                .m-amount { font-weight: 700; white-space: nowrap; }
                .m-badge { font-size: 0.72rem; font-weight: 700; color: var(--danger, #B94A33); background: var(--danger-bg, #F8E7E2); padding: 4px 9px; border-radius: 999px; white-space: nowrap; }
                .m-empty { color: var(--text-secondary, #5E665F); background: var(--bg-card, #fff); border: 1px dashed var(--border-light, #E8E6DE); border-radius: 16px; padding: 18px 16px; font-size: 0.92rem; }
                .m-muted { color: var(--text-secondary, #5E665F); font-size: 0.92rem; }
                .m-search { width: 100%; box-sizing: border-box; font-size: 16px; padding: 13px 16px; border-radius: 14px; border: 1px solid var(--border-light, #E8E6DE); background: var(--bg-card, #fff); margin: 4px 0 14px; outline: none; }
                .m-search:focus { border-color: var(--primary, #1F6B4F); }
                .m-avatar { width: 40px; height: 40px; border-radius: 12px; background: var(--primary, #1F6B4F); color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 800; flex: none; }
                .m-avatar.big { width: 64px; height: 64px; border-radius: 18px; font-size: 1.6rem; margin: 0 auto 10px; }
                .m-full-link { display: block; margin: 28px auto 8px; background: none; border: none; color: var(--text-tertiary, #98A09A); font: inherit; font-size: 0.85rem; text-decoration: underline; padding: 10px; }
                .m-nav { display: flex; background: var(--bg-card, #fff); border-top: 1px solid var(--border-light, #E8E6DE); padding: 6px 8px calc(6px + env(safe-area-inset-bottom, 0px)); }
                .m-nav button { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 3px; border: none; background: none; color: var(--text-tertiary, #98A09A); font: inherit; font-size: 0.72rem; font-weight: 700; padding: 8px 0; border-radius: 12px; }
                .m-nav button.active { color: var(--primary, #1F6B4F); }
                .m-sheet { position: fixed; inset: 0; z-index: 50; display: flex; flex-direction: column; background: var(--bg, #F6F5F1); animation: mSheetIn 0.22s ease-out; }
                @keyframes mSheetIn { from { transform: translateX(24px); opacity: 0; } to { transform: none; opacity: 1; } }
                .m-sheet-bar { padding: calc(8px + env(safe-area-inset-top, 0px)) 8px 4px; }
                .m-back { display: inline-flex; align-items: center; gap: 2px; border: none; background: none; color: var(--primary, #1F6B4F); font: inherit; font-weight: 700; padding: 10px 10px; min-height: 44px; }
                .m-sheet-body { flex: 1; overflow-y: auto; padding: 0 16px calc(28px + env(safe-area-inset-bottom, 0px)); -webkit-overflow-scrolling: touch; }
                .m-sheet-head { text-align: center; padding: 6px 0 14px; }
                .m-sheet-head h1 { margin: 0 0 2px; font-size: 1.5rem; letter-spacing: -0.02em; overflow-wrap: anywhere; }
                .m-chips { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; margin-top: 10px; }
                .m-status { font-size: 0.75rem; font-weight: 800; padding: 5px 11px; border-radius: 999px; background: var(--bg-hover, #EFEEE8); color: var(--text-secondary, #5E665F); }
                .m-status-working { background: #E5EDF6; color: #3C648F; }
                .m-status-completed { background: #E3F0E8; color: #1F6B4F; }
                .m-status-paused { background: #F6ECD9; color: #8A6420; }
                .m-tag { font-size: 0.75rem; padding: 5px 10px; border-radius: 999px; border: 1px solid var(--border-light, #E8E6DE); color: var(--text-secondary, #5E665F); }
                .m-actions { display: flex; gap: 8px; margin-bottom: 8px; }
                .m-action { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 12px 4px; border-radius: 14px; background: var(--bg-card, #fff); border: 1px solid var(--border-light, #E8E6DE); color: var(--primary, #1F6B4F); text-decoration: none; font-size: 0.75rem; font-weight: 700; }
                .m-action:active { background: var(--bg-hover, #EFEEE8); }
                .m-block { background: var(--bg-card, #fff); border: 1px solid var(--border-light, #E8E6DE); border-radius: 16px; margin-top: 14px; overflow: hidden; }
                .m-block > h2 { margin: 0; padding: 14px 16px 6px; font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.07em; color: var(--text-tertiary, #98A09A); font-weight: 800; }
                .m-block > .m-muted { padding: 4px 16px 16px; }
                .m-sum { padding: 4px 16px 8px; }
                .m-bar { height: 6px; background: var(--bg-hover, #EFEEE8); border-radius: 3px; margin: 0 16px 8px; overflow: hidden; }
                .m-bar > div { height: 100%; background: var(--primary, #1F6B4F); border-radius: 3px; }
                .m-note { border-top: 1px solid var(--border-light, #E8E6DE); }
                .m-note-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; padding: 14px 16px; background: none; border: none; font: inherit; font-weight: 600; text-align: left; color: inherit; min-height: 52px; }
                .m-note-head svg { flex: none; color: var(--text-tertiary, #98A09A); transition: transform 0.15s; }
                .m-note-head svg.open { transform: rotate(90deg); }
                .m-note-body { padding: 0 16px 16px; font-size: 0.95rem; line-height: 1.55; overflow-wrap: anywhere; }
                .m-note-body p, .m-note-body ul, .m-note-body ol { margin: 0 0 10px; }
                .m-note-body h1, .m-note-body h2, .m-note-body h3 { font-size: 1.05rem; margin: 12px 0 6px; }
                .m-note-body ol { list-style: none; padding-left: 0; counter-reset: numero; }
                .m-note-body li > ol, .m-note-body li > ul { margin: 4px 0 0; }
                .m-note-body ol > li { counter-increment: numero; position: relative; padding-left: 1.6em; }
                .m-note-body ol > li::before { content: counters(numero, '.') '.'; position: absolute; left: 0; font-weight: 600; color: var(--primary, #1F6B4F); }
                .m-note-body ol ol > li { padding-left: 2.3em; }
                .m-note-body ol ol > li::before { content: counters(numero, '.'); }
                .m-note-body ol ol ol > li { padding-left: 3em; }
                .m-note-body img { max-width: 100%; height: auto; }
                .m-note-body a { color: var(--primary, #1F6B4F); }
                @media (prefers-reduced-motion: reduce) { .m-sheet { animation: none; } }
            `}</style>
        </div>
    );
}
