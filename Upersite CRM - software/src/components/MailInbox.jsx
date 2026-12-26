import { useMemo, useState } from 'react';
import { Clock, Mail, MessageCircleReply, PenLine, Plus, RefreshCw, Search, TriangleAlert } from 'lucide-react';
import MailConversation from './MailConversation';
import MailNew from './MailNew';
import { newProspect } from '../utils/leads';
import { generateId } from '../utils/storage';
import { PushHint } from './PushToggle';
import { mailCall, notifyMailChanged, shortDate, useMailSync } from '../utils/mailClient';
import CustomerLogo from './CustomerLogo';

// Casella di posta: a sinistra i clienti con cui ti scrivi, a destra la conversazione e la risposta.

const PREFIX = { out: 'Tu: ', draft: 'Bozza: ' };
const matches = (customer, words) => {
    const text = [customer.name, customer.company, customer.email, ...(customer.extraEmails || [])].join(' ').toLowerCase();
    return words.every(w => text.includes(w));
};

// ── Elenco delle conversazioni ──

function Row({ row, customer, selected, tz, onSelect }) {
    return (
        <button type="button" className={`mb-row${selected ? ' on' : ''}${row.unread ? ' unread' : ''}`} aria-current={selected} onClick={() => onSelect(customer.id)}>
            <i aria-hidden="true"><CustomerLogo customer={customer} letters={2} /></i>
            <b>{customer.name || 'Senza nome'}</b>
            <time>{shortDate(row.at, tz)}</time>
            <span>{row.at ? `${PREFIX[row.dir] || ''}${row.snippet || row.subject || 'Senza testo'}` : customer.email || 'Nessun indirizzo'}</span>
            {row.problems > 0 ? <em className="bad" title="Da controllare"><TriangleAlert size={14} /></em>
                : row.unread > 0 ? <em className="new" aria-label={`${row.unread} da leggere`}>{row.unread}</em>
                    : row.scheduled > 0 ? <em title="Ha un'email in programma"><Clock size={14} /></em>
                        : row.drafts > 0 && <em title="Ha una bozza"><PenLine size={14} /></em>}
        </button>
    );
}

export default function MailInbox({ state, customers, settings, customerId, onSelect, action, onActionDone, onOpenCustomer, onOpenAccount, onUpdateCustomer, onAddCustomer, onWrite, onCustomizeQuote }) {
    const [writing, setWriting] = useState(false);
    const [query, setQuery] = useState('');
    const [onlyUnread, setOnlyUnread] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const { account, inbox, conversations, tz } = state;
    const byId = useMemo(() => new Map(customers.map(c => [String(c.id), c])), [customers]);

    useMailSync(account.canRead);
    const refresh = async () => {
        setRefreshing(true);
        try { await mailCall('sync', { force: true }); } catch { /* l'errore arriva con lo stato della casella */ }
        notifyMailChanged();
        setRefreshing(false);
    };

    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const rows = conversations.map(row => ({ row, customer: byId.get(row.customerId) })).filter(r => r.customer && (!words.length || matches(r.customer, words)));
    const unreadCount = conversations.filter(r => r.unread && byId.has(r.customerId)).length;
    const shown = onlyUnread && !words.length ? rows.filter(r => r.row.unread || String(customerId) === r.row.customerId) : rows;
    const present = new Set(rows.map(r => r.row.customerId));
    // Cercando si trovano anche i clienti a cui non hai ancora scritto
    const others = words.length ? customers.filter(c => !c.archivedAt && !present.has(String(c.id)) && matches(c, words)).slice(0, 20) : [];
    const selected = !writing && customerId ? byId.get(String(customerId)) : null;
    const select = id => { setWriting(false); onSelect(id); };
    const write = (id, address) => { setWriting(false); setQuery(''); onWrite(id, address); };
    const createContact = (name, email) => {
        const customer = newProspect(generateId, { name, email });
        onAddCustomer(customer);
        write(customer.id, email);
    };
    const addAddress = (customer, address) => {
        const others = (customer.extraEmails || []).filter(Boolean);
        onUpdateCustomer(customer.id, String(customer.email || '').trim() ? { extraEmails: [...others, address] } : { email: address });
        write(customer.id, address);
    };

    return (
        <div className={`mb${selected || writing ? ' reading' : ''}`}>
            <aside className="mb-side">
                <div className="mb-search">
                    <label><Search size={15} aria-hidden="true" /><input type="search" value={query} placeholder="Cerca un cliente" aria-label="Cerca un cliente" onChange={e => setQuery(e.target.value)} /></label>
                    <button type="button" className="mb-icon mb-plus" title="Nuova email" aria-label="Nuova email" aria-pressed={writing} onClick={() => setWriting(true)}><Plus size={19} /></button>
                    {account.canRead && <button type="button" className={`mb-icon${refreshing || inbox.importing ? ' spin' : ''}`} title="Controlla la posta" aria-label="Controlla la posta" disabled={refreshing} onClick={refresh}><RefreshCw size={16} /></button>}
                </div>
                {unreadCount > 0 && !words.length && (
                    <div className="mb-filter cm-chips">
                        <button type="button" className={`cm-chip${onlyUnread ? '' : ' on'}`} aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}>Tutte</button>
                        <button type="button" className={`cm-chip${onlyUnread ? ' on' : ''}`} aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}>Da leggere ({unreadCount})</button>
                    </div>
                )}
                {!account.canRead && (
                    <div className="mb-notice">
                        <b>{account.ready ? 'Ricollega Gmail per ricevere qui le risposte' : account.lost ? 'Google ha scollegato Gmail' : 'Collega Gmail per usare la casella'}</b>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAccount('account')}><Mail size={14} /> {account.ready || account.lost ? 'Ricollega' : 'Collega'}</button>
                    </div>
                )}
                {account.canRead && <PushHint />}
                {inbox.importing > 0 && account.canRead && <p className="mb-note" role="status">Copio le conversazioni passate: {inbox.importing} {inbox.importing === 1 ? 'indirizzo' : 'indirizzi'} da fare.</p>}
                {inbox.error && account.canRead && <p className="mb-note bad" role="alert">{inbox.error}</p>}
                <div className="mb-list">
                    {shown.map(({ row, customer }) => <Row key={row.customerId} row={row} customer={customer} tz={tz} selected={customer === selected} onSelect={select} />)}
                    {others.length > 0 && <h4>Altri clienti</h4>}
                    {others.map(c => <Row key={c.id} row={{ at: '' }} customer={c} tz={tz} selected={c === selected} onSelect={select} />)}
                    {!shown.length && !others.length && <p className="mb-empty">{words.length ? 'Nessun cliente trovato.' : 'Nessuna conversazione. Premi + per scrivere la prima email.'}</p>}
                </div>
            </aside>
            {writing ? (
                <MailNew customers={customers} written={new Set(conversations.map(r => r.customerId))} onWrite={write} onCreate={createContact} onAddAddress={addAddress} onBack={() => setWriting(false)} />
            ) : selected ? (
                <MailConversation key={selected.id} customer={selected} settings={settings} onBack={() => onSelect(null)} onOpenCustomer={onOpenCustomer} onOpenAccount={onOpenAccount} onUpdateCustomer={onUpdateCustomer} action={action} onActionDone={onActionDone} onCustomizeQuote={onCustomizeQuote} />
            ) : (
                <section className="mb-main mb-blank"><MessageCircleReply size={30} aria-hidden="true" /><p>Scegli una conversazione</p></section>
            )}
        </div>
    );
}
