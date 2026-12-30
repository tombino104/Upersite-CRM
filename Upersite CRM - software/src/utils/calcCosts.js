// Costi interni del calcolatore preventivi: spese dello studio, voci «Lavoro e spese in più» e guadagno minimo.
// Si modificano in Impostazioni → Calcolatore; la pagina del calcolatore li riceve già pronti dal CRM.
// Salvati in settings.calc: { costData, works, margin }.

export const DEFAULT_MONTHLY_HOURS = 20;
export const MARGIN_DEFAULTS = { target: 25, tax: 0 };

const DEFAULT_COSTS = {
    depreciations: [
        { name: 'Mac', cost: 2900, life: 60, use: 70 },
        { name: 'PC fisso', cost: 2700, life: 60, use: 40 },
    ],
    subscriptions: [
        { name: 'Claude Pro', cost: 22 },
        { name: 'Corrente/internet', cost: 15 },
    ],
};

const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
};
const list = (v) => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
const round2 = (n) => Math.round(n * 100) / 100;

let worked = null;

export function setWorkedHours(customers, today = new Date()) {
    const key = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const current = key(today);
    const from = key(new Date(today.getFullYear(), today.getMonth() - 12, 1));
    const months = {};
    (customers || []).forEach(customer => list(customer?.timesheets).forEach(entry => {
        const month = String(entry.date || '').slice(0, 7);
        if (num(entry.hours) && month >= from && month < current) months[month] = (months[month] || 0) + num(entry.hours);
    }));
    const totals = Object.values(months);
    worked = totals.length ? { hours: round2(totals.reduce((sum, h) => sum + h, 0) / totals.length), months: totals.length } : null;
}

export const getWorkedHours = () => worked;

export const newWorkId = () => `voce-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function getCosts(calc) {
    const data = calc?.costData || DEFAULT_COSTS;
    return {
        depreciations: list(data.depreciations).map(d => ({
            name: String(d.name || ''), cost: num(d.cost), life: num(d.life) || 1, use: Math.min(num(d.use), 100),
        })),
        subscriptions: list(data.subscriptions).map(s => ({ name: String(s.name || ''), cost: num(s.cost) })),
        monthlyHours: num(data.monthlyHours) || DEFAULT_MONTHLY_HOURS,
    };
}

export const depreciationMonthly = (d) => (d.cost * d.use / 100) / (d.life || 1);

// Costo fisso orario = spese mensili (ammortamenti + abbonamenti) diviso le ore lavorate al mese
export function costTotals(costs) {
    const depreciation = costs.depreciations.reduce((sum, d) => sum + depreciationMonthly(d), 0);
    const subscriptions = costs.subscriptions.reduce((sum, s) => sum + s.cost, 0);
    const monthly = depreciation + subscriptions;
    return { depreciation, subscriptions, monthly, hourly: monthly / costs.monthlyHours };
}

export function cleanWork(w) {
    return {
        id: String(w.id || newWorkId()),
        name: String(w.name || '').trim().slice(0, 80),
        hours: round2(num(w.hours)),
        cost: round2(num(w.cost)),
        always: !!w.always,
    };
}

// Voci «Lavoro e spese in più». Prima erano i costi con la spunta «Fisso» e un unico numero di ore fisse:
// diventano voci sempre attive, finché l'elenco nuovo non viene salvato.
export function getWorks(calc) {
    if (Array.isArray(calc?.works)) return list(calc.works).map(cleanWork).filter(w => w.name);
    const works = list(calc?.costData?.fixedExtras).filter(e => String(e.name || '').trim()).map((e, i) => {
        const qty = Math.floor(num(e.qty)) || 1;
        return cleanWork({ id: `fisso-${i}`, name: e.name + (qty > 1 ? ` ×${qty}` : ''), cost: num(e.cost) * qty, always: true });
    });
    const hours = num(calc?.costData?.fixedHours);
    if (hours > 0) works.push(cleanWork({ id: 'ore-fisse', name: 'Ore fisse', hours, always: true }));
    return works;
}

export function getMargin(calc) {
    const m = calc?.margin || {};
    return {
        target: Number.isFinite(m.target) ? Math.max(m.target, 0) : MARGIN_DEFAULTS.target,
        tax: Number.isFinite(m.tax) ? Math.min(Math.max(m.tax, 0), 100) : MARGIN_DEFAULTS.tax,
    };
}

// Quello che serve alla pagina del calcolatore
export function getCalcCosts(calc) {
    const costs = getCosts(calc);
    if (worked) costs.monthlyHours = worked.hours;
    return { ...costs, totals: costTotals(costs), margin: getMargin(calc), missing: !calc?.costData };
}

// Impostazioni da un file di backup del calcolatore (anche di prima che esistessero le voci)
export function calcSettingsFromBackup(data, settings) {
    const legacy = Array.isArray(data.costData?.fixedExtras) || data.costData?.fixedHours > 0;
    const works = Array.isArray(data.works) ? data.works : legacy ? getWorks({ costData: data.costData }) : getWorks(settings.calc);
    return {
        calc: { costData: getCosts(data), works, margin: getMargin(data), ...(settings.calc?.round ? { round: settings.calc.round } : {}), ...(settings.calc?.document ? { document: settings.calc.document } : {}) },
        calcEpoch: (settings.calcEpoch || 0) + 1,
    };
}
