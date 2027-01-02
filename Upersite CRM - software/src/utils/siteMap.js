import { generateId } from './ids.js';

const MAX_ITEMS = 400;
export const PAGE_WIDTH = 220;
const GAP_X = 36;
const GAP_Y = 70;

export const PAGE_STATES = {
    todo: { label: 'Da fare', color: '#98A09A' },
    doing: { label: 'In corso', color: '#E3A93C' },
    done: { label: 'Fatta', color: '#3A9A6B' },
};
const STATE_WORDS = { 'da fare': 'todo', 'in corso': 'doing', fatta: 'done', fatto: 'done', todo: 'todo', doing: 'doing', done: 'done' };
const nextState = { todo: 'doing', doing: 'done', done: 'todo' };

const line = (value, size) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, size);
const coord = value => (Number.isFinite(value) ? Math.round(value) : null);

export const emptyMap = () => ({ items: [], links: [] });
export const newPage = (title = 'Nuova pagina', extra = {}) => ({ id: generateId(), type: 'page', title, state: 'todo', sections: [], note: '', x: null, y: null, ...extra });
export const newMemo = (extra = {}) => ({ id: generateId(), type: 'memo', title: 'Appunto', state: 'todo', sections: [], note: '', x: null, y: null, ...extra });
export const newSection = (text = '') => ({ id: generateId(), text, done: false });

export function cleanMap(raw) {
    const ids = new Set();
    const items = (Array.isArray(raw?.items) ? raw.items : []).filter(i => i && typeof i === 'object').slice(0, MAX_ITEMS).map(i => {
        const id = i.id && !ids.has(String(i.id)) ? String(i.id).slice(0, 60) : generateId();
        ids.add(id);
        return {
            id, type: i.type === 'memo' ? 'memo' : 'page', title: i.type === 'memo' ? String(i.title ?? '').slice(0, 1000) : line(i.title, 120),
            state: PAGE_STATES[i.state] ? i.state : 'todo', note: String(i.note || '').slice(0, 2000),
            sections: (Array.isArray(i.sections) ? i.sections : []).slice(0, 60).map(s => ({ id: String(s?.id || generateId()), text: line(s?.text, 160), done: s?.done === true })),
            x: coord(i.x), y: coord(i.y),
        };
    });
    const pairs = new Set();
    const links = (Array.isArray(raw?.links) ? raw.links : []).filter(l => {
        const pair = `${l?.from}>${l?.to}`;
        if (!l || l.from === l.to || !ids.has(l.from) || !ids.has(l.to) || pairs.has(pair)) return false;
        pairs.add(pair);
        return true;
    }).map(l => ({ id: String(l.id || generateId()), from: l.from, to: l.to, label: line(l.label, 60) }));
    return { items, links };
}

export const isEmptyMap = map => !map?.items?.length;

export function pageProgress(page) {
    if (page.state === 'done') return 1;
    if (page.sections.length) return page.sections.filter(s => s.done).length / page.sections.length;
    return page.state === 'doing' ? 0.5 : 0;
}

export function mapProgress(map) {
    const pages = (map?.items || []).filter(i => i.type === 'page');
    const sum = pages.reduce((total, p) => total + pageProgress(p), 0);
    return { done: pages.filter(p => p.state === 'done').length, total: pages.length, percent: pages.length ? Math.round((sum / pages.length) * 100) : 0 };
}

export const changeItem = (map, id, fn) => ({ ...map, items: map.items.map(i => (i.id === id ? fn(i) : i)) });

const withState = (page, state) => ({ ...page, state, sections: page.sections.map(s => (state === 'done' ? { ...s, done: true } : state === 'todo' ? { ...s, done: false } : s)) });
export const turnPage = (map, id) => changeItem(map, id, p => withState(p, nextState[p.state]));
export const setPageState = (map, id, state) => changeItem(map, id, p => withState(p, state));

export function setSections(page, sections) {
    const done = sections.filter(s => s.done).length;
    const state = !sections.length ? page.state : done === sections.length ? 'done' : done ? 'doing' : page.state === 'done' ? 'doing' : page.state;
    return { ...page, sections, state };
}
export const tickSection = (map, id, sectionId) => changeItem(map, id, p => setSections(p, p.sections.map(s => (s.id === sectionId ? { ...s, done: !s.done } : s))));

