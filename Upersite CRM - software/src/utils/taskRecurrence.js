// Ricorrenza dei task: valori ammessi e calcolo della scadenza successiva.
// Le date sono nel formato AAAA-MM-GG e nel fuso orario locale.

export function localDateString(date = new Date()) {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

export function calculateNextDueDate(currentDateStr, frequency, customDays) {
  if (!currentDateStr || frequency === 'none') return '';

  const date = new Date(currentDateStr);
  if (isNaN(date.getTime())) return '';

  switch (frequency) {
    case 'Giornaliera': date.setDate(date.getDate() + 1); break;
    case 'Settimanale': date.setDate(date.getDate() + 7); break;
    case 'Mensile': date.setMonth(date.getMonth() + 1); break;
    case 'Trimestrale': date.setMonth(date.getMonth() + 3); break;
    case 'Semestrale': date.setMonth(date.getMonth() + 6); break;
    case 'Annuale': date.setFullYear(date.getFullYear() + 1); break;
    case 'Personalizzata': date.setDate(date.getDate() + (parseInt(customDays, 10) || 1)); break;
    default: return '';
  }
  return date.toISOString().split('T')[0];
}
