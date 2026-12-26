import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, PenLine, UserPlus } from 'lucide-react';
import CustomerLogo from './CustomerLogo';
import { isMailAddress } from '../utils/mailTemplates';

const RESULTS = 40;
const plain = text => String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const addressesOf = customer => [...new Set([customer.email, ...(customer.extraEmails || [])].map(a => String(a || '').trim()).filter(Boolean))];

function People({ people, note, onPick }) {
    return people.slice(0, RESULTS).map(({ customer, address }) => (
        <button key={`${customer.id}-${address}`} type="button" className="mb-row" onClick={() => onPick(customer, address)}>
            <i aria-hidden="true"><CustomerLogo customer={customer} letters={2} /></i>
            <b>{customer.name || 'Senza nome'}</b>
            <time>{customer.archivedAt ? 'In archivio' : ''}</time>
            <span>{note || address || 'Manca l\'indirizzo email'}</span>
        </button>
    ));
}

function NewContact({ address, onCreate, onLink }) {
    const [name, setName] = useState('');
    return (
        <form className="mn-new" onSubmit={e => { e.preventDefault(); onCreate(name.trim() || address, address); }}>
            <b>{address} non è ancora nel CRM</b>
            <label htmlFor="mn-name">Come si chiama?</label>
            <input id="mn-name" className="cm-field" autoComplete="off" value={name} placeholder={address} onChange={e => setName(e.target.value)} />
            <div className="mn-actions">
                <button type="submit" className="btn btn-primary"><UserPlus size={16} aria-hidden="true" /> Crea la scheda e scrivi</button>
                <button type="button" className="btn btn-secondary" onClick={onLink}>È di un cliente che ho già</button>
            </div>
            <small>La scheda nasce tra i prospect.</small>
        </form>
    );
}

function MissingAddress({ customer, onSave, onBack }) {
    const [address, setAddress] = useState('');
    const ready = isMailAddress(address.trim());
    return (
        <form className="mn-new" onSubmit={e => { e.preventDefault(); if (ready) onSave(address.trim()); }}>
            <b>Nella scheda di {customer.name || 'questo cliente'} manca l&apos;indirizzo</b>
            <label htmlFor="mn-address">Indirizzo email</label>
            <input id="mn-address" className="cm-field" type="email" autoFocus autoComplete="off" value={address} onChange={e => setAddress(e.target.value)} />
            <div className="mn-actions">
                <button type="submit" className="btn btn-primary" disabled={!ready}><PenLine size={16} aria-hidden="true" /> Salva e scrivi</button>
                <button type="button" className="btn btn-secondary" onClick={onBack}>Indietro</button>
            </div>
        </form>
    );
}

export default function MailNew({ customers, written, onWrite, onCreate, onAddAddress, onBack }) {
    const [query, setQuery] = useState('');
    const [linking, setLinking] = useState('');
    const [noAddress, setNoAddress] = useState(null);
    const typed = query.trim();
    const wanted = plain(typed);
    const people = useMemo(() => customers
        .flatMap(customer => (addressesOf(customer).length ? addressesOf(customer) : ['']).map(address => ({ customer, address })))
        .sort((a, b) => plain(a.customer.name).localeCompare(plain(b.customer.name), 'it')), [customers]);
    const found = people.filter(({ customer, address }) => (wanted
        ? [customer.name, customer.company, address].some(text => plain(text).includes(wanted)) && (!customer.archivedAt || plain(address) === wanted)
        : !customer.archivedAt));
    const isNew = !linking && isMailAddress(typed) && !people.some(p => plain(p.address) === wanted);
    const fresh = found.filter(p => !written.has(String(p.customer.id)));
    const others = found.filter(p => written.has(String(p.customer.id)));
    const cards = found.filter((p, i) => found.findIndex(o => o.customer === p.customer) === i);
    const pick = (customer, address) => (address ? onWrite(customer.id, address) : setNoAddress(customer));

    return (
        <section className="mb-main" aria-label="Nuova email">
            <div className="mb-head">
                <button type="button" className="mb-back mn-back" onClick={linking ? () => { setQuery(linking); setLinking(''); } : onBack} aria-label={linking ? 'Indietro' : 'Torna all\'elenco'}>{linking ? <ChevronLeft size={18} /> : <ArrowLeft size={18} />}</button>
                <h3>{linking ? `Di chi è ${linking}?` : 'Nuova email'}</h3>
            </div>
            <div className="mn">
                {noAddress ? <MissingAddress customer={noAddress} onBack={() => setNoAddress(null)} onSave={address => onAddAddress(noAddress, address)} /> : (<>
                    <input key={linking} className="cm-field mn-to" autoFocus autoComplete="off" autoCapitalize="none" spellCheck="false" value={query} aria-label={linking ? 'Cerca il cliente' : 'A chi scrivi?'}
                        placeholder={linking ? 'Cerca il cliente' : 'Nome o indirizzo email'} onChange={e => setQuery(e.target.value)} />
                    {isNew && <NewContact key={typed} address={typed} onCreate={onCreate} onLink={() => { setLinking(typed); setQuery(''); }} />}
                    <div className="mn-list">
                        {linking ? <People people={cards} note={`Aggiungi ${linking}`} onPick={customer => onAddAddress(customer, linking)} /> : (<>
                            {fresh.length > 0 && <h4>Ancora nessuna email</h4>}
                            <People people={fresh} onPick={pick} />
                            {others.length > 0 && <h4>Vi siete già scritti</h4>}
                            <People people={others} onPick={pick} />
                        </>)}
                        {!found.length && !isNew && <p className="mb-empty">{linking || !wanted ? 'Nessun cliente trovato.' : 'Nessun cliente trovato. Per un contatto nuovo scrivi il suo indirizzo email.'}</p>}
                    </div>
                </>)}
            </div>
        </section>
    );
}
