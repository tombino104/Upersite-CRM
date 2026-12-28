import { useEffect, useRef, useState } from 'react';
import { mailCall, notifyMailChanged } from '../utils/mailClient';
import { MAIL_PACKAGES, SIGN_ONE, SIGN_THREE } from '../utils/mailTemplates';

const accountFields = ({ fromName, signature }) => ({ fromName: fromName || '', signature: signature || '' });

export default function MailValues({ account, values, onChange, onReload }) {
    const [sender, setSender] = useState(() => accountFields(account));
    const [error, setError] = useState('');
    const pending = useRef(null);
    const latest = useRef(null);
    useEffect(() => { latest.current = { account, onReload }; });

    const save = async () => {
        const fields = pending.current;
        if (!fields) return;
        pending.current = null;
        const { dailyLimit, moveToLabel, checkEvery } = latest.current.account;
        try {
            await mailCall('account', { dailyLimit, moveToLabel, checkEvery, ...fields });
            setError('');
            await latest.current.onReload();
            notifyMailChanged();
        } catch (e) { setError(`Non salvato: ${e.message}`); }
    };
    const saveNow = useRef(save);
    useEffect(() => { saveNow.current = save; });
    useEffect(() => () => { saveNow.current(); }, []);
    const setMine = changes => { const next = { ...sender, ...changes }; setSender(next); pending.current = next; };

    const set = changes => onChange({ ...values, ...changes });
    const setPackage = (id, changes) => set({ packages: { ...values?.packages, [id]: { ...values?.packages?.[id], ...changes } } });

    return (
        <div className="mv">
            <section>
                <h4>Pacchetti</h4>
                <div className="mv-pack">
                    <small>[nome-pacchetto]</small><small>[pagine]</small>
                    {Object.entries(MAIL_PACKAGES).map(([id, p]) => [
                        <input key={`${id}-n`} className="cm-field" aria-label={`Nome del pacchetto ${p.label}`} value={values?.packages?.[id]?.label ?? p.label} placeholder={p.label} onChange={e => setPackage(id, { label: e.target.value })} />,
                        <input key={`${id}-p`} className="cm-field" inputMode="numeric" aria-label={`Pagine del pacchetto ${p.label}`} value={values?.packages?.[id]?.pages ?? p.pages} placeholder={String(p.pages)} onChange={e => setPackage(id, { pages: e.target.value })} />,
                    ])}
                </div>
                <p>Cambiano solo nelle email. Il preventivo segue il calcolatore.</p>
            </section>
            <section>
                <h4>Come si accetta</h4>
                <label className="cm-label" htmlFor="mv-one">[accetta] con un prezzo</label>
                <textarea id="mv-one" className="cm-field short" rows={3} value={values?.signOne ?? SIGN_ONE} placeholder={SIGN_ONE} onChange={e => set({ signOne: e.target.value })} />
                <label className="cm-label" htmlFor="mv-three">[accetta] con la scheda confronto</label>
                <textarea id="mv-three" className="cm-field short" rows={3} value={values?.signThree ?? SIGN_THREE} placeholder={SIGN_THREE} onChange={e => set({ signThree: e.target.value })} />
            </section>
            <section>
                <h4>Tu</h4>
                <div className="ml-two">
                    <div><label className="cm-label" htmlFor="mv-name">[mio-nome]</label><input id="mv-name" className="cm-field" value={sender.fromName} placeholder={account.me?.name} onChange={e => setMine({ fromName: e.target.value })} onBlur={save} /></div>
                    <div><label className="cm-label" htmlFor="mv-company">[mia-azienda]</label><input id="mv-company" className="cm-field" value={values?.company ?? account.me?.company ?? ''} placeholder={account.me?.company} onChange={e => set({ company: e.target.value })} /></div>
                    <div><label className="cm-label" htmlFor="mv-phone">[mio-telefono]</label><input id="mv-phone" className="cm-field" value={values?.phone ?? account.me?.phone ?? ''} placeholder={account.me?.phone} onChange={e => set({ phone: e.target.value })} /></div>
                    <div><label className="cm-label" htmlFor="mv-mail">[mia-mail]</label><input id="mv-mail" className="cm-field" value={account.me?.email || ''} disabled title="È la casella Gmail collegata" /></div>
                </div>
                <label className="cm-label" htmlFor="mv-signature">[firma]</label>
                <textarea id="mv-signature" className="cm-field short" rows={3} value={sender.signature} onChange={e => setMine({ signature: e.target.value })} onBlur={save} />
                {error && <div className="cm-error" role="alert">{error}</div>}
            </section>
            <section>
                <h4>Cliente e pagamenti</h4>
                <p style={{ margin: 0 }}>Sono diversi per ogni cliente: si cambiano nella sua scheda. Prezzi e confronto arrivano dal suo preventivo, le date le mette il CRM il giorno dell'invio.</p>
            </section>
        </div>
    );
}
