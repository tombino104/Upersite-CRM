// Calcolatore ROI: conti puri, senza interfaccia. Quanto rende ogni lavoro a chi usa il CRM (importi e fogli ore veri).

// Accetta "1.200", "1200,50", "1200.5" oppure numeri
export function parseAmount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, value) : 0;
  let text = String(value ?? '').replace(/[^\d.,]/g, '');
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, '');
  const n = parseFloat(text);
  return Number.isFinite(n) ? n : 0;
}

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
