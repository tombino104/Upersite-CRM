// Workflow a blocchi: si preparano una volta e si applicano ai clienti che si vuole.
// Qui c'è solo la descrizione (blocchi, testi, controlli), usata dal browser e dal server; li esegue server/flows.js.
//
// Un workflow è { id, name, enabled, start: { type, … }, blocks: [ … ] } e sta tra le automazioni del CRM (workflows).
// Applicandolo a un cliente se ne fa una copia ("percorso"): la si può cambiare senza toccare l'originale.
import { generateId } from './ids.js';
import { LEAD_STAGES, OPEN_STAGES } from './leads.js';
import { MAIL_PACKAGES } from './mailTemplates.js';

export const STATUS_OPTIONS = [
  { id: 'prospect', label: 'Prospect' }, { id: 'working', label: 'In lavorazione' },
  { id: 'paused', label: 'Sospeso' }, { id: 'completed', label: 'Completato' },
];
export const STAGE_OPTIONS = OPEN_STAGES.map(({ id, label }) => ({ id, label }));
export const PACKAGE_OPTIONS = Object.entries(MAIL_PACKAGES).map(([id, p]) => ({ id, label: p.label }));
export const PRIORITIES = ['Bassa', 'Media', 'Alta'];
export const WEEK_DAYS = ['Lunedi', 'Martedi', 'Mercoledi', 'Giovedi', 'Venerdi', 'Sabato', 'Domenica'];
export const WAIT_UNITS = [{ id: 'hours', one: 'ora', many: 'ore' }, { id: 'days', one: 'giorno', many: 'giorni' }, { id: 'weeks', one: 'settimana', many: 'settimane' }];
export const AUTO_BRIEF = 'brief'; // "il brief del pacchetto del cliente"

