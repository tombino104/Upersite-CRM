import { generateId } from './ids.js';

const MAX_STEPS = 1000;
const TEXT = 500;
const MAX_DEPTH = 5;

const line = (value, size) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, size);
const children = step => (Array.isArray(step?.steps) ? step.steps : []);

export const newStep = (text = '', extra = {}) => ({ id: generateId(), text: line(text, TEXT), done: false, doneAt: '', skip: false, mail: '', note: '', steps: [], ...extra });

export function cleanSteps(raw) {
    let count = 0;
    const seen = new Set();
    const walk = (list, depth) => (Array.isArray(list) ? list : []).flatMap(item => {
        if (!item || typeof item !== 'object' || count >= MAX_STEPS) return [];
        count += 1;
        const id = item.id && !seen.has(String(item.id)) ? String(item.id).slice(0, 60) : generateId();
        seen.add(id);
        return [{
            id, text: line(item.text, TEXT), skip: item.skip === true, done: item.done === true, doneAt: item.done === true ? String(item.doneAt || '').slice(0, 30) : '',
            mail: String(item.mail || '').slice(0, 60), note: String(item.note || '').slice(0, 2000),
            steps: depth < MAX_DEPTH ? walk(item.steps, depth + 1) : [],
        }];
    });
    return walk(raw, 1);
}

export const isSkipped = step => step.skip === true || (children(step).length > 0 && children(step).every(isSkipped));
export const isDone = step => {
    if (!children(step).length) return step.done === true;
    const needed = children(step).filter(s => !isSkipped(s));
    return needed.length > 0 && needed.every(isDone);
};
export const leavesOf = steps => (steps || []).filter(s => !isSkipped(s)).flatMap(s => (children(s).length ? leavesOf(children(s)) : [s]));
export const allSteps = steps => (steps || []).flatMap(s => [s, ...allSteps(children(s))]);

export function stepsProgress(steps) {
    const leaves = leavesOf(steps);
    const done = leaves.filter(s => s.done).length;
    return { done, total: leaves.length, percent: leaves.length ? Math.round((done / leaves.length) * 100) : 0 };
}

export const nextStep = steps => leavesOf(steps).find(s => !s.done) || null;

export const changeStep = (steps, id, fn) => steps.map(s => {
    if (s.id === id) return fn(s);
    const inner = changeStep(children(s), id, fn);
    return inner.some((x, i) => x !== children(s)[i]) ? { ...s, steps: inner } : s;
});

const markAll = (step, done, at) => ({ ...step, done, doneAt: done ? (step.done && step.doneAt) || at : '', steps: children(step).map(s => (s.skip ? s : markAll(s, done, at))) });
export const skipStep = (steps, id, skip) => changeStep(steps, id, s => ({ ...s, skip }));
export const markStep = (steps, id, done, at = new Date().toISOString()) => changeStep(steps, id, s => markAll(s, done, at));

export function markMail(steps, templateId, at) {
    if (!templateId) return steps;
    return allSteps(steps).filter(s => s.mail === templateId && !isDone(s) && !isSkipped(s)).reduce((list, s) => markStep(list, s.id, true, at), steps);
}

export const markSentMails = (steps, items) => (items || []).filter(i => i.status === 'sent' && i.templateId)
    .reduce((list, i) => markMail(list, i.templateId, i.sentAt), steps);

export function removeStep(steps, id) {
    const list = steps.filter(s => s.id !== id);
    return list.length !== steps.length ? list : steps.map(s => (children(s).length ? { ...s, steps: removeStep(children(s), id) } : s));
}

export function editSiblings(steps, id, fn) {
    const index = steps.findIndex(s => s.id === id);
    if (index >= 0) return fn(steps, index);
    return steps.map(s => (children(s).length ? { ...s, steps: editSiblings(children(s), id, fn) } : s));
}

export const addAfter = (steps, id, step) => editSiblings(steps, id, (list, i) => [...list.slice(0, i + 1), step, ...list.slice(i + 1)]);
export const addInside = (steps, id, step) => changeStep(steps, id, s => ({ ...s, steps: [...children(s), step] }));

export const moveStep = (steps, id, by) => editSiblings(steps, id, (list, i) => {
    const to = i + by;
    if (to < 0 || to >= list.length) return list;
    const next = [...list];
    next.splice(to, 0, next.splice(i, 1)[0]);
    return next;
});

export const indentStep = (steps, id) => editSiblings(steps, id, (list, i) => {
    if (i === 0) return list;
    const into = { ...list[i - 1], steps: [...children(list[i - 1]), list[i]] };
    return [...list.slice(0, i - 1), into, ...list.slice(i + 1)];
});

export function outdentStep(steps, id) {
    const parent = allSteps(steps).find(s => children(s).some(x => x.id === id));
    if (!parent) return steps;
    const moved = children(parent).find(x => x.id === id);
    return addAfter(removeStep(steps, id), parent.id, moved);
}

export function dropStep(steps, id, targetId) {
    if (id === targetId) return steps;
    const moved = allSteps(steps).find(s => s.id === id);
    if (!moved || allSteps(children(moved)).some(s => s.id === targetId)) return steps;
    const order = allSteps(steps).map(s => s.id);
    const down = order.indexOf(id) < order.indexOf(targetId);
    return editSiblings(removeStep(steps, id), targetId, (list, i) => [...list.slice(0, down ? i + 1 : i), moved, ...list.slice(down ? i + 1 : i)]);
}

export const freshSteps = steps => cleanSteps(steps).map(function fresh(s) {
    return { ...s, id: generateId(), done: false, doneAt: '', skip: false, steps: s.steps.map(fresh) };
});

const same = text => line(text, TEXT).toLowerCase();

