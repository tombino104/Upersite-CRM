// Quando far partire le automazioni a tempo. Solo logica, senza stato dell'app.

import { localDateString } from './taskRecurrence.js';

export const DAY_NAMES = ['Domenica', 'Lunedi', 'Martedi', 'Mercoledi', 'Giovedi', 'Venerdi', 'Sabato'];

// Ogni quanto controllare, e fino a quanto indietro recuperare un orario saltato
// (il browser rallenta i timer delle schede in secondo piano).
export const TICK_MS = 20 * 1000;
export const CATCH_UP_MS = 60 * 60 * 1000;

export const MAX_DELAY_MS = 5 * 60 * 1000;

const UNIT_MS = { secondi: 1000, minuti: 60000, ore: 3600000, giorni: 86400000 };

export function delayMilliseconds(value, unit) {
  return (value || 0) * (UNIT_MS[unit] || 1000);
}

// Eventi presenti nell'elenco che il CRM non genera ancora
export const UNAVAILABLE_EVENTS = [
  'payment.updated', 'payment.due_soon', 'payment.overdue',
  'task.updated', 'task.overdue',
  'system.backup_completed',
  'note.created', 'note.updated', 'note.updated_on_customer',
];

// Intervallo del trigger "A intervallo fisso". Se manca, vale quello di una
// vecchia "Azione ricorrente" nella stessa automazione. 0 = non impostato.
export function intervalMilliseconds(eventConfig = {}, nodes = []) {
  let value = parseInt(eventConfig.intervalValue, 10);
  let unit = eventConfig.intervalUnit || 'minuti';
  if (!(value > 0)) {
    const action = nodes.find(n => n.type === 'actionNode' && n.data?.actionType === 'recurring_action');
    value = parseInt(action?.data?.config?.intervalValue, 10);
    unit = action?.data?.config?.intervalUnit || 'minuti';
  }
  return value > 0 ? value * (UNIT_MS[unit] || 60000) : 0;
}

// Spiega perché un trigger non partirà mai, oppure null
export function triggerProblem(data = {}, nodes = []) {
  const { eventType, eventConfig = {} } = data;
  if (!eventType) return null;
  if (UNAVAILABLE_EVENTS.includes(eventType)) return 'Questo evento non è ancora disponibile: l\'automazione non partirà';
  if (!eventType.startsWith('schedule.')) return null;
  if (eventType === 'schedule.interval') {
    return intervalMilliseconds(eventConfig, nodes) ? null : 'Imposta ogni quanto ripetere';
  }
  if (!eventConfig.time) return 'Imposta l\'ora';
  if (eventType === 'schedule.weekly' && !eventConfig.day) return 'Imposta il giorno della settimana';
  if (eventType === 'schedule.monthly' && !eventConfig.dayOfMonth) return 'Imposta il giorno del mese';
  if (eventType === 'schedule.date' && !eventConfig.date) return 'Imposta la data';
  return null;
}

// Ultima volta in cui l'orario è scattato nell'intervallo (since, now], oppure null
function dueTime(eventType, config, since, now) {
  const [hours, minutes] = String(config.time || '').split(':').map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  // Oggi e, a cavallo della mezzanotte, ieri
  for (const daysBack of [0, 1]) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack, hours, minutes);
    if (at > now || at <= since) continue;
    if (eventType === 'schedule.daily') return at;
    if (eventType === 'schedule.weekly' && config.day === DAY_NAMES[at.getDay()]) return at;
    if (eventType === 'schedule.monthly' && parseInt(config.dayOfMonth, 10) === at.getDate()) return at;
    if (eventType === 'schedule.date' && config.date === localDateString(at)) return at;
  }
  return null;
}

// Restituisce le automazioni da far partire adesso.
//  - lastCheck: momento del controllo precedente
//  - startedAt: momento di avvio dello scheduler
//  - lastRun(id): millisecondi dell'ultima esecuzione a intervallo, oppure 0
export function dueWorkflows(workflows, { now, lastCheck, startedAt, lastRun }) {
  const since = new Date(Math.max(lastCheck.getTime(), now.getTime() - CATCH_UP_MS));
  const due = [];
  (workflows || []).forEach(wf => {
    if (wf.enabled === false || wf.status === 'broken') return;
    const data = (wf.nodes || []).find(n => n.type === 'triggerNode')?.data;
    const eventType = data?.eventType;
    if (!eventType?.startsWith('schedule.')) return;
    const config = data.eventConfig || {};

    if (eventType === 'schedule.interval') {
      const every = intervalMilliseconds(config, wf.nodes);
      if (!every) return;
      const base = lastRun(wf.id) || startedAt.getTime();
      // Mezzo controllo di tolleranza: evita che l'intervallo slitti a ogni giro
      if (now.getTime() - base >= every - TICK_MS / 2) {
        due.push({ id: wf.id, name: wf.name, eventType, payload: { intervalMs: every } });
      }
      return;
    }

    const at = dueTime(eventType, config, since, now);
    if (at) {
      due.push({
        id: wf.id, name: wf.name, eventType,
        payload: {
          scheduledTime: config.time,
          scheduledDate: localDateString(at),
          day: DAY_NAMES[at.getDay()],
          dayOfMonth: at.getDate(),
        },
      });
    }
  });
  return due;
}