export const removeItems = (map, ids) => ({ items: map.items.filter(i => !ids.includes(i.id)), links: map.links.filter(l => !ids.includes(l.from) && !ids.includes(l.to)) });

export function mapTree(map) {
    const pages = map.items.filter(i => i.type === 'page');
    const byId = new Map(pages.map(p => [p.id, p]));
    const parents = new Map();
    const climbs = (from, to) => { for (let at = from; at; at = parents.get(at)) if (at === to) return true; return false; };
    const tree = new Set();
    for (const l of map.links) {
        if (!byId.has(l.from) || !byId.has(l.to) || parents.has(l.to) || climbs(l.from, l.to)) continue;
        parents.set(l.to, l.from);
        tree.add(l.id);
    }
    const inner = new Map();
    for (const l of map.links) if (tree.has(l.id)) inner.set(l.from, [...(inner.get(l.from) || []), l.to]);
    const node = id => ({ page: byId.get(id), children: (inner.get(id) || []).map(node) });
    return { roots: pages.filter(p => !parents.has(p.id)).map(p => node(p.id)), extra: map.links.filter(l => !tree.has(l.id)) };
}

export const itemHeight = item => (item.type === 'memo'
    ? 34 + String(item.title).split('\n').reduce((rows, text) => rows + Math.max(1, Math.ceil(text.length / 28)), 0) * 19
    : 76 + (item.sections.length ? 10 + item.sections.length * 24 : 0) + (item.note ? 24 : 0));

export function layoutMap(map) {
    const { roots } = mapTree(map);
    const place = new Map();
    const tall = [];
    const measure = (node, depth) => {
        tall[depth] = Math.max(tall[depth] || 0, itemHeight(node.page));
        const inside = node.children.map(c => measure(c, depth + 1));
        node.width = Math.max(PAGE_WIDTH, inside.reduce((sum, w) => sum + w, 0) + GAP_X * Math.max(0, inside.length - 1));
        return node.width;
    };
    roots.forEach(r => measure(r, 0));
    const top = depth => tall.slice(0, depth).reduce((sum, h) => sum + h + GAP_Y, 0);
    const put = (node, left, depth) => {
        place.set(node.page.id, { x: Math.round(left + (node.width - PAGE_WIDTH) / 2), y: top(depth) });
        const inside = node.children.reduce((sum, c) => sum + c.width, 0) + GAP_X * Math.max(0, node.children.length - 1);
        let x = left + (node.width - inside) / 2;
        node.children.forEach(c => { put(c, x, depth + 1); x += c.width + GAP_X; });
    };
    let left = 0;
    roots.forEach(r => { put(r, left, 0); left += r.width + GAP_X * 2; });
    let memoY = 0;
    const items = map.items.map(i => {
        if (place.has(i.id)) return { ...i, ...place.get(i.id) };
        const at = { x: -PAGE_WIDTH - GAP_X * 2, y: memoY };
        memoY += itemHeight(i) + 24;
        return { ...i, ...at };
    });
    return { ...map, items };
}

const overlaps = (a, b) => Math.abs(a.x - b.x) < PAGE_WIDTH + 16 && a.y < b.y + itemHeight(b) + 16 && b.y < a.y + itemHeight(a) + 16;

export function placeNew(map) {
    const waiting = map.items.filter(i => i.x === null || i.y === null);
    if (!waiting.length) return map;
    if (waiting.length === map.items.length) return layoutMap(map);
    const placed = map.items.filter(i => i.x !== null && i.y !== null);
    const byId = new Map(placed.map(i => [i.id, i]));
    const order = [...waiting];
    for (let guard = order.length * order.length + 1; order.length && guard > 0; guard--) {
        const item = order.shift();
        const parentId = map.links.find(l => l.to === item.id)?.from;
        if (parentId && !byId.has(parentId) && order.some(o => o.id === parentId)) { order.push(item); continue; }
        const parent = byId.get(parentId);
        const at = { ...item, x: parent ? parent.x : Math.min(...placed.map(p => p.x)), y: parent ? parent.y + itemHeight(parent) + GAP_Y : Math.max(...placed.map(p => p.y + itemHeight(p))) + GAP_Y };
        while (placed.some(p => overlaps(at, p))) at.x += PAGE_WIDTH + GAP_X;
        placed.push(at);
        byId.set(at.id, at);
    }
    return { ...map, items: map.items.map(i => byId.get(i.id) || { ...i, x: 0, y: 0 }) };
}

