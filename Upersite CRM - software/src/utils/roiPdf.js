import { jsPDF } from 'jspdf';
import { SCENARIOS, clientRoi, parseAmount } from './roi';

const GREEN = [31, 107, 79];
const DARK = [23, 32, 28];
const GREY = [94, 102, 95];
const LIGHT = [241, 240, 234];
const RED = [194, 78, 54];

// Senza spazi speciali: i caratteri base del PDF non li hanno
const int = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const eur = n => `${n < 0 ? '-' : ''}€ ${int(Math.abs(n))}`;
const dec = n => (Math.round(n * 10) / 10).toString().replace('.', ',');
const months = n => (n === 1 ? '1 mese' : `${n} mesi`);

// Una pagina A4 da allegare al preventivo. Restituisce un Blob.
export function makeRoiPdf({ input, horizon, clientName, studio }) {
  const pdf = new jsPDF('p', 'mm', 'a4');
  const L = 18;
  const W = 174;
  const text = (t, x, y, { size = 10, color = DARK, bold = false, align = 'left', width } = {}) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(size);
    pdf.setTextColor(...color);
    pdf.text(width ? pdf.splitTextToSize(String(t), width) : String(t), x, y, { align });
  };
  const box = (x, y, w, h, color) => { pdf.setFillColor(...color); pdf.roundedRect(x, y, w, h, 3, 3, 'F'); };

  const mid = clientRoi(input, horizon, 1);

  text(studio || 'Upersite Studio', L, 20, { size: 10, color: GREEN, bold: true });
  text(new Date().toLocaleDateString('it-IT'), L + W, 20, { size: 9, color: GREY, align: 'right' });
  text('Quanto può rendere il sito', L, 32, { size: 21, bold: true });
  if (clientName) text(`Stima per ${clientName}`, L, 40, { size: 12, color: GREY, width: W });

  // In evidenza: quanti clienti servono per rientrare
  box(L, 48, W, 30, GREEN);
  const needed = mid.salesNeeded;
  text(needed === 1 ? 'Serve 1 cliente nuovo' : `Servono ${int(needed)} clienti nuovi`, L + 8, 61, { size: 18, color: [255, 255, 255], bold: true });
  text(`in ${months(horizon)} per ripagare tutto l'investimento (${eur(mid.spent)}).`, L + 8, 70, { size: 11, color: [255, 255, 255] });

  // I tre scenari
  text(`Tre scenari su ${months(horizon)}`, L, 91, { size: 13, bold: true });
  const colW = (W - 12) / 3;
  SCENARIOS.forEach((s, i) => {
    const r = clientRoi(input, horizon, s.factor);
    const x = L + i * (colW + 6);
    box(x, 96, colW, 46, LIGHT);
    text(s.label, x + 5, 104, { size: 10, bold: true, color: s.id === 'mid' ? GREEN : GREY });
    text(eur(r.net), x + 5, 114, { size: 16, bold: true, color: r.net >= 0 ? DARK : RED });
    text('guadagno netto', x + 5, 119, { size: 8, color: GREY });
    text(`Clienti nuovi: circa ${int(r.sales)}`, x + 5, 127, { size: 9 });
    text(r.breakEven ? `Rientro: ${r.breakEven}° mese` : `Rientro: oltre ${months(horizon)}`, x + 5, 132.5, { size: 9 });
    text(`ROI: ${int(r.roi)}%`, x + 5, 138, { size: 9 });
  });

  // Grafico del saldo mese per mese
  text('Saldo mese per mese (scenario realistico)', L, 155, { size: 13, bold: true });
  const top = 161;
  const h = 48;
  const x0 = L + 20;
  const plotW = W - 20;
  const values = mid.series.map(p => p.balance);
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const y = v => top + h - ((v - min) / (max - min || 1)) * h;
  const slot = plotW / values.length;
  values.forEach((v, i) => {
    pdf.setFillColor(...(v >= 0 ? GREEN : RED));
    pdf.rect(x0 + i * slot + slot * 0.15, Math.min(y(v), y(0)), slot * 0.7, Math.max(0.2, Math.abs(y(v) - y(0))), 'F');
  });
  pdf.setDrawColor(...GREY);
  pdf.setLineWidth(0.2);
  pdf.line(x0, y(0), x0 + plotW, y(0));
  text('€ 0', x0 - 2, y(0) + 1, { size: 8, color: GREY, align: 'right' });
  if (max > 0 && y(0) - y(max) > 5) text(eur(max), x0 - 2, y(max) + 2, { size: 8, color: GREY, align: 'right' });
  if (min < 0 && y(min) - y(0) > 5) text(eur(min), x0 - 2, y(min), { size: 8, color: GREY, align: 'right' });
  text('Avvio', x0, top + h + 5, { size: 8, color: GREY });
  text(`Mese ${horizon}`, x0 + plotW, top + h + 5, { size: 8, color: GREY, align: 'right' });

  // Dati di partenza, così il cliente può controllarli
  text('Da dove vengono i numeri', L, 227, { size: 13, bold: true });
  const rows = [
    ['Costo del sito', eur(parseAmount(input.cost))],
    ['Costi mensili', eur(parseAmount(input.monthly))],
    ['Visite al mese, a regime', int(parseAmount(input.visits))],
    ['Visite che diventano contatti', `${dec(parseAmount(input.contactRate))}%`],
    ['Contatti che diventano clienti', `${dec(parseAmount(input.closeRate))}%`],
    ['Incasso medio per cliente', eur(parseAmount(input.sale))],
    ['Guadagno su ogni incasso', `${dec(parseAmount(input.margin))}%`],
    ['Mesi per arrivare a regime', int(parseAmount(input.ramp) || 1)],
  ];
  rows.forEach(([label, value], i) => {
    const x = L + (i % 2) * (W / 2 + 4);
    const yy = 235 + Math.floor(i / 2) * 7;
    text(label, x, yy, { size: 9.5, color: GREY });
    text(value, x + W / 2 - 4, yy, { size: 9.5, bold: true, align: 'right' });
  });

  text('Questa è una stima basata sui dati qui sopra, non una garanzia di risultato. Lo scenario prudente considera la metà dei clienti nuovi, quello ottimistico il 50% in più.', L, 272, { size: 8.5, color: GREY, width: W });
  return pdf.output('blob');
}
