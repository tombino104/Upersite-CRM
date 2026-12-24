import { useEffect } from 'react';
import { Mail, X } from 'lucide-react';

// Avviso dentro il CRM quando arriva un'email da un cliente: toccandolo si apre la conversazione
const CSS = `
.mail-toast { position: fixed; z-index: 1700; top: calc(16px + env(safe-area-inset-top)); right: 16px; width: min(360px, calc(100vw - 32px)); box-sizing: border-box; display: flex; align-items: center; border-radius: 14px; background: var(--bg-card); color: var(--text-primary); box-shadow: var(--shadow-xl); }
.mail-toast button { border: none; background: none; color: inherit; font: inherit; cursor: pointer; }
.mail-toast-open { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 13px 4px 13px 15px; text-align: left; }
.mail-toast-open svg { flex-shrink: 0; color: var(--primary); }
.mail-toast-open span { min-width: 0; }
.mail-toast-open b, .mail-toast-open small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mail-toast-open b { font-size: .9rem; }
.mail-toast-open small { font-size: .8rem; color: var(--text-secondary); }
.mail-toast-x { width: 40px; height: 48px; display: grid; place-items: center; color: var(--text-secondary) !important; }
`;

export default function MailToast({ mail, unread, onOpen, onClose }) {
    useEffect(() => {
        const timer = setTimeout(onClose, 9000);
        return () => clearTimeout(timer);
    }, [mail.id, onClose]);
    return (
        <div className="mail-toast" role="status">
            <style>{CSS}</style>
            <button type="button" className="mail-toast-open" onClick={() => onOpen(mail.customerId)}>
                <Mail size={20} aria-hidden="true" />
                <span><b>Nuova email da {mail.name}</b><small>{mail.subject || 'Senza oggetto'}{unread > 1 ? ` · ${unread} da leggere` : ''}</small></span>
            </button>
            <button type="button" className="mail-toast-x" aria-label="Chiudi" onClick={onClose}><X size={16} /></button>
        </div>
    );
}
