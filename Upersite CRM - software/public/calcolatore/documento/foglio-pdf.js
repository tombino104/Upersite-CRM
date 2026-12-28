(function () {
  const caricati = {};
  const binario = buffer => {
    const b = new Uint8Array(buffer);
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
    return s;
  };
  const leggiCarattere = url => caricati[url] ||= fetch(url).then(r => { if (!r.ok) throw new Error('Il carattere del documento non si carica.'); return r.arrayBuffer(); }).then(binario);
  const colore = c => {
    const n = (c.match(/[\d.]+/g) || []).map(Number);
    return n.length < 3 || n[3] === 0 ? null : n.slice(0, 3);
  };

  async function fotografia(img) {
    const r = img.getBoundingClientRect();
    if (!img.complete) await img.decode();
    const k = Math.max(r.width / img.naturalWidth, r.height / img.naturalHeight);
    const l = r.width / k, a = r.height / k;
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(l), height: Math.round(a) });
    c.getContext('2d').drawImage(img, (img.naturalWidth - l) / 2, 0, l, a, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .88);
  }

  async function foglioInPdf({ jsPDF, pagine, caratteri, titolo }) {
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    if (titolo) doc.setProperties({ title: titolo, creator: 'Upersite CRM' });
    const pesi = Object.keys(caratteri).map(Number).sort((a, b) => a - b);
    for (const p of pesi) {
      doc.addFileToVFS(`p${p}.ttf`, await leggiCarattere(caratteri[p]));
      doc.addFont(`p${p}.ttf`, `p${p}`, 'normal');
    }
    const pesoVicino = w => pesi.reduce((a, b) => Math.abs(b - w) < Math.abs(a - w) ? b : a);
    const basi = {};

    for (let n = 0; n < pagine.length; n++) {
      if (n) doc.addPage('a4', 'portrait');
      const pagina = pagine[n];
      const origine = pagina.getBoundingClientRect();
      const mm = 210 / origine.width;
      const rettangolo = (x, y, l, a, c) => {
        if (!c || l <= 0 || a <= 0) return;
        doc.setFillColor(...c);
        doc.rect((x - origine.left) * mm, (y - origine.top) * mm, l * mm, a * mm, 'F');
      };
      const base = (e, stile) => {
        const chiave = [stile.fontFamily, stile.fontWeight, stile.fontSize].join('|');
        if (basi[chiave] !== undefined) return basi[chiave];
        const prova = document.createElement('div');
        prova.style.cssText = `position:absolute;left:0;top:0;white-space:nowrap;line-height:normal;font-family:${stile.fontFamily.replace(/"/g, "'")};font-weight:${stile.fontWeight};font-size:${stile.fontSize}`;
        prova.innerHTML = 'x<i style="display:inline-block;width:1px;height:0"></i>';
        pagina.append(prova);
        const r = document.createRange();
        r.selectNodeContents(prova.firstChild);
        basi[chiave] = prova.lastChild.getBoundingClientRect().bottom - r.getClientRects()[0].top;
        prova.remove();
        return basi[chiave];
      };
      const testo = (nodo, stile) => {
        const t = nodo.data;
        if (!t.trim()) return;
        const c = colore(stile.color);
        const px = parseFloat(stile.fontSize);
        const spazio = parseFloat(stile.letterSpacing) || 0;
        const peso = pesoVicino(parseFloat(stile.fontWeight));
        doc.setFont(`p${peso}`, 'normal');
        doc.setFontSize(px * mm * 72 / 25.4);
        doc.setTextColor(...c);
        const misura = doc.getFont().metadata;
        const larga = x => misura.widthOfString(x, px, 0) + spazio;
        const giu = base(nodo.parentElement, stile);
        const r = document.createRange();
        let pezzo = '', da = 0, attesa = 0, alto = 0;
        const chiudi = () => {
          if (pezzo.trim()) doc.text(pezzo, (da - origine.left) * mm, (alto + giu - origine.top) * mm, spazio ? { charSpace: spazio * mm } : {});
          pezzo = '';
        };
        for (let i = 0; i < t.length; i++) {
          r.setStart(nodo, i);
          r.setEnd(nodo, i + 1);
          const q = [...r.getClientRects()].find(z => z.width > 0 || spazio < 0);
          if (!q || /[\n\u200b]/.test(t[i]) && !q.width) continue;
          const lettera = /\s/.test(t[i]) ? ' ' : t[i];
          if (pezzo && (Math.abs(q.top - alto) > 1 || Math.abs(q.left - attesa) > px * .004)) chiudi();
          if (!pezzo) { da = q.left; alto = q.top; attesa = q.left; }
          pezzo += lettera;
          attesa += larga(lettera);
        }
        chiudi();
      };
      const visita = async e => {
        const stile = getComputedStyle(e);
        if (stile.display === 'none' || stile.visibility === 'hidden' || e.classList.contains('ph')) return;
        const r = e.getBoundingClientRect();
        if (e.tagName === 'rect') { rettangolo(r.left, r.top, r.width, r.height, colore(stile.fill)); return; }
        if (e.tagName === 'polyline') {
          const svg = e.ownerSVGElement, q = svg.getBoundingClientRect(), k = q.width / svg.viewBox.baseVal.width;
          const punti = e.getAttribute('points').trim().split(/\s+/).map(p => p.split(',').map(Number)).map(([x, y]) => [(q.left + x * k - origine.left) * mm, (q.top + y * k - origine.top) * mm]);
          doc.setDrawColor(...colore(stile.stroke));
          doc.setLineWidth(parseFloat(stile.strokeWidth) * k * mm);
          doc.setLineJoin('miter');
          doc.lines(punti.slice(1).map(([x, y], i) => [x - punti[i][0], y - punti[i][1]]), ...punti[0], [1, 1], 'S', false);
          return;
        }
        if (e.tagName === 'IMG') { doc.addImage(await fotografia(e), 'JPEG', (r.left - origine.left) * mm, (r.top - origine.top) * mm, r.width * mm, r.height * mm); return; }
        rettangolo(r.left, r.top, r.width, r.height, colore(stile.backgroundColor));
        const b = k => stile[`border${k}Style`] === 'none' ? 0 : parseFloat(stile[`border${k}Width`]) || 0;
        rettangolo(r.left, r.top, r.width, b('Top'), colore(stile.borderTopColor));
        rettangolo(r.left, r.bottom - b('Bottom'), r.width, b('Bottom'), colore(stile.borderBottomColor));
        rettangolo(r.left, r.top, b('Left'), r.height, colore(stile.borderLeftColor));
        rettangolo(r.right - b('Right'), r.top, b('Right'), r.height, colore(stile.borderRightColor));
        for (const f of [...e.childNodes]) {
          if (f.nodeType === 3) testo(f, stile);
          else if (f.nodeType === 1) await visita(f);
        }
      };
      await visita(pagina);
    }
    return doc.output('blob');
  }
  window.foglioInPdf = foglioInPdf;
})();