const labelOf = (list, id) => list.find(o => o.id === id)?.label || '';
const dayLabel = (day) => String(day || '').replace(/di$/, 'dì').toLowerCase();
const cut = (text, max = 60) => { const t = String(text || '').replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
const count = (n, unit) => { const u = WAIT_UNITS.find(x => x.id === unit) || WAIT_UNITS[1]; return `${n} ${Number(n) === 1 ? u.one : u.many}`; };

// ── Quando parte ──

export const STARTS = [
  { id: 'manual', label: 'Solo quando lo applico io a un cliente' },
  { id: 'created', label: 'Quando aggiungo un cliente nuovo' },
  { id: 'status', label: 'Quando un cliente cambia stato', field: 'a quale stato', options: STATUS_OPTIONS },
  { id: 'stage', label: 'Quando un prospect cambia fase', field: 'a quale fase', options: [...STAGE_OPTIONS, { id: 'won', label: labelOf(LEAD_STAGES, 'won') }] },
  { id: 'package', label: 'Quando scelgo il pacchetto', field: 'quale pacchetto', options: PACKAGE_OPTIONS, any: 'Uno qualsiasi' },
  { id: 'tag', label: 'Quando metto un\'etichetta', field: 'quale etichetta' },
  { id: 'payment', label: 'Quando segno pagata una rata' },
  { id: 'reply', label: 'Quando un cliente mi scrive' },
  { id: 'time', label: 'A un orario fisso' },
];

export const isAutomatic = (flow) => !!flow.start?.type && flow.start.type !== 'manual';

export function startText(start = {}) {
  const what = STARTS.find(s => s.id === start.type) || STARTS[0];
  const option = labelOf(what.options || [], start.value);
  switch (what.id) {
    case 'manual': return 'Parte quando lo applichi';
    case 'created': return 'Parte quando aggiungi un cliente';
    case 'status': return `Parte quando un cliente passa a «${option || '…'}»`;
    case 'stage': return `Parte quando un prospect passa a «${option || '…'}»`;
    case 'package': return option ? `Parte quando scegli il pacchetto ${option}` : 'Parte quando scegli un pacchetto';
    case 'tag': return `Parte quando metti l'etichetta «${start.value || '…'}»`;
    case 'payment': return 'Parte quando segni pagata una rata';
    case 'reply': return 'Parte quando un cliente ti scrive';
    default: {
      const every = start.every === 'week' ? `ogni ${dayLabel(start.day) || '…'}` : start.every === 'month' ? `il ${start.dayOfMonth || '…'} di ogni mese` : 'ogni giorno';
      return `Parte ${every} alle ${start.time || '…'}`;
    }
  }
}

// Cosa manca perché possa partire ('' = a posto)
export function startProblem(start = {}) {
  if (['status', 'stage', 'tag'].includes(start.type) && !start.value) return 'Scegli quando deve partire';
  if (start.type !== 'time') return '';
  if (!/^\d{2}:\d{2}$/.test(start.time || '')) return 'Scegli l\'ora';
  if (start.every === 'week' && !WEEK_DAYS.includes(start.day)) return 'Scegli il giorno';
  if (start.every === 'month' && !(start.dayOfMonth >= 1 && start.dayOfMonth <= 28)) return 'Scegli un giorno del mese da 1 a 28';
  return '';
}

// ── Blocchi ──

// needs: 'customer' = ha senso solo con un cliente
export const BLOCKS = [
  { type: 'email', group: 'Email', label: 'Prepara un\'email', hint: 'La trovi pronta: parte solo quando premi Invia', needs: 'customer', fresh: { template: '' } },
  { type: 'reply', group: 'Email', label: 'Aspetta che risponda', hint: 'Se risponde si ferma, se no va avanti', needs: 'customer', fresh: { days: 5, then: 'stop' } },
  { type: 'wait', group: 'Tempi', label: 'Aspetta qualche giorno', hint: 'Ore, giorni o settimane', fresh: { amount: 3, unit: 'days' } },
  { type: 'if', group: 'Tempi', label: 'Se… allora…', hint: 'Due strade diverse', needs: 'customer', fresh: { test: 'replied', value: '', yes: [], no: [] } },
  { type: 'task', group: 'Cose da fare', label: 'Aggiungi un to-do', hint: 'Nella scheda del cliente', needs: 'customer', fresh: { title: '', details: '', priority: 'Media', days: '', hold: false } },
  { type: 'notify', group: 'Cose da fare', label: 'Mandami una notifica', hint: 'Sui dispositivi dove le hai attivate', fresh: { text: '' } },
  { type: 'note', group: 'Scheda cliente', label: 'Scrivi una nota', hint: 'Tra le note del cliente', needs: 'customer', fresh: { text: '' } },
  { type: 'status', group: 'Scheda cliente', label: 'Cambia stato', hint: 'Prospect, in lavorazione…', needs: 'customer', fresh: { value: '' } },
  { type: 'stage', group: 'Scheda cliente', label: 'Cambia fase', hint: 'Della pipeline dei prospect', needs: 'customer', fresh: { value: '' } },
  { type: 'tag', group: 'Scheda cliente', label: 'Metti o togli un\'etichetta', hint: '', needs: 'customer', fresh: { mode: 'add', value: '' } },
  { type: 'backup', group: 'Altro', label: 'Fai un backup', hint: 'Nella cartella dei backup', fresh: {} },
  { type: 'stop', group: 'Altro', label: 'Finisci qui', hint: 'Utile dentro «Se… allora…»', fresh: {} },
];
export const BLOCK_BY_TYPE = Object.fromEntries(BLOCKS.map(b => [b.type, b]));

export const TESTS = [
  { id: 'replied', label: 'ha risposto alle email' },
  { id: 'status', label: 'ha lo stato', options: STATUS_OPTIONS },
  { id: 'package', label: 'ha il pacchetto', options: PACKAGE_OPTIONS },
  { id: 'tag', label: 'ha l\'etichetta' },
  { id: 'email', label: 'ha un indirizzo email' },
  { id: 'unpaid', label: 'ha rate da pagare' },
];

export const newBlock = (type, values = {}) => ({ id: generateId(), type, ...structuredClone(BLOCK_BY_TYPE[type].fresh), ...values });

export function templateName(id, templates = []) {
  if (id === AUTO_BRIEF) return 'Brief del suo pacchetto';
  return templates.find(t => t.id === id)?.name || '';
}

// Il blocco in una riga, com'è scritto nell'elenco e nel percorso di un cliente
export function blockText(block, templates = []) {
  switch (block.type) {
    case 'email': return `Email «${templateName(block.template, templates) || '…'}»`;
    case 'reply': return `Aspetta una risposta per ${count(block.days, 'days')}`;
    case 'wait': return `Aspetta ${count(block.amount, block.unit)}`;
    case 'if': return `Se ${testText(block)}`;
    case 'task': return `To-do: ${cut(block.title) || '…'}`;
    case 'notify': return `Notifica: ${cut(block.text) || '…'}`;
    case 'note': return `Nota: ${cut(block.text) || '…'}`;
    case 'status': return `Stato: ${labelOf(STATUS_OPTIONS, block.value) || '…'}`;
    case 'stage': return `Fase: ${labelOf(STAGE_OPTIONS, block.value) || '…'}`;
    case 'tag': return `${block.mode === 'remove' ? 'Togli' : 'Metti'} l'etichetta «${block.value || '…'}»`;
    case 'backup': return 'Backup';
    default: return 'Fine';
  }
}

export function testText(block) {
  const test = TESTS.find(t => t.id === block.test) || TESTS[0];
  const value = test.options ? labelOf(test.options, block.value) : test.id === 'tag' ? block.value : '';
  return `${test.label}${test.options || test.id === 'tag' ? ` «${value || '…'}»` : ''}`;
}

const positive = (value, max) => Number(value) >= 1 && Number(value) <= max && Number.isInteger(Number(value));

// Cosa manca a un blocco ('' = a posto). `templates` serve solo per le email.
export function blockProblem(block, templates) {
  switch (block.type) {
    case 'email': return !block.template ? 'Scegli il modello' : templates && !templateName(block.template, templates) ? 'Il modello non c\'è più: scegline un altro' : '';
    case 'reply': return positive(block.days, 365) ? '' : 'Scrivi quanti giorni aspettare';
    case 'wait': return positive(block.amount, 365) ? '' : 'Scrivi quanto aspettare';
    case 'if': return (TESTS.find(t => t.id === block.test)?.options || block.test === 'tag') && !block.value ? 'Completa la condizione' : '';
    case 'task': return String(block.title || '').trim() ? '' : 'Scrivi cosa c\'è da fare';
    case 'notify': case 'note': return String(block.text || '').trim() ? '' : 'Scrivi il testo';
    case 'status': case 'stage': case 'tag': return block.value ? '' : 'Scegli il valore';
    default: return '';
  }
}

// ── Elenco dei blocchi (con i due rami di "Se… allora…") ──

export function eachBlock(blocks, visit) {
  for (const block of blocks || []) {
    visit(block);
    if (block.type === 'if') { eachBlock(block.yes, visit); eachBlock(block.no, visit); }
  }
}
export function findBlock(blocks, id) {
  let found = null;
  eachBlock(blocks, b => { if (b.id === id) found = b; });
  return found;
}
const mapLists = (blocks, change) => change(blocks.map(b => (b.type === 'if' ? { ...b, yes: mapLists(b.yes, change), no: mapLists(b.no, change) } : b)));
export const updateBlock = (blocks, id, changes) => mapLists(blocks, list => list.map(b => (b.id === id ? { ...b, ...changes } : b)));
export const removeBlock = (blocks, id) => mapLists(blocks, list => list.filter(b => b.id !== id));

// Posto nell'elenco: { parent: id del "Se" o null, branch: 'yes' | 'no', index }
export function insertBlock(blocks, { parent, branch, index }, block) {
  const put = list => [...list.slice(0, index), block, ...list.slice(index)];
  if (!parent) return put(blocks);
  return mapLists(blocks, list => list.map(b => (b.id === parent ? { ...b, [branch]: put(b[branch]) } : b)));
}
export function moveBlock(blocks, id, place) {
  const block = findBlock(blocks, id);
  // Un "Se" non può finire dentro sé stesso
  if (!block || (place.parent && (place.parent === id || findBlock([block], place.parent)))) return blocks;
  const list = place.parent ? findBlock(blocks, place.parent)[place.branch] : blocks;
  const from = list.findIndex(b => b.id === id);
  const index = from >= 0 && from < place.index ? place.index - 1 : place.index;
  if (from === index) return blocks;
  return insertBlock(removeBlock(blocks, id), { ...place, index }, block);
}
export const copyBlocks = (blocks) => (blocks || []).map(b => ({ ...b, id: generateId(), ...(b.type === 'if' ? { yes: copyBlocks(b.yes), no: copyBlocks(b.no) } : {}) }));

export function flowProblems(flow, templates) {
  const problems = [];
  const start = startProblem(flow.start);
  if (start) problems.push(start);
  const withoutCustomer = flow.start?.type === 'time' && !flow.start.customerId;
  let blocks = 0;
  eachBlock(flow.blocks, b => {
    blocks += 1;
    const problem = blockProblem(b, templates) || (withoutCustomer && BLOCK_BY_TYPE[b.type]?.needs ? 'Scegli su quale cliente lavora («Quando parte»)' : '');
    if (problem) problems.push(problem);
  });
  if (!blocks) problems.push('Aggiungi almeno un blocco');
  return problems;
}

// Il primo problema dei blocchi, per chi li esegue ('' = si può partire)
export function blocksProblem(blocks, templates) {
  let problem = '';
  eachBlock(blocks, b => { problem = problem || blockProblem(b, templates); });
  return problem;
}

// ── Controllo di quello che arriva dal browser ──

const MAX_BLOCKS = 80;
const text = (value, max) => String(value ?? '').replace(/\r\n/g, '\n').slice(0, max);
const oneOf = (value, list, otherwise) => (list.includes(value) ? value : otherwise);
const whole = (value, max, otherwise) => (positive(value, max) ? Number(value) : otherwise);

export function cleanBlocks(input, budget = { left: MAX_BLOCKS }, depth = 0) {
  const seen = budget.seen || (budget.seen = new Set());
  const result = [];
  for (const b of Array.isArray(input) ? input : []) {
    if (!b || !BLOCK_BY_TYPE[b.type] || budget.left <= 0 || (b.type === 'if' && depth >= 4)) continue;
    budget.left -= 1;
    const id = typeof b.id === 'string' && /^[\w-]{1,64}$/.test(b.id) && !seen.has(b.id) ? b.id : generateId();
    seen.add(id);
    const block = { id, type: b.type };
    if (b.type === 'email') block.template = text(b.template, 80);
    if (b.type === 'reply') Object.assign(block, { days: whole(b.days, 365, 5), then: oneOf(b.then, ['stop', 'go'], 'stop') });
    if (b.type === 'wait') Object.assign(block, { amount: whole(b.amount, 365, 1), unit: oneOf(b.unit, WAIT_UNITS.map(u => u.id), 'days') });
    if (b.type === 'task') Object.assign(block, { title: text(b.title, 300), details: text(b.details, 5000), priority: oneOf(b.priority, PRIORITIES, 'Media'), days: b.days === '' || b.days == null ? '' : Math.min(Math.max(Math.round(Number(b.days)) || 0, 0), 365), hold: b.hold === true });
    if (b.type === 'notify') block.text = text(b.text, 300);
    if (b.type === 'note') block.text = text(b.text, 20000);
    if (['status', 'stage', 'tag'].includes(b.type)) block.value = text(b.value, 80);
    if (b.type === 'tag') block.mode = oneOf(b.mode, ['add', 'remove'], 'add');
    if (b.type === 'if') Object.assign(block, { test: oneOf(b.test, TESTS.map(t => t.id), 'replied'), value: text(b.value, 80), yes: cleanBlocks(b.yes, budget, depth + 1), no: cleanBlocks(b.no, budget, depth + 1) });
    result.push(block);
  }
  return result;
}

// ── Percorso di un cliente ──

// Primo blocco ancora da fare, seguendo la strada presa nei "Se" (null = finito)
export function nextBlock(blocks, done) {
  for (const block of blocks) {
    const result = done[block.id];
    if (!result) return block;
    if (result.end) return null;
    if (block.type === 'if') {
      const inside = nextBlock(result.branch === 'yes' ? block.yes : block.no, done);
      if (inside) return inside;
      if (endsInside(result.branch === 'yes' ? block.yes : block.no, done)) return null;
    }
  }
  return null;
}
// "Finisci qui" dentro un ramo chiude tutto il percorso, non solo quel ramo
function endsInside(blocks, done) {
  return blocks.some(b => done[b.id]?.end || (b.type === 'if' && done[b.id] && endsInside(done[b.id].branch === 'yes' ? b.yes : b.no, done)));
}

// Il percorso in fila, com'è andato: { block, depth, state: 'done' | 'now' | 'next', result, branch }
export function runSteps(run) {
  const current = ['done', 'stopped'].includes(run.status) ? null : nextBlock(run.blocks, run.done);
  const steps = [];
  const walk = (blocks, depth, branch) => {
    for (const block of blocks) {
      const result = run.done[block.id];
      steps.push({ block, depth, branch, result, state: result ? 'done' : block.id === current?.id ? 'now' : 'next' });
      if (block.type !== 'if') continue;
      if (!result || result.branch === 'yes') walk(block.yes, depth + 1, 'yes');
      if (!result || result.branch === 'no') walk(block.no, depth + 1, 'no');
    }
  };
  walk(run.blocks, 0, '');
  return steps;
}

// Si aspetta te? (email da inviare, dato mancante, email cancellata)
export const needsYou = (run) => run.status === 'active' && !!run.waiting && (run.waiting.type === 'fix' || (run.waiting.type === 'email' && !run.waiting.sendAt));

// ── Vecchie automazioni ──

// Quelle a linee e nodi continuano a girare com'erano. Aprendole si passano ai blocchi, se si può (altrimenti null).
export function fromLegacy(workflow) {
  const nodes = workflow.nodes || [];
  const trigger = nodes.find(n => n.type === 'triggerNode');
  if (!trigger) return null;
  const config = trigger.data?.eventConfig || {};
  const day = WEEK_DAYS.includes(config.day) ? config.day : '';
  const starts = {
    'customer.created': { type: 'created' },
    'payment.registered': { type: 'payment' },
    'schedule.daily': { type: 'time', every: 'day', time: config.time || '' },
    'schedule.weekly': { type: 'time', every: 'week', time: config.time || '', day },
    'schedule.monthly': { type: 'time', every: 'month', time: config.time || '', dayOfMonth: Math.min(parseInt(config.dayOfMonth, 10) || 0, 28) || '' },
  };
  const start = starts[trigger.data?.eventType];
  if (!start) return null;
  const blocks = [];
  let at = trigger;
  for (let steps = 0; steps <= nodes.length; steps++) {
    const out = (workflow.edges || []).filter(e => e.source === at.id);
    if (out.length > 1) return null; // più strade: resta com'era
    const next = nodes.find(n => n.id === out[0]?.target);
    if (!next || next.type === 'endNode') {
      if (!blocks.length) return null;
      return { id: workflow.id, name: workflow.name || '', enabled: workflow.enabled !== false, start, blocks, createdAt: workflow.createdAt };
    }
    const block = next.type === 'actionNode' ? legacyAction(next.data || {}) : null;
    if (!block) return null;
    // Un cliente preciso ha senso solo negli orari fissi, dove il cliente non arriva da solo
    const customerId = next.data.config?.customerId;
    if (customerId) {
      if (start.type !== 'time' || (start.customerId && start.customerId !== customerId)) return null;
      start.customerId = customerId;
    }
    blocks.push(block);
    at = next;
  }
  return null;
}

function legacyAction({ actionType, config = {} }) {
  const words = (value) => String(value || '').replace(/\{\{\s*(?:cliente|customer)\.(\w+)\s*\}\}/g, (all, key) => ({
    nome: '[nome-completo]', name: '[nome-completo]', azienda: '[azienda]', company: '[azienda]', email: '[mail]', telefono: '[telefono]', phone: '[telefono]', website: '[sito]',
  }[key] || all)).replace(/\{\{\s*data_corrente\s*\}\}/g, '[oggi]');
  switch (actionType) {
    case 'move_customer_status': return newBlock('status', { value: labelOf(STATUS_OPTIONS, config.targetStatus) ? config.targetStatus : '' });
    case 'add_tag': return newBlock('tag', { mode: 'add', value: config.tag || '' });
    case 'remove_tag': return newBlock('tag', { mode: 'remove', value: config.tag || '' });
    case 'create_task': {
      const every = { giorni: 1, settimane: 7, mesi: 30 }[config.dueDateType];
      if (config.dueDateType === 'custom') return null;
      return newBlock('task', { title: words(config.title), details: words(config.description), priority: oneOf(config.priority, PRIORITIES, 'Media'), days: every ? every * (parseInt(config.dueDateValue, 10) || 1) : '' });
    }
    case 'create_note': return newBlock('note', { text: words(config.text ?? config.content ?? config.note) });
    case 'backup': case 'create_backup': return newBlock('backup');
    default: return null;
  }
}

// ── Workflow pronti ──

export const EXAMPLES = [
  {
    id: 'first', name: 'Primo contatto', about: 'Brief del pacchetto, sollecito se non risponde, poi una chiamata',
    build: () => ({
      start: { type: 'manual' },
      blocks: [
        newBlock('email', { template: AUTO_BRIEF }), newBlock('reply', { days: 5 }), newBlock('email', { template: 'followup' }), newBlock('reply', { days: 7 }),
        newBlock('task', { title: 'Chiama [nome-completo]: non ha risposto', priority: 'Alta', days: 0 }),
      ],
    }),
  },
  {
    id: 'work', name: 'Inizio lavori', about: 'Email di avvio e to-do per partire col sito',
    build: () => ({
      start: { type: 'manual' },
      blocks: [
        newBlock('status', { value: 'working' }), newBlock('email', { template: 'start' }), newBlock('task', { title: 'Raccogli logo, testi e foto di [attivita]', days: 5, hold: true }),
        newBlock('task', { title: 'Prepara la prima bozza del sito', days: 10 }),
      ],
    }),
  },
  {
    id: 'done', name: 'Consegna e recensione', about: 'Email di consegna, poi dopo due settimane chiedi una recensione',
    build: () => ({
      start: { type: 'manual' },
      blocks: [newBlock('email', { template: 'done' }), newBlock('status', { value: 'completed' }), newBlock('wait', { amount: 2, unit: 'weeks' }), newBlock('task', { title: 'Chiedi una recensione a [nome]', days: 2 })],
    }),
  },
  {
    id: 'backup', name: 'Backup ogni sera', about: 'Una copia dei dati alle 21:00',
    build: () => ({ start: { type: 'time', every: 'day', time: '21:00' }, blocks: [newBlock('backup')] }),
  },
];
