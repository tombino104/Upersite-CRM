import { CALC_PACKAGE_NAMES } from './calcListino';
import { DEFAULT_LEAD_SOURCES } from './leads';
import { projectNumbers } from './roi';
import { FREQUENCIES, isValidSubscription } from './subscriptions';
import { toISO, weekStart } from './timesheet';

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const UNKNOWN_SOURCE = 'Non indicata';

const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
const amountOf = item => parseFloat(item.amount) || 0;
const dayOf = value => (/^\d{4}-\d{2}-\d{2}/.test(value || '') ? value.slice(0, 10) : '');
const isLost = customer => customer.archiveKind === 'lost' || customer.leadStage === 'lost';
const isDone = customer => customer.status === 'completed' || customer.archiveKind === 'closed';
const nextDay = day => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + 1); return toISO(d); };
const groupSum = (list, keyOf, valueOf) => list.reduce((map, item) => {
  const key = keyOf(item);
  return key ? { ...map, [key]: (map[key] || 0) + valueOf(item) } : map;
}, {});
const top = map => Object.entries(map).sort((a, b) => b[1] - a[1])[0] || null;

function longestStreak(days) {
  let best = null, start = '', previous = '', length = 0;
  for (const day of [...days].sort()) {
    if (previous && nextDay(previous) === day) length += 1;
    else { start = day; length = 1; }
    if (!best || length > best.length) best = { start, length };
    previous = day;
  }
  return best;
}

export function lifetimeStats(customers, { ownId = null, today = toISO(new Date()) } = {}) {
  const people = (customers || []).filter(c => ownId === null || c.id !== ownId);
  const clients = people.filter(c => c.status !== 'prospect' && !isLost(c)).map(customer => {
    const numbers = projectNumbers(customer);
    const rates = customer.installments || [];
    const hours = (customer.timesheets || []).filter(e => e.hours > 0 && dayOf(e.date));
    const dates = [dayOf(customer.createdAt), ...rates.filter(i => i.paid).map(i => dayOf(i.dueDate)), ...hours.map(e => dayOf(e.date))].filter(day => day && day <= today);
    return { id: customer.id, customer, name: numbers.name, value: numbers.value, paid: numbers.paid, hours: sum(hours, e => e.hours), done: isDone(customer), since: dates.sort()[0] || '' };
  });

  const payments = people.flatMap(c => (c.installments || []).map(i => ({ amount: amountOf(i), paid: !!i.paid, due: dayOf(i.dueDate) })));
  const paid = payments.filter(p => p.paid && p.amount > 0);
  const unpaid = payments.filter(p => !p.paid && p.amount > 0);
  const collected = sum(paid, p => p.amount);
  const undated = sum(paid.filter(p => !p.due), p => p.amount);
  const perMonth = groupSum(paid, p => p.due.slice(0, 7), p => p.amount);
  const perYear = groupSum(paid, p => p.due.slice(0, 4), p => p.amount);
  const season = MONTHS.map((name, i) => ({ key: name, label: name.slice(0, 3), value: sum(paid.filter(p => Number(p.due.slice(5, 7)) === i + 1), p => p.amount) }));

  const work = people.flatMap(c => (c.timesheets || []).filter(e => e.hours > 0 && dayOf(e.date)).map(e => ({ day: dayOf(e.date), hours: e.hours })));
  const perDay = groupSum(work, e => e.day, e => e.hours);
  const perWeek = groupSum(work, e => weekStart(e.day), e => e.hours);
  const hoursPerYear = groupSum(work, e => e.day.slice(0, 4), e => e.hours);
  const newPerYear = groupSum(clients, c => c.since.slice(0, 4), () => 1);
  const years = [...new Set([...Object.keys(perYear), ...Object.keys(hoursPerYear), ...Object.keys(newPerYear)])].sort().reverse()
    .map(year => ({ year, collected: perYear[year] || 0, clients: newPerYear[year] || 0, hours: hoursPerYear[year] || 0 }));

  const priced = clients.filter(c => c.value > 0);
  const paying = clients.filter(c => c.paid > 0).sort((a, b) => b.paid - a.paid);
  const quotes = people.flatMap(c => (c.files || []).filter(f => f.isQuote));
  const accepted = quotes.filter(f => f.quoteStatus === 'accepted').length;
  const lost = people.filter(isLost);

  const packages = Object.entries(CALC_PACKAGE_NAMES).map(([id, name]) => {
    const sold = clients.filter(c => c.customer.packageType === id);
    return { key: id, name, count: sold.length, value: sum(sold, c => c.value) };
  }).filter(p => p.count > 0);

  const sourced = people.filter(c => c.leadSource || c.leadStage);
  const sources = [...new Set([...DEFAULT_LEAD_SOURCES, ...sourced.map(c => c.leadSource || UNKNOWN_SOURCE)])].map(name => {
    const from = sourced.filter(c => (c.leadSource || UNKNOWN_SOURCE) === name);
    return { key: name, name, count: from.length, won: from.filter(c => c.status !== 'prospect' && !isLost(c)).length };
  }).filter(s => s.count > 0).sort((a, b) => b.count - a.count);
  const reasons = Object.entries(groupSum(lost, c => c.lostReason || c.archiveReason || 'Non indicato', () => 1)).map(([name, count]) => ({ key: name, name, count })).sort((a, b) => b.count - a.count);

  const recurring = sum(people.filter(c => !c.archivedAt).flatMap(c => c.subscriptions || []).filter(s => s.active !== false && isValidSubscription(s) && s.startDate <= today && !(s.endDate && s.endDate < today)), s => amountOf(s) / FREQUENCIES[s.frequency].months);
  const starts = [...clients.map(c => c.since), ...paid.map(p => p.due), ...work.map(e => e.day)].filter(day => day && day <= today).sort();

  return {
    empty: !clients.length && !collected && !work.length,
    since: starts[0] || '', collected, undated, payingCount: paying.length,
    pending: sum(unpaid, p => p.amount), overdue: sum(unpaid.filter(p => p.due && p.due < today), p => p.amount),
    clients: clients.length, done: clients.filter(c => c.done).length,
    average: priced.length ? sum(priced, c => c.value) / priced.length : null, pricedCount: priced.length,
    hours: sum(work, e => e.hours), days: Object.keys(perDay).length,
    accepted, decided: accepted + quotes.filter(f => f.quoteStatus === 'rejected').length,
    recurring, lost: lost.length,
    tasksDone: sum(people, c => (c.todo || []).filter(t => t.completed).length),
    ticketsClosed: sum(people, c => (c.tickets || []).filter(t => !t.isOpen).length),
    years, season, paying, packages, sources, reasons,
    topShare: paying.length > 3 && collected > 0 ? sum(paying.slice(0, 3), c => c.paid) / collected : null,
    records: {
      month: top(perMonth), day: top(perDay), week: top(perWeek), streak: longestStreak(Object.keys(perDay)),
      biggest: [...priced].sort((a, b) => b.value - a.value)[0] || null,
      longest: clients.filter(c => c.hours > 0).sort((a, b) => b.hours - a.hours)[0] || null,
      first: clients.filter(c => c.since).sort((a, b) => a.since.localeCompare(b.since))[0] || null,
    },
  };
}
