// Touch ID / Face ID nel browser (WebAuthn). La parte server è in server/passkeys.js.
import { CRM_REQUEST_HEADERS } from './storage';

const toBase64Url = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const fromBase64Url = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

// true se questo dispositivo ha un sensore (o il codice di sblocco) e l'indirizzo è sicuro (HTTPS o localhost)
export async function passkeySupported() {
    try {
        return !!window.isSecureContext && !!window.PublicKeyCredential
            && await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch {
        return false;
    }
}

export function deviceName() {
    const ua = navigator.userAgent;
    if (/iPhone/.test(ua)) return 'iPhone';
    if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
    if (/Macintosh/.test(ua)) return 'Mac';
    if (/Android/.test(ua)) return 'Android';
    if (/Windows/.test(ua)) return 'PC Windows';
    return 'Dispositivo';
}

async function call(action, body) {
    let response;
    try {
        response = await fetch(`/api/auth/passkey/${action}`, body === undefined
            ? undefined
            : { method: 'POST', headers: CRM_REQUEST_HEADERS, body: JSON.stringify(body) });
    } catch {
        throw new Error('Il server del CRM non risponde');
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
        if (response.status === 429) throw new Error(`Troppi tentativi: riprova tra ${result.retryAfter || 15} secondi`);
        throw new Error(result.error || 'Operazione non riuscita');
    }
    return result;
}

// Messaggi del browser tradotti; null = l'utente ha annullato
function browserError(err) {
    if (err?.name === 'NotAllowedError' || err?.name === 'AbortError') return null;
    if (err?.name === 'InvalidStateError') return new Error('Questo dispositivo è già attivato');
    return new Error(`Il dispositivo non ha completato l'operazione: ${err?.message || 'errore imprevisto'}`);
}

// true se per questo indirizzo c'è almeno una passkey valida
export async function passkeyAvailable() {
    try { return !!(await call('status')).available; } catch { return false; }
}

// Accesso. true = entrato, false = annullato; altrimenti errore
export async function passkeyLogin() {
    const options = await call('login-options', {});
    let credential;
    try {
        credential = await navigator.credentials.get({
            publicKey: {
                challenge: fromBase64Url(options.challenge),
                rpId: options.rpId,
                userVerification: 'required',
                timeout: 60000,
            },
        });
    } catch (err) {
        const error = browserError(err);
        if (error) throw error;
        return false;
    }
    await call('login', {
        id: toBase64Url(credential.rawId),
        clientDataJSON: toBase64Url(credential.response.clientDataJSON),
        authenticatorData: toBase64Url(credential.response.authenticatorData),
        signature: toBase64Url(credential.response.signature),
    });
    return true;
}

// Attiva questo dispositivo. true = attivato, false = annullato; altrimenti errore
export async function registerPasskey(password) {
    const options = await call('register-options', { password });
    let credential;
    try {
        credential = await navigator.credentials.create({
            publicKey: {
                challenge: fromBase64Url(options.challenge),
                rp: { id: options.rpId, name: 'Upersite CRM' },
                user: { id: fromBase64Url(options.userId), name: 'Upersite CRM', displayName: 'Upersite CRM' },
                pubKeyCredParams: options.algorithms.map(alg => ({ type: 'public-key', alg })),
                // Tutte le passkey hanno lo stesso utente: registrando di nuovo lo stesso dispositivo
                // la vecchia verrebbe sostituita, quindi si escludono quelle già presenti
                excludeCredentials: options.exclude.map(id => ({ type: 'public-key', id: fromBase64Url(id) })),
                authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' },
                attestation: 'none',
                timeout: 60000,
            },
        });
    } catch (err) {
        const error = browserError(err);
        if (error) throw error;
        return false;
    }
    const { response } = credential;
    const publicKey = response.getPublicKey?.();
    if (!publicKey) throw new Error('Questo browser è troppo vecchio per attivare Touch ID / Face ID: aggiornalo');
    await call('register', {
        id: toBase64Url(credential.rawId),
        clientDataJSON: toBase64Url(response.clientDataJSON),
        authenticatorData: toBase64Url(response.getAuthenticatorData()),
        publicKey: toBase64Url(publicKey),
        algorithm: response.getPublicKeyAlgorithm(),
        name: deviceName(),
    });
    return true;
}

export const listPasskeys = async () => (await call('list')).passkeys;
export const removePasskey = (id) => call('remove', { id });
