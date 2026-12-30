// Preventivo veloce: usa la pagina del calcolatore, nascosta, così prezzi, voci e PDF sono gli stessi.
import { filesOfQuote } from './calcQuotes';
import { deleteQuote, generateId, uploadQuote } from './storage';
import { cleanNames, getActiveListino } from './calcListino';
import { getCalcCosts, getWorks } from './calcCosts';

const LOAD_MS = 20000;
const nothing = () => {};

// Apre una copia nascosta del calcolatore: { ready → api della pagina, close }. Non tocca quella che stai usando
export function openHiddenCalculator(settings) {
    const frame = document.createElement('iframe');
    Object.assign(frame, { title: 'Calcolatore', tabIndex: -1 });
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;height:800px;border:0;visibility:hidden';
    const ready = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Il calcolatore non risponde: riprova')), LOAD_MS);
        // La pagina lo cerca sul suo iframe prima che in window.UpersiteCalcHost
        frame.crmHost = {
            getListino: () => getActiveListino(settings), getCosts: () => getCalcCosts(settings.calc), getWorks: () => getWorks(settings.calc || {}), getRound: () => settings.calc?.round || 0,
            getDocument: () => settings.calc?.document || null, getNames: () => cleanNames(settings.calcNames),
            saveCalcSettings: nothing, restoreCalcSettings: nothing, attachToCustomer: nothing, openSettings: nothing,
            ready: api => { clearTimeout(timer); resolve(api); },
        };
    });
    frame.src = '/calcolatore/index.html';
    document.body.appendChild(frame);
    return { ready, close: () => frame.remove() };
}

export const quoteClient = (customer) => ({
    client: customer.name || '', contact: [customer.company, customer.phone && `Tel: ${customer.phone}`].filter(Boolean).join(' · '),
});

export async function makeCompareFile(settings, quote, customerName) {
    const hidden = openHiddenCalculator(settings);
    try {
        const api = await hidden.ready;
        if (!api.openConfig(quote.config, null, '', null)) throw new Error('Questo preventivo non si apre nel calcolatore');
        return await saveQuoteFile(api, 'pdf', customerName);
    } finally { hidden.close(); }
}

// ── Dal calcolatore alla scheda del cliente ──

export const quoteTotal = (payload) => Math.round((Number(payload.quote.totals.total) || 0) * 100) / 100;

export const calcConfigFrom = (payload, quoteFileId = null) => ({
    id: generateId(), attachedAt: new Date().toISOString(), configName: payload.configName || null, config: payload.config,
    quote: payload.quote, hours: payload.hours, margin: payload.margin, offers: payload.offers, quoteFileId, ...(quoteFileId ? { quoteFileIds: [quoteFileId] } : {}),
});

export async function filesWithoutQuote(customer, quote) {
    const old = filesOfQuote(customer, quote);
    await Promise.all(old.filter(f => f.storedPath).map(f => deleteQuote(f.storedPath)));
    return (customer.files || []).filter(f => !old.includes(f));
}

// Genera il file (pdf o docx) e lo mette nella cartella Preventivi: restituisce la voce per customer.files
export async function saveQuoteFile(api, kind, customerName) {
    const { blob, name } = await api.makeFile(kind);
    const storedPath = await uploadQuote(blob, name, customerName);
    return { id: generateId(), name: storedPath.split('/').pop(), size: blob.size, type: blob.type, storedPath, uploadedAt: new Date().toISOString(), isQuote: true, quoteStatus: 'pending', fromCalculator: true };
}
