import { insertNewlineContinueMarkupCommand } from '@codemirror/lang-markdown';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { countColumn } from '@codemirror/state';

const MAX_LEVELS = 3;
const isList = (node) => node?.name === 'OrderedList' || node?.name === 'BulletList';
const isOrderedItem = (node) => node?.name === 'ListItem' && node.parent?.name === 'OrderedList';
const fullTree = (state) => ensureSyntaxTree(state, state.doc.length, 300) || syntaxTree(state);

const firstNumber = (list, doc) => {
    const mark = list.getChild('ListItem')?.getChild('ListMark');
    return mark ? parseInt(doc.sliceString(mark.from, mark.to), 10) || 0 : 1;
};
const startOf = (list, doc) => (isOrderedItem(list.parent) ? 1 : firstNumber(list, doc));

export function createNumbering(doc) {
    const lists = new Map();
    const infoOf = (list) => {
        const key = `${list.from}-${list.to}`;
        if (!lists.has(key)) {
            const numbers = new Map();
            let n = startOf(list, doc);
            for (const item of list.getChildren('ListItem')) numbers.set(item.from, n++);
            lists.set(key, { numbers, last: n - 1 });
        }
        return lists.get(key);
    };
    return (item) => {
        const path = [];
        let last = 0;
        for (let node = item; isOrderedItem(node); node = node.parent.parent) {
            const info = infoOf(node.parent);
            if (node === item) last = info.last;
            path.unshift(info.numbers.get(node.from) ?? 1);
        }
        const text = path.length > 1 ? path.join('.') : `${path[0]}.`;
        const longest = [...path.slice(0, -1), last].join('.');
        const digits = longest.replace(/\D/g, '').length;
        return { text, nested: path.length > 1, width: Math.max(1.7, digits * 0.62 + (longest.length - digits) * 0.3 + 0.75) };
    };
}

function itemOnLine(tree, line) {
    const start = line.from + line.text.length - line.text.trimStart().length;
    if (!line.text.trim()) return null;
    for (let node = tree.resolveInner(start, 1); node; node = node.parent) {
        if (isOrderedItem(node) && node.from === start) return node;
    }
    return null;
}

function levelOf(item) {
    let level = 0;
    for (let node = item; node; node = node.parent) if (node.name === 'ListItem') level++;
    return level;
}

function heightOf(item) {
    let height = 0;
    for (let child = item.firstChild; child; child = child.nextSibling) {
        if (isList(child)) for (const inner of child.getChildren('ListItem')) height = Math.max(height, heightOf(inner));
    }
    return height + 1;
}

const columnAt = (doc, pos) => {
    const line = doc.lineAt(pos);
    return countColumn(line.text, 4, pos - line.from);
};

function shiftLine(line, delta) {
    const blank = /^[ \t]*/.exec(line.text)[0];
    if (!delta || blank.length === line.text.length) return null;
    return { from: line.from, to: line.from + blank.length, insert: ' '.repeat(Math.max(0, countColumn(blank, 4) + delta)) };
}

function renumberChanges(state, pos) {
    const { doc } = state;
    const tree = fullTree(state);
    const line = doc.lineAt(pos);
    let outer = null;
    for (let node = itemOnLine(tree, line) || tree.resolveInner(pos, -1); node; node = node.parent) if (isList(node)) outer = node;
    if (!outer) return [];
    const changes = [];
    const shifts = new Map();
    const walk = (list) => {
        let n = list.name === 'OrderedList' ? startOf(list, doc) : 0;
        for (const item of list.getChildren('ListItem')) {
            const mark = item.getChild('ListMark');
            const digits = mark && /^\d+/.exec(doc.sliceString(mark.from, mark.to));
            if (digits) {
                const next = String(n++);
                if (next !== digits[0]) changes.push({ from: mark.from, to: mark.from + digits[0].length, insert: next });
                const delta = next.length - digits[0].length;
                if (delta) {
                    const last = doc.lineAt(Math.min(item.to, doc.length)).number;
                    for (let i = doc.lineAt(item.from).number + 1; i <= last; i++) shifts.set(i, (shifts.get(i) || 0) + delta);
                }
            }
            for (let child = item.firstChild; child; child = child.nextSibling) if (isList(child)) walk(child);
        }
    };
    walk(outer);
    shifts.forEach((delta, number) => {
        const change = shiftLine(doc.line(number), delta);
        if (change) changes.push(change);
    });
    return changes;
}

