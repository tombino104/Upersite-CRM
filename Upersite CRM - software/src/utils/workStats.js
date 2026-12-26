import { projectNumbers } from './roi';
import { formatHours, toISO, weekStart } from './timesheet';

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
const WEEKDAY_NAMES = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
const MONTHS_SHOWN = 12;

const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
const euro = n => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' }).format(n || 0);
const hoursOf = customer => (customer.timesheets || []).filter(e => e.hours > 0 && /^\d{4}-\d{2}-\d{2}/.test(e.date || ''));
const isLost = customer => customer.archiveKind === 'lost' || customer.leadStage === 'lost';
const isDone = customer => customer.status === 'completed' || customer.archiveKind === 'closed';

function lastMonths(today, first) {
  const months = [];
  const day = new Date(`${today}T12:00:00`);
  for (let back = MONTHS_SHOWN - 1; back >= 0; back--) {
    const key = toISO(new Date(day.getFullYear(), day.getMonth() - back, 1)).slice(0, 7);
    if (key >= first) months.push(key);
  }
  return months;
}

function quoteAnswers(customers) {
  const files = customers.flatMap(c => (c.files || []).filter(f => f.isQuote));
  const accepted = files.filter(f => f.quoteStatus === 'accepted').length;
  return { accepted, decided: accepted + files.filter(f => f.quoteStatus === 'rejected').length };
}

function observations({ projects, rated, average, planned, entries, outside, answers, target, today }) {
  const notes = [];
  const ranked = [...rated].filter(p => p.tracked >= 1).sort((a, b) => b.rate - a.rate);
  if (ranked.length > 1) {
    const best = ranked[0], worst = ranked[ranked.length - 1];
    notes.push(`Il progetto che rende di più è ${best.name}, ${euro(best.rate)} all'ora. Quello che rende meno è ${worst.name}, ${euro(worst.rate)}.`);
  }
  if (target > 0 && rated.length > 1) {
    const under = rated.filter(p => p.rate < target).length;
    notes.push(under ? `${under} ${under === 1 ? 'progetto' : 'progetti'} su ${rated.length} ${under === 1 ? 'sta' : 'stanno'} sotto il tuo minimo di ${euro(target)} all'ora.`
      : `Tutti i progetti stanno sopra il tuo minimo di ${euro(target)} all'ora.`);
  }
  if (planned.length) {
    const drift = Math.round((sum(planned, p => p.tracked) / sum(planned, p => p.planned) - 1) * 100);
    notes.push(Math.abs(drift) < 5 ? 'Le ore che prevedi nei preventivi sono giuste.'
      : drift > 0 ? `Nei progetti finiti ci metti il ${drift}% di ore in più del previsto: i preventivi sono stretti.`
        : `Nei progetti finiti ci metti il ${-drift}% di ore in meno del previsto.`);
  }
  const all = sum(projects, p => p.tracked);
  const top = projects[0];
  if (projects.filter(p => p.tracked > 0).length > 2 && top.tracked / all >= 0.3) notes.push(`Il ${Math.round((top.tracked / all) * 100)}% delle ore sui progetti è andato a ${top.name}.`);
  if (outside > 0) notes.push(`Per prospect e trattative perse hai speso ${formatHours(outside)}.`);
  if (answers.decided > 2) notes.push(`Ti hanno accettato ${answers.accepted} preventivi su ${answers.decided}.`);
  const last = entries.reduce((max, e) => (e.date > max ? e.date : max), '');
  const idle = Math.round((new Date(`${today}T12:00:00`) - new Date(`${last.slice(0, 10)}T12:00:00`)) / 86400000);
  if (idle > 7) notes.push(`Non segni ore da ${idle} giorni.`);
  return average === null ? notes.filter(n => !n.includes("all'ora")) : notes;
}

export function workStats(customers, { hourValue = 0, tax = 0, today = toISO(new Date()) } = {}) {
  const list = customers || [];
  const entries = list.flatMap(hoursOf);
  const projects = list.filter(c => c.status !== 'prospect' && !isLost(c)).map(customer => {
    const numbers = projectNumbers(customer, { hourValue, tax });
    const tracked = sum(hoursOf(customer), e => e.hours);
    return {
      id: customer.id, customer, name: numbers.name, done: isDone(customer), value: numbers.value, tracked,
      planned: parseFloat(customer.calcConfig?.hours?.total) || 0,
      rate: tracked > 0 && numbers.value > 0 ? numbers.value / tracked : null,
      netValue: numbers.value * (1 - Math.min(100, tax) / 100) - numbers.expenses,
    };
  }).sort((a, b) => b.tracked - a.tracked || a.name.localeCompare(b.name));

  const done = projects.filter(p => p.done);
  const rated = projects.filter(p => p.rate !== null);
  const finished = rated.filter(p => p.done);
  const basis = finished.length ? finished : rated;
  const basisHours = sum(basis, p => p.tracked);
  const average = basisHours > 0 ? sum(basis, p => p.value) / basisHours : null;
  const planned = projects.filter(p => p.done && p.planned > 0 && p.tracked > 0);

  const perMonth = {}, perWeek = {}, perDay = Array(7).fill(0);
  for (const e of entries) {
    const date = e.date.slice(0, 10);
    perMonth[date.slice(0, 7)] = (perMonth[date.slice(0, 7)] || 0) + e.hours;
    perWeek[weekStart(date)] = (perWeek[weekStart(date)] || 0) + e.hours;
    perDay[(new Date(`${date}T12:00:00`).getDay() + 6) % 7] += e.hours;
  }
  const total = sum(entries, e => e.hours);
  const thisMonth = today.slice(0, 7);
  const months = lastMonths(today, Object.keys(perMonth).sort()[0] || thisMonth).map(key => ({ key, hours: perMonth[key] || 0 }));
  const before = months.filter(m => m.key !== thisMonth);
  const bestWeek = Object.entries(perWeek).sort((a, b) => b[1] - a[1])[0];
  const topDay = perDay.indexOf(Math.max(...perDay));

  return {
    total, days: new Set(entries.map(e => e.date.slice(0, 10))).size,
    projects, doneCount: done.length, openCount: projects.length - done.length,
    average, averageNet: average === null ? null : sum(basis, p => p.netValue) / basisHours,
    averageOn: basis.length, averageDone: finished.length > 0,
    monthHours: perMonth[thisMonth] || 0, usualMonth: before.length ? sum(before, m => m.hours) / before.length : null,
    months, weekdays: WEEKDAYS.map((label, i) => ({ key: WEEKDAY_NAMES[i], label, hours: perDay[i] })),
    topDay: total > 0 ? WEEKDAY_NAMES[topDay] : '', bestWeek: bestWeek ? { start: bestWeek[0], hours: bestWeek[1] } : null,
    usualProject: finished.length ? sum(finished, p => p.tracked) / finished.length : null,
    planned, missing: done.filter(p => !p.tracked),
    notes: entries.length ? observations({
      projects, rated: basis, average, planned, entries, target: hourValue, today, answers: quoteAnswers(list),
      outside: total - sum(projects, p => p.tracked),
    }) : [],
  };
}
