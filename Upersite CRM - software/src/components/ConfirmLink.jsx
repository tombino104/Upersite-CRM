import { useEffect, useState } from 'react';

// Un secondo clic conferma: niente finestre da chiudere
export default function ConfirmLink({ label, confirm, onConfirm, icon: Icon }) {
    const [ask, setAsk] = useState(false);
    useEffect(() => {
        if (!ask) return undefined;
        const timer = setTimeout(() => setAsk(false), 4000);
        return () => clearTimeout(timer);
    }, [ask]);
    return (
        <button type="button" className={Icon && !ask ? 'me-ico' : 'cm-link muted'} title={Icon && !ask ? label : undefined} aria-label={Icon && !ask ? label : undefined} onClick={() => { if (ask) { setAsk(false); onConfirm(); } else setAsk(true); }}>
            {ask ? confirm : Icon ? <Icon size={18} aria-hidden="true" /> : label}
        </button>
    );
}
