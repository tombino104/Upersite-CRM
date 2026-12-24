import MAIL_CSS from './mailCss';
import MailConversation from './MailConversation';

// Scheda "Email" del cliente: la stessa casella della finestra Email, ma solo con lui.
// Le email vivono sul server: qui non passano dal pulsante "Salva" della scheda.

export default function CustomerMail({ form, isNew, settings, onUpdate, onOpenMail }) {
    return (
        <div className="mb-card">
            <style>{MAIL_CSS}</style>
            {isNew ? <p className="mb-empty">Salva prima la scheda: poi da qui potrai scrivere al cliente.</p>
                : <MailConversation embedded customer={form} settings={settings} onOpenAccount={onOpenMail} onUpdateCustomer={(id, updates) => onUpdate(updates)} />}
        </div>
    );
}
