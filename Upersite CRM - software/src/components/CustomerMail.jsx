import MAIL_CSS from './mailCss';
import MailConversation from './MailConversation';
import { sendsQuote, sequenceProblem, sequencesOf } from '../utils/sequences';

// Scheda "Email" del cliente: la stessa casella della finestra Email, ma solo con lui.
// Le email vivono sul server: qui non passano dal pulsante "Salva" della scheda.

// sequence, onSequence: per un cliente nuovo, la sequenza che parte appena lo si aggiunge
export default function CustomerMail({ form, isNew, settings, onUpdate, onOpenMail, sequence, onSequence, onCustomizeQuote }) {
    const sequences = isNew ? sequencesOf(settings).filter(s => !sequenceProblem(s)) : [];
    return (
        <div className="mb-card">
            <style>{MAIL_CSS}</style>
            {isNew ? (
                <div className="mb-empty mb-first">
                    <p>Potrai scrivergli appena lo aggiungi.</p>
                    {sequences.length > 0 && (
                        <label>Quando lo aggiungi, avvia
                            <select className="cm-field cm-pick" style={{ maxWidth: 220 }} value={sequence?.id || ''} onChange={e => onSequence(sequences.find(s => s.id === e.target.value) || null)}>
                                <option value="">nessuna sequenza</option>
                                {sequences.map(s => <option key={s.id} value={s.id} disabled={sendsQuote(s)}>{s.name || 'Senza nome'}{sendsQuote(s) ? ' (prima serve il preventivo)' : ''}</option>)}
                            </select>
                        </label>
                    )}
                </div>
            ) : <MailConversation embedded customer={form} settings={settings} onOpenAccount={onOpenMail} onUpdateCustomer={(id, updates) => onUpdate(updates)} onCustomizeQuote={onCustomizeQuote} />}
        </div>
    );
}
