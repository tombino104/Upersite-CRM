import { useState, useEffect, memo } from 'react';
import logoUrl from '../assets/logo.svg';
import { fetchAuthStatus, serverLogin, setMasterPassword } from '../utils/storage';
import { passkeySupported, passkeyAvailable, passkeyLogin } from '../utils/passkey';

const LoginCard = memo(({ 
    onLogin, isSetup, needsUsernameSetup, shake, triggerShake,
    showReset, setShowReset
}) => {
    // Primo avvio o installazione senza nome utente: va scelto insieme alla password
    const askNewUsername = isSetup || needsUsernameSetup;
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    // Il pulsante compare solo se il dispositivo lo permette e almeno un dispositivo è stato attivato
    const [canUsePasskey, setCanUsePasskey] = useState(false);

    useEffect(() => {
        if (isSetup) return;
        Promise.all([passkeySupported(), passkeyAvailable()]).then(([supported, available]) => setCanUsePasskey(supported && available));
    }, [isSetup]);

    const handlePasskey = async () => {
        if (busy) return;
        setError('');
        setBusy(true);
        try {
            // Senza password: la cifratura di eventuali credenziali in chiaro avverrà al prossimo accesso con password
            if (await passkeyLogin()) onLogin(null);
        } catch (err) {
            setError(err.message);
            triggerShake();
        } finally {
            setBusy(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (busy) return;
        setError('');
        if (askNewUsername && username.trim().length < 2) {
            setError('Il nome utente deve avere almeno 2 caratteri');
            triggerShake();
            return;
        }
        if (isSetup) {
            if (password.length < 4) {
                setError('La password deve avere almeno 4 caratteri');
                triggerShake();
                return;
            }
            if (password !== confirmPassword) {
                setError('Le password non corrispondono');
                triggerShake();
                return;
            }
            setBusy(true);
            try {
                // Primo avvio: il server accetta la creazione della password, poi si entra come al solito
                await setMasterPassword(password);
                const result = await serverLogin(password, username);
                if (result.ok) {
                    onLogin(password);
                } else {
                    setError(result.error || 'Accesso non riuscito');
                    triggerShake();
                }
            } catch (err) {
                // Un errore imprevisto non deve lasciare la schermata ferma e senza spiegazioni
                console.error('Creazione password non riuscita:', err);
                setError(`Impossibile creare la password: ${err?.message || 'errore imprevisto'}`);
                triggerShake();
            } finally {
                setBusy(false);
            }
        } else {
            setBusy(true);
            const result = await serverLogin(password, username);
            setBusy(false);
            if (result.ok) {
                onLogin(password);
            } else if (result.status === 429) {
                setError(`Troppi tentativi: riprova tra ${result.retryAfter || 15} secondi`);
                triggerShake();
                setPassword('');
            } else if (result.status === 401) {
                setError('Nome utente o password errati');
                triggerShake();
                setPassword('');
            } else {
                setError(result.error || 'Accesso non riuscito');
                triggerShake();
            }
        }
    };

    return (
        <div className={`login-card ${shake ? 'login-shake' : ''}`}>
            <div className="login-logo">
                <img className="login-logo-icon" src={logoUrl} alt="" />
                <h1 className="login-title">Upersite CRM</h1>
                <p className="login-subtitle">
                    {isSetup ? 'Crea nome utente e password master' : needsUsernameSetup ? 'Scegli un nome utente per i prossimi accessi' : 'Inserisci nome utente e password per accedere'}
                </p>
            </div>

            <form onSubmit={handleSubmit} className="login-form">
                <div className="login-field">
                    <label className="input-label">Nome utente</label>
                    <input
                        type="text"
                        name="username"
                        className="input login-input"
                        value={username}
                        onChange={e => setUsername(e.target.value)}
                        placeholder="nome utente"
                        autoFocus
                        autoComplete="username"
                    />
                </div>

                <div className="login-field">
                    <label className="input-label">Password</label>
                    <input
                        type="password"
                        className="input login-input"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        placeholder="••••••••"
                        name="password"
                        autoComplete={isSetup ? "new-password" : "current-password"}
                    />
                </div>

                {isSetup && (
                    <div className="login-field animate-fade-in-up">
                        <label className="input-label">Conferma Password</label>
                        <input
                            type="password"
                            className="input login-input"
                            value={confirmPassword}
                            onChange={e => setConfirmPassword(e.target.value)}
                            placeholder="••••••••"
                            autoComplete="new-password"
                        />
                    </div>
                )}

                {error && (
                    <div className="login-error animate-fade-in-up">
                        <span>⚠</span> {error}
                    </div>
                )}

                <button type="submit" className="btn btn-primary login-btn" disabled={busy}>
                    {isSetup ? 'Crea Accesso' : 'Accedi'}
                    <span className="login-btn-arrow">→</span>
                </button>

                {canUsePasskey && !isSetup && (
                    <button type="button" className="btn btn-ghost login-passkey-btn" onClick={handlePasskey} disabled={busy}>
                        👆 Accedi con Touch ID / Face ID
                    </button>
                )}
            </form>

            {!isSetup && (
                <div className="login-reset-section">
                    {showReset ? (
                        <div className="login-reset-confirm animate-fade-in-up">
                            <p className="login-reset-warning">Per motivi di sicurezza la password non si può resettare dall'app. Dal computer su cui gira il server esegui "npm run reset-password" (con Docker: docker exec upersite-crm node server/reset-password.js), poi riapri il CRM e creane una nuova. I dati dei clienti saranno mantenuti, ma le password nella sezione Accessi, cifrate con la vecchia password, resteranno illeggibili finché non reimposterai la stessa password di prima.</p>
                            <div className="login-reset-buttons">
                                <button className="btn btn-ghost btn-sm" onClick={() => setShowReset(false)}>Chiudi</button>
                            </div>
                        </div>
                    ) : (
                        <button className="login-reset-btn" onClick={() => setShowReset(true)}>
                            Password dimenticata?
                        </button>
                    )}
                </div>
            )}
        </div>
    );
});

export default function Login({ onLogin }) {
    const [shake, setShake] = useState(false);
    const [showReset, setShowReset] = useState(false);
    // null = in attesa di leggere la password master dal file dati
    const [isSetup, setIsSetup] = useState(null);
    // Password già creata ma senza nome utente (installazioni precedenti)
    const [needsUsernameSetup, setNeedsUsernameSetup] = useState(false);

    useEffect(() => {
        fetchAuthStatus().then(status => {
            setNeedsUsernameSetup(!!status && !status.setup && !status.hasUsername);
            setIsSetup(status ? status.setup : false);
        });
    }, []);

    const triggerShake = () => {
        setShake(true);
        setTimeout(() => setShake(false), 600);
    };

    return (
        <div className="login-screen">
            {isSetup !== null && (
                <LoginCard
                    onLogin={onLogin}
                    isSetup={isSetup}
                    needsUsernameSetup={needsUsernameSetup}
                    shake={shake}
                    triggerShake={triggerShake}
                    showReset={showReset}
                    setShowReset={setShowReset}
                />
            )}

            <style>{`
        .login-screen {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--bg);
          position: relative;
          overflow: hidden;
          contain: strict;
        }

        .login-card {
          background: rgba(255,255,255,0.95);
          border: 1px solid rgba(255,255,255,0.8);
          border-radius: var(--radius-2xl);
          padding: 48px 40px;
          width: 100%;
          max-width: 420px;
          box-shadow: 0 20px 60px rgba(31, 107, 79, 0.08), 0 1px 3px rgba(0,0,0,0.04);
          animation: fadeInScale 0.6s var(--ease-spring);
          position: relative;
          z-index: 10;
          transform: translateZ(0);
          backface-visibility: hidden;
        }

        .login-shake { animation: shake 0.5s var(--ease-out); }

        .login-logo { text-align: center; margin-bottom: 32px; }

        .login-logo-icon {
          width: 64px; height: 64px;
          display: inline-block;
          border-radius: 15px;
          margin-bottom: 16px;
          box-shadow: 0 8px 24px rgba(10, 10, 10, 0.3);
        }

        .login-title { font-size: 1.5rem; font-weight: 800; color: var(--text-primary); margin-bottom: 4px; }
        .login-subtitle { font-size: 0.875rem; color: var(--text-secondary); }
        .login-form { display: flex; flex-direction: column; gap: 16px; }
        .login-field { display: flex; flex-direction: column; }

        .login-input {
          padding: 14px 16px;
          font-size: 1rem;
          border-radius: var(--radius-md);
          background: rgba(241, 240, 234, 1);
          border: 2px solid transparent;
          transition: border-color 0.1s, background 0.1s;
          transform: translateZ(0);
        }
        .login-input:focus {
          border-color: var(--primary-light);
          background: #fff;
          outline: none;
        }

        .login-error {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 10px 14px;
          background: var(--danger-bg);
          color: var(--danger);
          border-radius: var(--radius-md);
          font-size: 0.8125rem;
          font-weight: 500;
        }

        .login-btn {
          margin-top: 8px; padding: 14px;
          font-size: 1rem; border-radius: var(--radius-md);
        }

        .login-passkey-btn {
          justify-content: center; padding: 12px;
          border-radius: var(--radius-md);
          border: 1px solid var(--border-light);
        }

        .login-btn-arrow { transition: transform var(--duration-normal) var(--ease-out); }
        .login-btn:hover .login-btn-arrow { transform: translateX(4px); }

        .login-reset-section {
          margin-top: 20px;
          text-align: center;
        }

        .login-reset-btn {
          border: none;
          background: none;
          color: var(--text-tertiary);
          font-family: var(--font);
          font-size: 0.8125rem;
          cursor: pointer;
          transition: color var(--duration-fast);
        }

        .login-reset-btn:hover {
          color: var(--primary);
        }

        .login-reset-confirm {
          padding: 14px;
          background: var(--danger-bg);
          border-radius: var(--radius-md);
        }

        .login-reset-warning {
          font-size: 0.8125rem;
          color: var(--danger);
          margin-bottom: 12px;
        }

        .login-reset-buttons {
          display: flex;
          gap: 8px;
          justify-content: center;
        }
      `}</style>
        </div>
    );
}