export const keepMails = (steps, old) => {
    const mails = new Map(allSteps(old).filter(s => s.mail).map(s => [same(s.text), s.mail]));
    return steps.map(s => ({ ...s, mail: s.mail || mails.get(same(s.text)) || '', steps: keepMails(s.steps, old) }));
};

export function addMissing(steps, model) {
    const count = list => allSteps(list).reduce((map, s) => map.set(same(s.text), (map.get(same(s.text)) || 0) + 1), new Map());
    const inModel = count(model);
    const mine = count(steps);
    let added = 0;
    const fresh = list => {
        const made = freshSteps(list);
        added += leavesOf(made).length;
        return made;
    };
    const walk = (list, wanted) => {
        let next = [...list];
        let at = -1;
        for (const s of wanted) {
            const found = next.findIndex(x => same(x.text) === same(s.text));
            if (found >= 0) {
                if (children(s).length) next = next.map((x, i) => (i === found ? { ...x, steps: walk(children(x), children(s)) } : x));
                at = found;
            } else if (!(inModel.get(same(s.text)) === 1 && mine.get(same(s.text)))) {
                next.splice(at + 1, 0, ...fresh([s]));
                at += 1;
            }
        }
        return next;
    };
    const result = walk(steps, cleanSteps(model));
    return { steps: added ? result : steps, added };
}

const plain = text => text
    .replace(/!?\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2').replace(/!?\[\[([^\]]*)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\(([^)\s]*)[^)]*\)/g, (_, name, url) => (/^https?:/.test(url) && name !== url ? `${name} (${url})` : name || url)).replace(/(\*\*|__|~~|==|`)/g, '').replace(/\s+\^[\w-]+$/, '').trim();

export function stepsFromMarkdown(text) {
    const source = String(text || '').replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '');
    const ITEM = /^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[(.)\]\s*)?(.*)$/;
    const boxes = source.split('\n').some(l => ITEM.exec(l)?.[2] !== undefined);
    const root = { steps: [], level: -1 };
    let stack = [root];
    let last = null;
    let fenced = false;
    const addNote = value => { if (last && value) last.note = last.note ? `${last.note}\n${value}` : value; };
    const lines = source.split('\n');
    const indent = raw => raw.match(/^\s*/)[0].replace(/\t/g, '    ').length;
    for (const [at, raw] of lines.entries()) {
        if (/^\s*(```|~~~)/.test(raw)) { fenced = !fenced; continue; }
        if (fenced || !raw.trim() || /^\s*([-*_]\s*){3,}$/.test(raw)) continue;
        const follows = lines.slice(at + 1).find(l => l.trim()) || '';
        const loose = /^\S/.test(raw) && !/^>/.test(raw) && !ITEM.test(raw) && !lines[at + 1]?.trim() && ITEM.test(follows);
        const heading = /^(#{1,6})\s+(.*?)\s*#*$/.exec(raw) || (loose ? [raw, '######', raw.trim()] : null);
        const item = heading ? null : ITEM.exec(raw);
        if (!heading && !item) { addNote(plain(raw.replace(/^\s*>\s?/, ''))); continue; }
        const parent = item && ITEM.test(follows) && indent(follows) > indent(raw);
        if (item && boxes && item[2] === undefined && !parent) { addNote(plain(item[3])); continue; }
        const title = plain(heading ? heading[2] : item[3]);
        if (!title) continue;
        const level = heading ? heading[1].length : 10 + item[1].replace(/\t/g, '    ').length;
        while (stack.length > 1 && stack.at(-1).level >= level) stack.pop();
        const checked = !!item && item[2] !== undefined && /x/i.test(item[2]);
        const step = newStep(title, { done: checked, skip: !!item && item[2] === '-' });
        stack.at(-1).steps.push(step);
        stack = [...stack, { steps: step.steps, level }];
        last = step;
    }
    const only = root.steps.length === 1 && /^#\s/m.test(source) ? root.steps[0] : null;
    return cleanSteps(only && only.steps.some(s => s.steps.length) ? only.steps : root.steps);
}

export function stepsToMarkdown(steps, depth = 0) {
    return (steps || []).map(s => {
        const pad = '    '.repeat(depth);
        const note = s.note ? `\n${s.note.split('\n').map(l => `${pad}    ${l}`).join('\n')}` : '';
        return `${pad}- [${s.skip ? '-' : isDone(s) ? 'x' : ' '}] ${s.text}${note}${children(s).length ? `\n${stepsToMarkdown(children(s), depth + 1)}` : ''}`;
    }).join('\n');
}

const phase = (text, list) => newStep(text, { steps: list.map(item => (Array.isArray(item) ? newStep(item[0], { mail: item[1] }) : newStep(item))) });

export const defaultSteps = () => [
    phase('Accordo', [['Preventivo inviato', 'quote'], 'Preventivo firmato ricevuto', 'Acconto ricevuto', ['Email di inizio lavori', 'start']]),
    phase('Materiale', ['Logo e colori', 'Testi', 'Foto', 'Accessi a dominio e hosting']),
    phase('Progetto', ['Struttura delle pagine', 'Grafica della home', 'Approvazione del cliente']),
    phase('Sviluppo', ['Pagine', 'Moduli e funzioni', 'Versione per telefono']),
    phase('Controlli', ['Velocità', 'SEO: titoli e descrizioni', 'Privacy e cookie', 'Prova di moduli e link']),
    phase('Online', ['Dominio collegato', 'Sito pubblicato', 'Saldo ricevuto', ['Email di consegna', 'done']]),
];

export const checklistOf = settings => (Array.isArray(settings?.siteChecklist) ? cleanSteps(settings.siteChecklist) : defaultSteps());
