import { useEffect, useState } from 'react';

// Un secondo clic conferma: niente finestre da chiudere
export default function ConfirmLink({ label, confirm, onConfirm }) {
    const [ask, setAsk] = useState(false);
    useEffect(() => {
        if (!ask) return undefined;
        const timer = setTimeout(() => setAsk(false), 4000);
        return () => clearTimeout(timer);
    }, [ask]);
    return (
        <button type="button" className="cm-link muted" onClick={() => { if (ask) { setAsk(false); onConfirm(); } else setAsk(true); }}>
            {ask ? confirm : label}
        </button>
    );
}
