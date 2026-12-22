// Calcolatore ROI: conti puri, senza interfaccia.
// - ROI del cliente: quanto gli rende il sito (stima da mostrare in trattativa)
// - ROI dei progetti: quanto rende ogni lavoro a chi usa il CRM (dati veri: importi e fogli ore)

// Accetta "1.200", "1200,50", "1200.5" oppure numeri
export function parseAmount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, value) : 0;
  let text = String(value ?? '').replace(/[^\d.,]/g, '');
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, '');
  const n = parseFloat(text);
  return Number.isFinite(n) ? n : 0;
}

export const CLIENT_FIELDS = {
  cost: '', monthly: '', visits: '300', contactRate: '3', closeRate: '25', sale: '', margin: '50', ramp: '6',
};
export const HORIZONS = [12, 24, 36];

// I tre scenari cambiano solo i clienti nuovi: tutto il resto resta uguale
export const SCENARIOS = [
  { id: 'low', label: 'Prudente', factor: 0.5 },
  { id: 'mid', label: 'Realistico', factor: 1 },
  { id: 'high', label: 'Ottimistico', factor: 1.5 },
];

const pct = v => Math.min(100, parseAmount(v)) / 100;

// Mese per mese. Le visite crescono in modo graduale fino al mese `ramp`, poi restano stabili.
export function clientRoi(input, months = 24, factor = 1) {
  const cost = parseAmount(input.cost);
  const monthly = parseAmount(input.monthly);
  const profitPerSale = parseAmount(input.sale) * pct(input.margin);
  const contactsFull = parseAmount(input.visits) * pct(input.contactRate) * factor;
  const salesFull = contactsFull * pct(input.closeRate);
  const ramp = Math.max(1, Math.round(parseAmount(input.ramp)) || 1);

  const series = [{ month: 0, balance: -cost }];
  let balance = -cost;
  let breakEven = null;
  let contacts = 0;
  let sales = 0;
  for (let month = 1; month <= months; month++) {
    const growth = Math.min(1, month / ramp);
    contacts += contactsFull * growth;
    sales += salesFull * growth;
    balance += salesFull * growth * profitPerSale - monthly;
    series.push({ month, balance });
    if (balance >= 0 && breakEven === null) breakEven = month;
    if (balance < 0) breakEven = null;
  }
  const spent = cost + monthly * months;
  const gain = sales * profitPerSale;
  return {
    months, series, breakEven, contacts, sales, spent, gain,
    contactsFull, salesFull, profitPerSale,
    revenue: sales * parseAmount(input.sale),
    net: gain - spent,
    roi: spent > 0 ? ((gain - spent) / spent) * 100 : null,
    // Il numero più facile da discutere: quanti clienti nuovi bastano a ripagare tutto
    salesNeeded: profitPerSale > 0 && spent > 0 ? Math.ceil(spent / profitPerSale - 1e-9) : null,
  };
}

export const clientRoiReady = input => parseAmount(input.cost) + parseAmount(input.monthly) > 0
  && parseAmount(input.sale) > 0 && pct(input.margin) > 0;

const sum = (list, pick) => (list || []).reduce((s, x) => s + (parseFloat(pick(x)) || 0), 0);
const isSubscription = i => String(i.id || '').startsWith('sub-');

// Valore del progetto: preventivo (o somma delle rate) più le rate create dagli abbonamenti
export function projectNumbers(customer, { hourValue = 0, tax = 0 } = {}) {
  const installments = customer.installments || [];
  const base = parseFloat(customer.quoteAmount) || sum(installments.filter(i => !isSubscription(i)), i => i.amount);
  const value = base + sum(installments.filter(isSubscription), i => i.amount);
  const paid = sum(installments.filter(i => i.paid), i => i.amount);
  const tracked = sum(customer.timesheets, t => t.hours);
  const estimated = parseFloat(customer.calcConfig?.hours?.total) || 0;
  const hours = tracked || estimated;
  const expenses = parseAmount(customer.roi?.expenses);
  const afterTax = value * (1 - Math.min(100, tax) / 100);
  const invested = hours * hourValue + expenses;
  return {
    id: customer.id, name: customer.name || 'Senza nome', company: customer.company || '',
    value, paid, hours, estimatedHours: !tracked && estimated > 0, expenses, invested,
    net: afterTax - invested,
    perHour: hours > 0 ? (afterTax - expenses) / hours : null,
    // Senza ore il conto non dice nulla: meglio nessun numero che uno falso
    roi: hours > 0 && invested > 0 ? ((afterTax - invested) / invested) * 100 : null,
  };
}

// Valori di partenza presi dalla redditività del calcolatore preventivi, se c'è
export function suggestedMyCosts(customers) {
  const latest = (customers || [])
    .filter(c => c.calcConfig?.margin)
    .sort((a, b) => String(b.calcConfig.attachedAt || '').localeCompare(String(a.calcConfig.attachedAt || '')))[0]?.calcConfig.margin;
  const tax = latest?.revenue > 0 && latest?.tax >= 0 ? Math.round((latest.tax / latest.revenue) * 100) : null;
  return { hourValue: latest?.target > 0 ? latest.target : null, tax };
}
