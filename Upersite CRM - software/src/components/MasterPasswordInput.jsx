import { getMasterUsername } from '../utils/storage';

// Campo della password master fatto per i gestori di password (iCloud, Chrome, 1Password…): propongono quella salvata
// solo se riconoscono il campo e trovano accanto il nome utente, che qui è nascosto. Va messo dentro un <form>.
function HiddenUsername() {
    return <input type="text" name="username" autoComplete="username" value={getMasterUsername() || ''} readOnly tabIndex={-1} aria-hidden="true" style={{ position: 'absolute', width: 1, height: 1, padding: 0, border: 0, opacity: 0, pointerEvents: 'none' }} />;
}

export default function MasterPasswordInput({ className = 'input', ...props }) {
    return (
        <>
            <HiddenUsername />
            <input type="password" name="password" autoComplete="current-password" aria-label="Password master" className={className} {...props} />
        </>
    );
}
