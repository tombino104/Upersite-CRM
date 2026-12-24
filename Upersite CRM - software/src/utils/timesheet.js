// Ore lavorate: lettura e scrittura di ore e date, senza interfaccia.

export const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Accetta "1.5", "1,5", "1:30", "1h 30m", "45m" o "45 min" e restituisce le ore in decimale (0 se non valido)
export function parseHours(value) {
  const text = String(value ?? '').trim().toLowerCase().replace(',', '.');
  const split = /^(\d+)\s*(?::|h|ore|ora)\s*(\d{1,2})?\s*(?:m|min|minuti)?$/.exec(text);
  const minutes = /^(\d+)\s*(?:m|min|minuti)$/.exec(text);
  const hours = split ? Number(split[1]) + Number(split[2] || 0) / 60 : minutes ? Number(minutes[1]) / 60 : /^\d*\.?\d+\s*(?:h|ore|ora)?$/.test(text) ? parseFloat(text) : 0;
  return hours > 0 && hours < 1000 ? hours : 0;
}

export function formatHours(hours) {
  const minutes = Math.round(hours * 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, '0')}m`;
}

// Come si riscrive in una casella: "1,5" oppure "1:20" se in decimale verrebbe arrotondato
export function hoursToInput(hours) {
  const short = Math.round(hours * 100) / 100;
  if (Math.abs(short - hours) < 1e-9) return String(short).replace('.', ',');
  const minutes = Math.round(hours * 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

export const formatDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('it-IT');

export function monthLabel(key, short = false) {
  const [y, m] = key.split('-');
  const label = new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('it-IT', short ? { month: 'short', year: '2-digit' } : { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// Lunedì della settimana di una data
export function weekStart(iso) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISO(d);
}