function dispatchTidy(view, changes, selection, userEvent) {
    const { state } = view;
    const moved = state.update({ changes, selection }).state;
    const tidy = moved.changes(renumberChanges(moved, moved.selection.main.head));
    view.dispatch({ changes: changes.compose(tidy), selection: moved.selection.map(tidy, 1), scrollIntoView: true, userEvent });
}

function moveItems(view, inward) {
    const { state } = view;
    if (state.readOnly) return false;
    const { doc } = state;
    const tree = fullTree(state);
    const items = [];
    for (const range of state.selection.ranges) {
        const last = doc.lineAt(range.to).number;
        for (let n = doc.lineAt(range.from).number; n <= last; n++) {
            const item = itemOnLine(tree, doc.line(n));
            if (item && !items.some(other => other.from <= item.from && other.to >= item.to)) items.push(item);
        }
    }
    if (!items.length) return false;
    const list = items[0].parent;
    const group = items.filter(item => item.parent.from === list.from && item.parent.to === list.to);
    const column = columnAt(doc, group[0].from);
    let target;
    if (inward) {
        let previous = group[0].prevSibling;
        while (previous && previous.name !== 'ListItem') previous = previous.prevSibling;
        const mark = previous?.getChild('ListMark');
        if (!mark || group.some(item => levelOf(item) + heightOf(item) > MAX_LEVELS)) return true;
        target = columnAt(doc, mark.to) + 1;
    } else {
        if (list.parent?.name !== 'ListItem') return false;
        target = columnAt(doc, list.parent.from);
    }
    const changes = [];
    for (const item of group) {
        const last = doc.lineAt(Math.min(item.to, doc.length)).number;
        for (let n = doc.lineAt(item.from).number; n <= last; n++) {
            const change = shiftLine(doc.line(n), target - column);
            if (change) changes.push(change);
        }
    }
    const set = state.changes(changes);
    dispatchTidy(view, set, state.selection.map(set, 1), inward ? 'input.indent' : 'delete.dedent');
    return true;
}

const continueList = insertNewlineContinueMarkupCommand({ nonTightLists: false });

function newItem(view) {
    const { state } = view;
    if (state.readOnly || state.selection.ranges.length > 1) return false;
    let node = fullTree(state).resolveInner(state.selection.main.head, -1);
    while (node && node.name !== 'ListItem') node = node.parent;
    if (!isOrderedItem(node)) return false;
    let result = null;
    if (!continueList({ state, dispatch: tr => { result = tr; } }) || !result) return false;
    const line = state.doc.lineAt(state.selection.main.head);
    const here = [];
    result.changes.iterChanges((from, to, _fromB, _toB, insert) => { if (from >= line.from && to <= line.to) here.push({ from, to, insert }); });
    let changes = state.changes(here);
    let selection = result.newSelection;
    const next = state.update({ changes, selection }).state;
    const { head } = selection.main;
    const landed = next.doc.lineAt(head);
    if (!landed.text && landed.number > 1 && next.doc.line(landed.number - 1).text.trim()) {
        const blank = next.changes({ from: head, insert: state.lineBreak });
        changes = changes.compose(blank);
        selection = selection.map(blank, 1);
    }
    dispatchTidy(view, changes, selection, 'input');
    return true;
}

export const numberedListKeys = [
    { key: 'Enter', run: newItem },
    { key: 'Tab', run: view => moveItems(view, true), shift: view => moveItems(view, false) },
];
