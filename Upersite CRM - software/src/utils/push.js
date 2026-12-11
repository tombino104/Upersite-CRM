// Notifiche push nel browser. La parte server è in server/push.js.
import { CRM_REQUEST_HEADERS } from './storage';

const fromBase64Url = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

// Serve un browser con service worker e notifiche, e un indirizzo sicuro (https o localhost)
export function pushSupported() {
    return typeof window !== 'undefined' && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function call(action, body) {
    let response;
    try {
        response = await fetch(`/api/push/${action}`, body === undefined ? undefined : { method: 'POST', headers: CRM_REQUEST_HEADERS, body: JSON.stringify(body) });
    } catch {
        throw new Error('Il server del CRM non risponde');
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Operazione non riuscita');
    return result;
}

export const pushStatus = () => call('status');
export const setPushHour = (hour) => call('settings', { hour });
export const sendPushTest = () => call('test', {});

// Il dispositivo è già iscritto? (permesso dato + iscrizione presente)
export async function isSubscribedHere() {
    if (!pushSupported() || Notification.permission !== 'granted') return false;
    const registration = await navigator.serviceWorker.getRegistration('/');
    return !!(registration && await registration.pushManager.getSubscription());
}

export async function enablePush() {
    if (!pushSupported()) throw new Error('Questo browser o questo indirizzo non supporta le notifiche push (serve https o localhost)');
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Permesso negato: abilita le notifiche per questo sito nelle impostazioni del browser');
    const { publicKey } = await call('status');
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64Url(publicKey) });
    }
    return call('subscribe', { subscription: subscription.toJSON() });
}

export async function disablePush() {
    const registration = await navigator.serviceWorker.getRegistration('/');
    const subscription = registration && await registration.pushManager.getSubscription();
    if (!subscription) return pushStatus();
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    return call('unsubscribe', { endpoint });
}
