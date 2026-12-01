// Unione delle modifiche fatte dalle automazioni sul server con i dati che il browser ha in mano.
// Usato sia dal server (salvataggio partito da dati non ancora aggiornati) sia dal browser.
//
// Un'operazione è:
//   { type: 'customer', id, before: {campi com'erano}, after: {campi come li ha lasciati l'automazione} }
//   { type: 'log', log }
//
// Regola in caso di conflitto sullo stesso valore: vince quello che ha scritto l'utente.

export const MAX_LOGS = 200;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Confronto per contenuto; un campo assente vale come un campo undefined (nel JSON spariscono)
export function sameValue(a, b) {
    if (a === b) return true;
    if (Array.isArray(a)) {
        return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
    }
    if (isObject(a) && isObject(b)) {
        return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => sameValue(a[k], b[k]));
    }
    return false;
}

const hasIds = (list) => list.every(item => isObject(item) && item.id !== undefined);
const isPlainList = (list) => list.every(item => item === null || typeof item !== 'object');

// Elenchi di elementi con id (todo, note, sotto-attività)
function mergeById(current, before, after) {
    const old = new Map(before.map(i => [i.id, i]));
    const next = new Map(after.map(i => [i.id, i]));
    const present = new Set(current.map(i => i.id));
    const result = current
        .filter(i => !(old.has(i.id) && !next.has(i.id)))
        .map(i => (old.has(i.id) && next.has(i.id) ? mergeValue(i, old.get(i.id), next.get(i.id)) : i));
    // Gli elementi nuovi si aggiungono; quelli che l'utente ha cancellato restano cancellati
    after.forEach(i => { if (!old.has(i.id) && !present.has(i.id)) result.push(i); });
    return result;
}

// current: valore attuale; before/after: valore prima e dopo l'automazione
export function mergeValue(current, before, after) {
    if (sameValue(before, after) || sameValue(current, after)) return current;
    if (sameValue(current, before)) return after;
    if (Array.isArray(current) && Array.isArray(after) && (before === undefined || Array.isArray(before))) {
        const old = before || [];
        if ([current, old, after].every(hasIds)) return mergeById(current, old, after);
        if ([current, old, after].every(isPlainList)) {
            // Etichette: si tolgono quelle tolte e si aggiungono quelle aggiunte
            const result = current.filter(v => !(old.includes(v) && !after.includes(v)));
            after.forEach(v => { if (!old.includes(v) && !result.includes(v)) result.push(v); });
            return result;
        }
        return current;
    }
    if (isObject(current) && isObject(before) && isObject(after)) {
        const result = { ...current };
        new Set([...Object.keys(before), ...Object.keys(after)]).forEach(k => {
            const merged = mergeValue(current[k], before[k], after[k]);
            if (merged !== current[k]) result[k] = merged;
        });
        return result;
    }
    // Testo aggiunto in fondo (nota): si aggiunge anche se nel frattempo il testo è cambiato
    if (typeof current === 'string' && typeof before === 'string' && typeof after === 'string'
        && after.startsWith(`${before}\n`)) {
        const added = after.slice(before.length);
        return current.endsWith(added) ? current : current + added;
    }
    return current;
}

export function applyOpsToCustomer(customer, ops) {
    return ops.reduce((result, op) => {
        if (op.type !== 'customer' || op.id !== result.id) return result;
        let next = result;
        Object.keys(op.after).forEach(key => {
            const merged = mergeValue(next[key], op.before[key], op.after[key]);
            if (merged !== next[key]) next = { ...next, [key]: merged };
        });
        return next;
    }, customer);
}

// Se non cambia nulla restituisce lo stesso elenco (React non ridisegna)
export function applyOpsToCustomers(customers, ops) {
    let changed = false;
    const result = (customers || []).map(c => {
        const next = applyOpsToCustomer(c, ops);
        if (next !== c) changed = true;
        return next;
    });
    return changed ? result : customers;
}

export function applyOpsToLogs(logs, ops) {
    const known = new Set((logs || []).map(l => l.id));
    const added = ops.filter(op => op.type === 'log' && !known.has(op.log.id)).map(op => op.log);
    return added.length ? [...(logs || []), ...added].slice(-MAX_LOGS) : logs;
}

// Dati completi (come nel file): clienti e registro delle automazioni
export function applyOps(data, ops) {
    return {
        ...data,
        customers: applyOpsToCustomers(data.customers, ops),
        workflowLogs: applyOpsToLogs(data.workflowLogs, ops),
    };
}
