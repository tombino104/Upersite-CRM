import jsPDF from 'jspdf';
import { formatDate, formatHours } from './timesheet';

// I caratteri del PDF coprono l'alfabeto latino: il resto (emoji…) si toglie
const clean = text => String(text || '').replace(/[–—]/g, '-').replace(/[‘’]/g, '\'').replace(/[“”]/g, '"').replace(/[^\n\x20-\x7e\u00a0-\u00ff]/g, '');

// PDF delle ore di un cliente, come data URL. Righe: { date, hours, description }, già in ordine
export function timesheetPdf({ customerName, title, entries }) {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const [left, right, bottom] = [18, 192, 278];
    let y = 24;
    doc.setFont('helvetica', 'bold').setFontSize(16).text(clean(`Ore lavorate - ${customerName || ''}`), left, y);
    doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(100).text(clean(title), left, y += 7);
    const head = () => {
        doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(100);
        doc.text('Data', left, y).text('Cosa', left + 28, y).text('Ore', right, y, { align: 'right' });
        doc.setDrawColor(200).line(left, y + 2.5, right, y + 2.5);
        doc.setFont('helvetica', 'normal').setTextColor(30);
        y += 8;
    };
    y += 12;
    head();
    for (const e of entries) {
        const lines = doc.splitTextToSize(clean(e.description), right - left - 54);
        const height = Math.max(1, lines.length) * 4.6 + 3;
        if (y + height > bottom && height < bottom - 40) { doc.addPage(); y = 22; head(); }
        doc.text(formatDate(e.date), left, y).text(formatHours(e.hours), right, y, { align: 'right' });
        for (const line of lines) {
            if (y > bottom) { doc.addPage(); y = 22; head(); }
            doc.text(line, left + 28, y);
            y += 4.6;
        }
        if (!lines.length) y += 4.6;
        doc.setDrawColor(235).line(left, y - 1, right, y - 1);
        y += 4;
    }
    if (y > bottom) { doc.addPage(); y = 22; }
    doc.setFont('helvetica', 'bold').text('Totale', left, y + 2).text(formatHours(entries.reduce((sum, e) => sum + e.hours, 0)), right, y + 2, { align: 'right' });
    return doc.output('datauristring');
}