export function toOutline(map, { positions = true } = {}) {
    const { roots, extra } = mapTree(map);
    const at = item => (positions ? { x: item.x, y: item.y } : {});
    const page = node => ({
        id: node.page.id, nome: node.page.title, stato: PAGE_STATES[node.page.state].label.toLowerCase(),
        sezioni: node.page.sections.map(s => ({ testo: s.text, fatta: s.done })), ...(node.page.note ? { note: node.page.note } : {}), ...at(node.page),
        sotto: node.children.map(page),
    });
    return {
        pagine: roots.map(page),
        collegamenti: extra.map(l => ({ da: l.from, a: l.to, ...(l.label ? { testo: l.label } : {}) })),
        appunti: map.items.filter(i => i.type === 'memo').map(i => ({ id: i.id, testo: i.title, ...at(i) })),
    };
}

export function fromOutline(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.pagine)) throw new Error('Il file non contiene una struttura: manca l\'elenco «pagine».');
    const items = [];
    const links = [];
    const ids = new Map();
    const names = new Map();
    const fresh = given => {
        const key = given === undefined || given === null ? '' : String(given);
        const id = key && !ids.has(key) ? key : generateId();
        if (key && !ids.has(key)) ids.set(key, id);
        return id;
    };
    const walk = (page, parent, depth) => {
        if (!page || typeof page !== 'object' || depth > 12) return;
        const id = fresh(page.id);
        const title = line(page.nome ?? page.titolo, 120) || 'Pagina';
        if (!names.has(title.toLowerCase())) names.set(title.toLowerCase(), id);
        items.push({
            id, type: 'page', title, state: STATE_WORDS[String(page.stato || '').toLowerCase().trim()] || 'todo', note: page.note || '',
            sections: (Array.isArray(page.sezioni) ? page.sezioni : []).map(s => (typeof s === 'string' ? newSection(s) : { id: generateId(), text: s?.testo, done: s?.fatta === true })),
            x: page.x, y: page.y,
        });
        if (parent) links.push({ id: generateId(), from: parent, to: id, label: '' });
        (Array.isArray(page.sotto) ? page.sotto : []).forEach(p => walk(p, id, depth + 1));
    };
    data.pagine.forEach(p => walk(p, null, 0));
    const find = ref => ids.get(String(ref)) || names.get(String(ref || '').toLowerCase().trim());
    (Array.isArray(data.collegamenti) ? data.collegamenti : []).forEach(l => links.push({ id: generateId(), from: find(l?.da), to: find(l?.a), label: l?.testo || '' }));
    (Array.isArray(data.appunti) ? data.appunti : []).forEach(a => items.push({ id: fresh(a?.id), type: 'memo', title: typeof a === 'string' ? a : a?.testo, x: a?.x, y: a?.y }));
    return placeNew(cleanMap({ items, links }));
}

export function mergeOutline(map, data) {
    const next = fromOutline(data);
    const old = new Map(map.items.map(i => [i.id, i]));
    const items = next.items.map(i => {
        const before = old.get(i.id);
        if (!before) return { ...i, x: null, y: null };
        const sections = i.sections.map(s => before.sections.find(b => b.text.toLowerCase() === s.text.toLowerCase()) || { ...s, done: false });
        return { ...i, state: before.state, sections, x: before.x, y: before.y };
    });
    const links = next.links.map(l => map.links.find(b => b.from === l.from && b.to === l.to) || l);
    return placeNew({ items, links });
}

export const mapToJson = (map, name) => JSON.stringify({ formato: 'upersite-struttura', versione: 1, nome: name, ...toOutline(map) }, null, 2);

