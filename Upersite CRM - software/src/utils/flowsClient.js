// Workflow applicati ai clienti, dal browser: li esegue server/flows.js.
import { MAIL_CHANGED_EVENT } from './mailClient';
import { apiCall, useAttention, useLiveState } from './liveClient';
import { pullServerChanges } from './storage';

const FLOWS_CHANGED_EVENT = 'crm-flows-changed';
const EVENTS = [FLOWS_CHANGED_EVENT, MAIL_CHANGED_EVENT]; // un'email inviata fa andare avanti il suo workflow

// Un comando può cambiare anche la posta (bozze) e la scheda del cliente
export async function flowCall(route, body) {
    const result = await apiCall(`flows/${route}`, body);
    window.dispatchEvent(new Event(FLOWS_CHANGED_EVENT));
    window.dispatchEvent(new Event(MAIL_CHANGED_EVENT));
    pullServerChanges();
    return result;
}

const isSending = state => state.runs.some(r => r.waiting?.sendAt && new Date(r.waiting.sendAt) - new Date(state.now) < 60000);
export const useFlows = customerId => useLiveState('flows', customerId, EVENTS, isSending);
export const useFlowsAttention = enabled => useAttention('flows', enabled, EVENTS);
