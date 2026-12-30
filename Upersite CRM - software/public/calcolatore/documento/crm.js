(function () {
  const VUOTO = { o: {} };
  const uguali = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const oggetto = v => v && typeof v === 'object' && !Array.isArray(v);
  const conChiavi = l => l.length > 0 && l.every(x => oggetto(x) && x.chiave);
  const nomeCliente = v => S(v).toLowerCase();

  function confronta(prima, dopo) {
    if (uguali(prima, dopo)) return undefined;
    if (Array.isArray(prima) && Array.isArray(dopo) && conChiavi(prima)) {
      const vecchi = new Map(prima.map(x => [x.chiave, x]));
      const visti = new Set();
      const cambi = {};
      const ordine = dopo.map(x => {
        if (!vecchi.has(x?.chiave) || visti.has(x.chiave)) { const { chiave, ...nuovo } = x; return nuovo; }
        visti.add(x.chiave);
        const d = confronta(vecchi.get(x.chiave), x);
        if (d) cambi[x.chiave] = d;
        return x.chiave;
      });
      return { l: { ordine, cambi, tolti: [...vecchi.keys()].filter(k => !visti.has(k)) } };
    }
    if (oggetto(prima) && oggetto(dopo)) {
      const o = {};
      new Set([...Object.keys(prima), ...Object.keys(dopo)]).forEach(k => {
        const d = k in dopo ? k in prima ? confronta(prima[k], dopo[k]) : { v: copia(dopo[k]) } : { x: 1 };
        if (d) o[k] = d;
      });
      return Object.keys(o).length ? { o } : undefined;
    }
    return { v: copia(dopo) };
  }

  function applica(base, d) {
    if (!d) return base;
    if ('v' in d) return copia(d.v);
    if (d.o) {
      const n = oggetto(base) ? { ...base } : {};
      Object.entries(d.o).forEach(([k, x]) => { if (x.x) delete n[k]; else n[k] = applica(n[k], x); });
      return n;
    }
    if (!d.l || !Array.isArray(base)) return base;
    const ora = new Map(base.map(x => [x.chiave, x]));
    const noti = new Set([...d.l.ordine.filter(x => typeof x === 'string'), ...d.l.tolti]);
    const n = d.l.ordine.filter(x => typeof x !== 'string' || ora.has(x)).map(x => typeof x === 'string' ? applica(ora.get(x), d.l.cambi[x]) : copia(x));
    base.forEach((x, i) => { if (!noti.has(x.chiave)) n.splice(Math.min(i, n.length), 0, x); });
    return n;
  }

  function daiChiavi(doc) {
    const viste = {};
    doc.blocchi.forEach(b => {
      viste[b.tipo] = (viste[b.tipo] || 0) + 1;
      b.chiave = b.tipo + (viste[b.tipo] > 1 ? viste[b.tipo] : '');
    });
    return doc;
  }

  function scelteDi(config) {
    const s = config.state;
    const stati = s.offers ? s.offers.states.map(x => x || s) : [s];
    return stati.map(leggiScelte);
  }

  const nomi = () => {
    try { return window.parent.__CRM_HOST.getNames() || {}; } catch (e) { return {}; }
  };
  const VOCE_NOME = { userArea: 'user_area', lingue: 'lang', automazioni: 'auto' };

  function conNomi(doc) {
    const scelti = nomi();
    doc.catalogo.funzioni.forEach(f => {
      const nuovo = scelti[VOCE_NOME[f.chiave] || f.chiave];
      if (nuovo) Object.assign(f, { nome: nuovo, singolare: '' });
    });
    return doc;
  }

  const blocchiBase = () => conNomi(daiChiavi(aggiorna(copia(BASE))));
  const applicato = modello => modello ? daiChiavi(aggiorna(applica(blocchiBase(), modello))) : blocchiBase();

  function riporta(n, da) {
    if (S(da.progetto)) n.progetto = da.progetto;
    const testo = blocco('progetto', da)?.testo;
    const p = blocco('progetto', n);
    if (p && S(testo)) p.testo = testo;
    const voci = blocco('extra', da)?.voci;
    const e = blocco('extra', n);
    if (e && voci?.length) e.voci = copia(voci);
    const mie = blocco('pagamento', da).rate, originali = blocco('pagamento', blocchiBase()).rate;
    blocco('pagamento', n).rate.forEach((r, i) => ['nome', 'quando'].forEach(k => { if (mie[i] && mie[i][k] !== originali[i]?.[k]) r[k] = mie[i][k]; }));
  }

  function genera({ config, totali, modello }) {
    stato = blocchiBase();
    if (modello) stato = daiChiavi(aggiorna(applica(stato, modello)));
    Object.assign(stato, { id: 'crm', cliente: '', tipo: 'preventivo' });
    const mioModello = copia(stato);
    const { funzioni } = stato.catalogo;
    const scelte = scelteDi(config);
    const mia = scelte[config.state.offers ? config.state.offers.main : 0];
    const n = importa(config);
    if (modello) riporta(n, mioModello);
    const p = blocco('prezzo', n);
    const presenti = funzioni.filter(f => mia.quante[f.chiave]);
    p.voci.forEach((v, i) => { v.chiave = i ? presenti[i - 1].chiave : 'sito'; });
    if (config.state.offers) {
      const insieme = funzioni.filter(f => scelte.some(x => x.quante[f.chiave]));
      p.offerte.forEach((o, i) => { o.chiave = 'offerta' + i; });
      p.righe.forEach((r, i) => {
        const f = insieme[i - 2];
        r.chiave = i < 2 ? ['pagine', 'round'][i] : f.chiave;
        r.valori.forEach((v, k) => {
          v.chiave = 'offerta' + k;
          if (f && scelte[k].quante[f.chiave] > 1) v.testo = String(scelte[k].quante[f.chiave]);
        });
      });
    }
    p.sconto = p.nomeSconto = '';
    if (totali && !totali.diversi && totali.discount > 0) {
      const perc = config.state.quote?.discount;
      const solo = !(totali.bundle > 0);
      p.sconto = solo && perc?.type === 'pct' && perc.value > 0 ? String(perc.value).replace('.', ',') + '%' : String(totali.discount).replace('.', ',');
      p.nomeSconto = solo ? S(totali.customLabel) : '';
    }
    const contatto = S(n.referente).split(' · ').filter(x => !/^tel[:.]/i.test(x)).join(', ');
    n.referente = nomeCliente(contatto) === nomeCliente(n.cliente) ? '' : contatto;
    if (!S(n.progetto)) n.progetto = 'Il tuo nuovo sito';
    const prezzi = config.listino?.prezzi || {};
    const testo = v => String(v).replace('.', ',');
    const usate = new Set(scelte.flatMap(x => Object.keys(x.quante).filter(k => x.quante[k])));
    n.catalogo.listino = [
      ...funzioni.filter(f => prezzi[LISTINO_CRM[f.chiave]] > 0 && (!usate.has(f.chiave) || /^anim_/.test(f.chiave))).map(f => ({ gruppo: /^anim_|uiux/.test(f.chiave) ? 'Grafica e animazioni' : 'Funzioni', nome: S(f.singolare) || f.nome, testo: f.testo, prezzo: testo(prezzi[LISTINO_CRM[f.chiave]]) })),
      ...[['auto_70', '1 automazione email'], ['auto_130', '2 automazioni email'], ['auto_300', '5 automazioni email']].filter(([k]) => prezzi[k] > 0 && !usate.has('automazioni')).map(([k, nome]) => ({ gruppo: 'Automazioni email', nome, testo: funzioni.find(f => f.chiave === 'automazioni')?.testo || '', prezzo: testo(prezzi[k]) }))
    ];
    return daiChiavi(aggiorna(n));
  }

  function ferma(doc, da) {
    const p = blocco('prezzo', doc), q = blocco('prezzo', da);
    ['finale', 'sconto', 'iva'].forEach(k => { p[k] = q[k]; });
    p.dettagli = false;
    q.offerte.filter(o => o.chiave).forEach(o => { const mia = p.offerte.find(x => x.chiave === o.chiave); if (mia) mia.prezzo = o.prezzo; });
    if (da.tipo === 'confronto') doc.tipo = 'confronto';
    else if (doc.tipo === 'confronto') doc.tipo = 'preventivo';
    doc.catalogo = copia(da.catalogo);
    return doc;
  }

  function senzaCliente(d) {
    const n = copia(d);
    ['cliente', 'referente', 'progetto', 'numero', 'data'].forEach(k => { if (n.o) delete n.o[k]; });
    const progetto = n.o?.blocchi?.l?.cambi?.progetto;
    if (progetto?.o) delete progetto.o.testo;
    return n;
  }

  let partenza = null;
  let conto = null;
  let modelloMio = null;
  let avvisa = null;
  let inModello = false;
  let tempo;
  let toccato = false;
  const caratteri = Promise.all([400, 500, 700].map(w => document.fonts.load(`${w} 20px "Documento Inter"`)));

  function leggiDocumento() {
    const d = confronta(partenza, stato);
    return d ? { cliente: nomeCliente(partenza.cliente), modifiche: d } : null;
  }

  function allineaPrezzi() {
    if (!conto) return;
    const mio = blocco('prezzo'), suo = blocco('prezzo', partenza);
    const diverso = (a, b) => centesimi(a) !== centesimi(b) ? centesimi(a) / 100 : null;
    const voluti = partenza.tipo === 'confronto'
      ? suo.offerte.map(o => { const m = mio.offerte.find(x => x.chiave === o.chiave); return m ? diverso(m.prezzo, o.prezzo) : null; })
      : [diverso(mio.finale, suo.finale)];
    if (voluti.every(v => v === null)) return;
    const mie = confronta(partenza, ferma(copia(stato), partenza));
    partenza = genera({ ...conto(voluti), modello: modelloMio });
    stato = ferma(aggiorna(applica(copia(partenza), mie)), partenza);
  }

  const PROGETTO = 'Il tuo nuovo sito';
  const ESEMPIO = ['seo', 'social', 'uiux'];

  function esempio() {
    const scelte = ESEMPIO.map(k => stato.catalogo.funzioni.find(f => f.chiave === k)).filter(Boolean);
    const p = blocco('prezzo');
    const { sito } = stato.catalogo;
    p.voci = [{ chiave: 'sito', nome: sito.nome.replace('{pagine}', '5'), testo: sito.testo, qta: '1', prezzo: '' }, ...scelte.map(f => ({ chiave: f.chiave, nome: S(f.singolare) || f.nome, testo: f.testo, qta: '1', prezzo: '' }))];
    p.finale = '597';
    p.dettagli = false;
    const offerte = [[nomi().pkg_base || 'Base', '397'], [nomi().pkg_pro || 'Pro', '597'], [nomi().pkg_premium || 'Premium', '997']];
    p.offerte = offerte.map(([nome, prezzo], i) => ({ chiave: 'offerta' + i, nome, prezzo }));
    const riga = (chiave, nome, valori, descrizione = '') => ({ chiave, nome, descrizione, valori: valori.map((testo, i) => ({ chiave: 'offerta' + i, testo })) });
    p.righe = [riga('pagine', 'Pagine', ['3', '5', '10'], sito.testo), riga('round', 'Round di revisioni', ['1', '2', '3']), ...scelte.map((f, i) => riga(f.chiave, f.nome, [i ? 'no' : 'sì', 'sì', 'sì'], f.testo))];
    const r = blocco('revisioni');
    if (r) r.round = '2';
  }

  function daSalvare() {
    const base = blocchiBase();
    const n = copia(stato);
    ['id', 'cliente', 'referente', 'numero', 'data', 'tipo'].forEach(k => { n[k] = base[k]; });
    if (n.progetto === PROGETTO) n.progetto = base.progetto;
    n.catalogo.listino = copia(base.catalogo.listino);
    n.blocchi.forEach(b => {
      const suo = base.blocchi.find(x => x.chiave === b.chiave);
      if (b.tipo === 'prezzo') ['offerte', 'righe', 'voci', 'finale', 'sconto', 'nomeSconto', 'iva', 'dettagli'].forEach(k => { b[k] = copia(suo[k]); });
      if (b.tipo === 'revisioni') { b.round = suo.round; b.extra = suo.extra; }
      if (b.tipo === 'pagamento') { b.testo = suo.testo; b.rate.forEach((r, i) => { r.quota = suo.rate[i]?.quota ?? ''; }); }
      if (b.tipo === 'rate') b.rate.forEach(r => { r.quota = ''; });
    });
    return confronta(base, n) || VUOTO;
  }

  function parti(doc) {
    stato = doc;
    Object.assign(stato, { id: 'modello', cliente: 'Nome cliente', referente: '' });
    stato.progetto = S(stato.progetto) || PROGETTO;
    esempio();
  }

  async function apriModello({ modello, salva }) {
    await caratteri;
    avvisa = conto = null;
    inModello = true;
    toccato = false;
    clearTimeout(tempo);
    modelloMio = modello;
    parti(applicato(modello));
    stato.tipo = 'preventivo';
    partenza = copia(stato);
    document.body.classList.add('modello');
    azzera();
    messaggio('');
    avvisa = salva;
  }

  function azzera() {
    storia = [];
    ultimo = JSON.stringify(stato);
    aperto = vistaPrima = -1;
    altoElenco = 0;
    stileDi = seguito = meta = '';
    scritteAperte.clear();
    clearTimeout(attesa);
    pannello();
    impagina();
    $('#pannello').scrollTop = $('#foglio').scrollTop = 0;
    vista(false);
  }

  async function apri({ config, totali, documento, modello, cambiato, prezzi }) {
    await caratteri;
    avvisa = conto = null;
    inModello = false;
    document.body.classList.remove('modello');
    modelloMio = modello;
    toccato = false;
    clearTimeout(tempo);
    partenza = genera({ config, totali, modello });
    const mie = documento?.modifiche && (documento.cliente === nomeCliente(partenza.cliente) ? documento.modifiche : senzaCliente(documento.modifiche));
    stato = ferma(aggiorna(applica(copia(partenza), mie)), partenza);
    azzera();
    messaggio('');
    avvisa = cambiato || null;
    conto = prezzi || null;
  }

  registra = function (stacca) {
    allineaPrezzi();
    if (inModello) esempio(); else ferma(stato, partenza);
    const ora = JSON.stringify(stato);
    if (ora === ultimo) return;
    if (stacca || Date.now() - quando > 1200 || !storia.length) storia.push(ultimo);
    if (storia.length > 100) storia.shift();
    quando = stacca ? 0 : Date.now();
    ultimo = ora;
    if ($('#annulla')) $('#annulla').disabled = false;
    segnala();
  };
  annulla = window.preventivo.annulla = function () {
    if (!storia.length) return;
    stato = JSON.parse(storia.pop());
    allineaPrezzi();
    ultimo = JSON.stringify(stato);
    if (typeof aperto === 'number' && aperto >= stato.blocchi.length) aperto = -1;
    stileDi = '';
    pannello();
    clearTimeout(attesa);
    attesa = setTimeout(impagina);
    segnala();
  };
  function segnala() {
    toccato = true;
    const togli = $('#togli-mie');
    if (togli) togli.disabled = !confronta(partenza, stato);
    clearTimeout(tempo);
    tempo = setTimeout(consegna, 250);
  }
  function consegna() {
    clearTimeout(tempo);
    if (toccato) avvisa?.(inModello ? daSalvare() : leggiDocumento());
  }

  const pannelloVero = pannello;
  pannello = function () {
    pannelloVero();
    const radice = $('#pannello');
    if (!partenza) { radice.replaceChildren(); return; }
    const togli = q => radice.querySelectorAll(q).forEach(e => { (e.closest('.campo') || e.closest('.spunta') || e).remove(); });
    togli('[data-p="aspetto.font"]');
    if (inModello) { soloModello(radice, togli); return; }
    if (aperto !== -1) { soloPrezzi(radice, togli); return; }
    radice.querySelector('h1').textContent = stato.tipo === 'confronto' ? 'Scheda confronto' : 'Preventivo';
    const tipo = radice.querySelector('#tipo');
    if (stato.tipo === 'confronto') tipo.closest('.campo').remove();
    else tipo.querySelector('[value=confronto]').remove();
    radice.querySelector('.azioni').innerHTML = `<button type="button" class="tasto primario" id="crm-pdf">Scarica il PDF</button><button type="button" class="tasto" id="usa-sempre">Usa per i prossimi</button><button type="button" class="tasto" id="togli-mie" ${confronta(partenza, stato) ? '' : 'disabled'}>Togli modifiche</button>`;
    radice.querySelector('[data-apri=catalogo]')?.closest('.blocco').remove();
  };
  function soloModello(radice, togli) {
    togli('[data-p="cliente"], [data-p="referente"], [data-p="data"], [data-p="numero"]');
    if (aperto === -1) {
      radice.querySelector('h1').textContent = 'Modello';
      radice.querySelector('#tipo').querySelector('[value=offerta]')?.remove();
      radice.querySelectorAll('#tipo option').forEach(o => { o.textContent = TIPI[o.value][0]; });
      radice.querySelector('.azioni').innerHTML = '<button type="button" class="tasto largo" id="modello-zero">Torna a quello di partenza</button>';
      radice.querySelector('.guida').textContent = 'Scrivi qui una volta: vale per tutti i prossimi preventivi. Nomi, prezzi e cliente sono solo di esempio.';
      const catalogo = radice.querySelector('[data-apri=catalogo]');
      if (catalogo) catalogo.textContent = 'Descrizioni dei servizi';
      return;
    }
    if (aperto === 'catalogo') { radice.querySelector('h1').textContent = 'Descrizioni dei servizi'; radice.querySelector('.corpo > p')?.remove(); return; }
    if (typeof aperto !== 'number') return;
    const b = stato.blocchi[aperto], p = `blocchi.${aperto}`;
    if (b.tipo === 'prezzo') radice.querySelector('.corpo').innerHTML = input(`${p}.titolo`, 'Titolo') + area(`${p}.nota`, 'Nota fiscale', 4) + scritte('prezzo') + (stato.tipo === 'confronto' ? spunta(`${p}.descrizioni`, 'Sotto il confronto spiega i servizi') : '') + '<p class="nel-calcolatore">Servizi e prezzi arrivano dal calcolatore. Le descrizioni si scrivono in «Descrizioni dei servizi».</p>';
    if (b.tipo === 'revisioni') togli(`[data-p="${p}.round"], [data-p="${p}.extra"]`);
    if (b.tipo === 'pagamento' || b.tipo === 'rate') {
      togli(`[data-p^="${p}.rate."][data-p$=".quota"], [data-p="${p}.testo"], [data-piu="${p}.rate"]`);
      radice.querySelectorAll(`[data-togli^="${p}.rate."]`).forEach(e => e.closest('.comandi')?.remove());
      radice.querySelector('.quante')?.remove();
    }
  }
  function soloPrezzi(radice, togli) {
    const prezzo = via('prezzo');
    if (aperto !== +prezzo.split('.')[1]) return;
    togli(`[data-p="${prezzo}.sconto"], [data-p="${prezzo}.iva"], [data-p="${prezzo}.dettagli"], [data-p^="${prezzo}.voci."][data-p$=".prezzo"], [data-listino="${prezzo}.voci"], [data-piu="${prezzo}.offerte"]`);
    if (!S(blocco('prezzo').sconto)) togli(`[data-p="${prezzo}.nomeSconto"]`);
    radice.querySelectorAll(`[data-togli^="${prezzo}.offerte."], [data-ordina^="${prezzo}.offerte."]`).forEach(e => e.closest('.comandi')?.remove());
    const iva = S(blocco('prezzo').iva) ? ', IVA compresa' : '';
    radice.querySelectorAll(`[data-p="${prezzo}.finale"], [data-p^="${prezzo}.offerte."][data-p$=".prezzo"]`).forEach(e => { e.closest('.campo').querySelector('label').textContent = 'Prezzo finale' + iva; });
    radice.querySelector('.corpo').insertAdjacentHTML('afterbegin', '<p class="nel-calcolatore">Se cambi un prezzo qui, cambia anche nel calcolatore. Se lo svuoti torna quello calcolato. Sconto e IVA si cambiano nel calcolatore.</p>');
  }
  $('#pannello').addEventListener('change', e => {
    const p = e.target.dataset.p || '';
    if (partenza && p.startsWith(via('prezzo')) && /\.(finale|prezzo)$/.test(p)) e.target.value = leggi(p);
  });

  $('#pannello').addEventListener('click', async e => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'modello-zero') {
      if (!confirm('Cancello quello che hai scritto nel modello e torno ai testi di partenza?')) return;
      const tipo = stato.tipo;
      parti(blocchiBase());
      stato.tipo = tipo;
      aperto = -1;
      stileDi = '';
      dopo(true);
      messaggio('Modello di partenza. «Annulla» rimette il tuo.');
    }
    if (t.id === 'crm-pdf') { consegna(); t.disabled = true; try { await window.documentoCrm.scarica?.(); } catch (x) { messaggio(x.message); } t.disabled = false; }
    if (t.id === 'usa-sempre') {
      if (!confirm('Uso testi, stile e ordine di questo documento anche per i prossimi preventivi? Nome del cliente, progetto e prezzi restano fuori.')) return;
      window.documentoCrm.usaSempre?.(comeModello());
      messaggio('Fatto: i prossimi preventivi partono da qui.');
    }
    if (t.id === 'togli-mie') {
      if (!confirm('Tolgo tutte le modifiche fatte a questo documento?')) return;
      stato = ferma(copia(partenza), partenza);
      aperto = -1;
      stileDi = '';
      dopo(true);
      messaggio('Modifiche tolte. «Annulla» le rimette.');
    }
  });

  function comeModello() {
    const base = blocchiBase();
    const n = svuota(stato);
    const prima = applicato(modelloMio);
    const p = blocco('prezzo', stato);
    n.catalogo = copia(partenza.catalogo);
    n.catalogo.listino = copia(base.catalogo.listino);
    p.voci.forEach(v => {
      const da = blocco('prezzo', partenza).voci.find(x => x.chiave === v.chiave);
      if (!da) return;
      const f = v.chiave === 'sito' ? n.catalogo.sito : n.catalogo.funzioni.find(x => x.chiave === v.chiave);
      if (!f) return;
      f.testo = v.testo;
      if (v.nome === da.nome) return;
      if (v.chiave === 'sito') f.nome = v.nome.replace(/\d+/, '{pagine}');
      else if (S(v.qta) === '1' && S(f.singolare)) f.singolare = v.nome;
      else f.nome = v.nome;
    });
    (stato.tipo === 'confronto' ? p.righe : []).forEach(r => {
      const da = blocco('prezzo', partenza).righe.find(x => x.chiave === r.chiave);
      const f = r.chiave === 'pagine' ? n.catalogo.sito : n.catalogo.funzioni.find(x => x.chiave === r.chiave);
      if (da && f && r.descrizione !== da.descrizione) f.testo = r.descrizione;
    });
    ['id', 'cliente', 'referente', 'progetto', 'numero', 'data', 'tipo'].forEach(k => { n[k] = base[k]; });
    n.validita = stato.validita;
    n.blocchi.forEach(b => {
      const suo = base.blocchi.find(x => x.chiave === b.chiave);
      if (b.tipo === 'prezzo') ['offerte', 'righe', 'voci', 'finale', 'sconto', 'nomeSconto', 'iva'].forEach(k => { b[k] = copia(suo[k]); });
      if (b.tipo === 'revisioni') { b.round = suo.round; b.extra = suo.extra; }
      if (b.tipo === 'pagamento') { b.rate = copia(blocco('pagamento', prima).rate); b.testo = suo.testo; }
      if (b.tipo === 'rate') { spegniRate(n, b); b.rate.forEach(r => { r.quota = ''; }); }
    });
    n.progetto = prima.progetto;
    if (blocco('progetto', n)) blocco('progetto', n).testo = blocco('progetto', prima)?.testo ?? '';
    if (blocco('extra', n)) blocco('extra', n).voci = copia(blocco('extra', prima)?.voci ?? []);
    return confronta(base, n) || VUOTO;
  }

  const vuoto = b => ({ progetto: () => !S(b.testo), chi: () => !S(b.testo), testo: () => !S(b.testo) && !S(b.titolo), extra: () => !b.voci.length, lavori: () => !b.voci.some(v => v.foto) })[b.tipo]?.();
  async function pdf(jsPDF) {
    await caratteri;
    clearTimeout(attesa);
    const vero = stato;
    const seguiva = seguito;
    seguito = '';
    stato = copia(stato);
    stato.blocchi.forEach(b => {
      if (vuoto(b)) b.on = b.onConfronto = false;
      if (b.tipo === 'lavori') b.voci = b.voci.filter(v => v.foto);
    });
    try {
      impagina();
      $('#pagine').style.zoom = 1;
      return await foglioInPdf({ jsPDF, pagine: [...document.querySelectorAll('#pagine > .pagina')], caratteri: { 400: 'font/Inter-400.ttf', 500: 'font/Inter-500.ttf', 700: 'font/Inter-700.ttf' }, titolo: nomeFile() });
    } finally {
      stato = vero;
      seguito = seguiva;
      impagina();
    }
  }

  const cambia = document.createElement('button');
  cambia.type = 'button';
  cambia.id = 'cambia-vista';
  const vista = foglio => {
    document.body.classList.toggle('vede-foglio', foglio);
    cambia.textContent = foglio ? 'Torna ai testi' : 'Vedi il foglio';
    scrollTo(0, 0);
  };
  $('#foglio').addEventListener('click', () => { if (document.body.classList.contains('vede-foglio')) vista(false); }, true);
  cambia.addEventListener('click', () => vista(!document.body.classList.contains('vede-foglio')));
  document.body.append(cambia);
  vista(false);

  window.documentoCrm = { apri, apriModello, pdf, leggi: leggiDocumento, consegna, confronta, applica, comeModello };
  try { localStorage.removeItem('upersite-preventivo:modello'); } catch { }
  pannello();
})();