export function mapToMarkdown(map, name) {
    const { roots, extra } = mapTree(map);
    const titles = new Map(map.items.map(i => [i.id, i.title]));
    const write = (node, depth) => {
        const { page } = node;
        const pad = '    '.repeat(depth);
        const state = page.state === 'todo' ? '' : ` [${PAGE_STATES[page.state].label.toLowerCase()}]`;
        const to = extra.filter(l => l.from === page.id).map(l => titles.get(l.to));
        return [
            `${pad}- ${page.title}${state}`,
            ...(page.sections.length ? [`${pad}    Sezioni: ${page.sections.map(s => `${s.text}${s.done ? ' ✓' : ''}`).join(' · ')}`] : []),
            ...(page.note ? page.note.split('\n').filter(l => l.trim()).map(l => `${pad}    Nota: ${l}`) : []),
            ...(to.length ? [`${pad}    Collegata a: ${to.join(' · ')}`] : []),
            ...node.children.map(c => write(c, depth + 1)),
        ].join('\n');
    };
    const memos = map.items.filter(i => i.type === 'memo').map(i => `> ${i.title.replace(/\n/g, '\n> ')}`);
    return `# ${name}\n\n${roots.map(r => write(r, 0)).join('\n')}\n${memos.length ? `\n${memos.join('\n\n')}\n` : ''}`;
}

