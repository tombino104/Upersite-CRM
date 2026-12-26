import { toISO } from './timesheet.js';

const STEP_MINUTES = 5;
export const LONG_TIMER_HOURS = 10;

let offset = 0;
export const nowOnServer = () => Date.now() + offset;

export async function serverNow() {
  try {
    const before = Date.now();
    const { now } = await fetch('/api/time', { cache: 'no-store' }).then(r => r.json());
    if (now > 0) offset = now - (before + Date.now()) / 2;
  } catch { return nowOnServer(); }
  return nowOnServer();
}

export const timerStart = customer => Date.parse(customer?.workTimer?.startedAt || '') || 0;
export const runningTimers = customers => (customers || []).filter(timerStart);

export function timerHours(start, now) {
  return (Math.max(1, Math.ceil((now - start) / (STEP_MINUTES * 60000))) * STEP_MINUTES) / 60;
}

export function timerClock(start, now) {
  const seconds = Math.max(0, Math.floor((now - start) / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((n, i) => (i ? String(n).padStart(2, '0') : n)).join(':');
}

export function stoppedTimer(customer, now) {
  const start = timerStart(customer);
  if (!start) return null;
  const id = `timer-${start}`;
  const entries = customer.timesheets || [];
  if (entries.some(e => e.id === id)) return { workTimer: null };
  const entry = { id, date: toISO(new Date(start)), hours: timerHours(start, now), description: (customer.workTimer.description || '').trim(), createdAt: new Date(now).toISOString() };
  return { workTimer: null, timesheets: [...entries, entry] };
}