export function mapFromMarkdown(text) {
    const root = { sotto: [], level: -1 };
    let stack = [root];
    let last = null;
    const memos = [];
    const links = [];
    let quoting = false;
    for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
        const quote = /^>\s?(.*)$/.exec(raw);
        if (quote) { if (quoting) memos.push(`${memos.pop()}\n${quote[1]}`); else memos.push(quote[1]); quoting = true; continue; }
        quoting = false;
        const item = /^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?(.*)$/.exec(raw);
        const extra = /^\s*(sezioni|nota|collegata a)\s*:\s*(.+)$/i.exec(raw);
        if (extra && last) {
            const values = extra[2].split(' · ').map(v => v.trim()).filter(Boolean);
            const kind = extra[1].toLowerCase();
            if (kind === 'sezioni') last.sezioni = values.map(v => ({ testo: v.replace(/\s*✓$/, ''), fatta: /✓$/.test(v) }));
            else if (kind === 'nota') last.note = last.note ? `${last.note}\n${extra[2].trim()}` : extra[2].trim();
            else values.forEach(v => links.push({ da: last.id, a: v }));
            continue;
        }
        if (!item) continue;
        const state = /\s*\[(da fare|in corso|fatta|fatto)\]\s*$/i.exec(item[2]);
        const nome = (state ? item[2].slice(0, state.index) : item[2]).replace(/(\*\*|__|`)/g, '').trim();
        if (!nome) continue;
        const level = item[1].replace(/\t/g, '    ').length;
        while (stack.length > 1 && stack.at(-1).level >= level) stack.pop();
        last = { id: generateId(), nome, stato: state?.[1], sotto: [] };
        stack.at(-1).sotto.push(last);
        stack = [...stack, { sotto: last.sotto, level }];
    }
    if (!root.sotto.length) throw new Error('Non ho trovato pagine: serve un elenco con i trattini, una pagina per riga.');
    return fromOutline({ pagine: root.sotto, collegamenti: links, appunti: memos.map(testo => ({ testo })) });
}

export function readMap(text) {
    const source = String(text || '').trim();
    if (!source) throw new Error('Non c\'è niente da importare.');
    if (!/^[{[]/.test(source)) return mapFromMarkdown(source);
    let data;
    try { data = JSON.parse(source); } catch { throw new Error('Il JSON non è valido: controlla virgole e virgolette.'); }
    return fromOutline(Array.isArray(data) ? { pagine: data } : data);
}

export const copyMap = (map, reset = true) => {
    const clean = cleanMap(map);
    const ids = new Map(clean.items.map(i => [i.id, generateId()]));
    return {
        items: clean.items.map(i => ({ ...i, id: ids.get(i.id), state: reset ? 'todo' : i.state, sections: i.sections.map(s => ({ ...s, id: generateId(), done: reset ? false : s.done })) })),
        links: clean.links.map(l => ({ ...l, id: generateId(), from: ids.get(l.from), to: ids.get(l.to) })),
    };
};

export function mapToMermaid(map) {
    const pages = map.items.filter(i => i.type === 'page');
    const names = new Map(pages.map((p, i) => [p.id, `p${i + 1}`]));
    const safe = text => text.replace(/"/g, '\'').replace(/[<>]/g, '');
    return ['flowchart TD',
        ...pages.map(p => `    ${names.get(p.id)}["${[safe(p.title), ...p.sections.map(s => `· ${safe(s.text)}`)].join('<br/>')}"]`),
        ...map.links.filter(l => names.has(l.from) && names.has(l.to)).map(l => `    ${names.get(l.from)} -->${l.label ? `|"${safe(l.label)}"|` : ''} ${names.get(l.to)}`),
    ].join('\n');
}

const xml = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const short = (text, size) => (text.length > size ? `${text.slice(0, size - 1)}…` : text);

export function mapToSvg(map) {
    const pad = 40;
    const box = map.items.map(i => ({ ...i, h: itemHeight(i) }));
    const minX = Math.min(...box.map(i => i.x)) - pad;
    const minY = Math.min(...box.map(i => i.y)) - pad;
    const width = Math.max(...box.map(i => i.x + PAGE_WIDTH)) + pad - minX;
    const height = Math.max(...box.map(i => i.y + i.h)) + pad - minY;
    const byId = new Map(box.map(i => [i.id, i]));
    const lines = map.links.map(l => {
        const a = byId.get(l.from), b = byId.get(l.to);
        const x1 = a.x + PAGE_WIDTH / 2, y1 = a.y + a.h, x2 = b.x + PAGE_WIDTH / 2, y2 = b.y;
        const mid = (y1 + y2) / 2;
        return `<path d="M${x1} ${y1} C${x1} ${mid} ${x2} ${mid} ${x2} ${y2}" fill="none" stroke="#B9BEB9" stroke-width="2"/>${l.label ? `<text x="${(x1 + x2) / 2}" y="${mid}" font-size="11" text-anchor="middle" fill="#5E665F">${xml(l.label)}</text>` : ''}`;
    });
    const cards = box.map(i => {
        if (i.type === 'memo') {
            const rows = i.title.split('\n').flatMap(t => t.match(/.{1,28}(\s|$)|.{1,28}/g) || ['']);
            return `<rect x="${i.x}" y="${i.y}" width="${PAGE_WIDTH}" height="${i.h}" rx="10" fill="#FFF6DC" stroke="#EAD9A5"/>${rows.map((t, n) => `<text x="${i.x + 14}" y="${i.y + 28 + n * 19}" font-size="13" fill="#5A4A1C">${xml(t)}</text>`).join('')}`;
        }
        const color = PAGE_STATES[i.state].color;
        return `<rect x="${i.x}" y="${i.y}" width="${PAGE_WIDTH}" height="${i.h}" rx="12" fill="#FFFFFF" stroke="#DAD8CF"/><rect x="${i.x}" y="${i.y + 12}" width="4" height="${i.h - 24}" rx="2" fill="${color}"/>`
            + `<text x="${i.x + 16}" y="${i.y + 28}" font-size="14" font-weight="700" fill="#17201C">${xml(short(i.title, 25))}</text>`
            + `<text x="${i.x + 16}" y="${i.y + 50}" font-size="11" fill="${color}">${PAGE_STATES[i.state].label}</text>`
            + i.sections.map((s, n) => `<text x="${i.x + 16}" y="${i.y + 82 + n * 24}" font-size="12" fill="#3B443F">${s.done ? '✓' : '·'} ${xml(short(s.text, 29))}</text>`).join('');
    });
    return { width, height, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${minX} ${minY} ${width} ${height}" font-family="Inter, Helvetica, Arial, sans-serif"><rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="#F6F5F1"/>${lines.join('')}${cards.join('')}</svg>` };
}

export const defaultMap = () => mapFromMarkdown(`- Home
    Sezioni: Apertura · Servizi in breve · Recensioni · Contatti
    - Chi siamo
        Sezioni: Storia · Persone
    - Servizi
        Sezioni: Elenco servizi · Domande frequenti
    - Contatti
        Sezioni: Modulo · Mappa · Orari
    - Privacy e cookie`);

export const structuresOf = settings => (Array.isArray(settings?.siteStructures) ? settings.siteStructures : [])
    .filter(s => s && typeof s === 'object' && s.id).map(s => ({ id: String(s.id), name: line(s.name, 80) || 'Senza nome', map: cleanMap(s.map) }));
