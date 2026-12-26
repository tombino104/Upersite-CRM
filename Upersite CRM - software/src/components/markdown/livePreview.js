// Anteprima "live" del Markdown, in stile Obsidian: il testo si formatta mentre scrivi e i simboli
// (#, **, [](), ...) si nascondono, tranne dove si trova il cursore o la selezione.
// Si appoggia all'albero di sintassi di CodeMirror (@codemirror/lang-markdown).
import { Decoration, ViewPlugin, WidgetType, EditorView } from '@codemirror/view';
import { StateField, StateEffect } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import { parseInternalHref } from '../../utils/noteMarkdown';
import { createNumbering } from './lists';

// ── Estensione Markdown: ==evidenziato== ────────────────────────────────────
const PUNCTUATION = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~¡‐-‧]/;
const HighlightDelim = { resolve: 'Highlight', mark: 'HighlightMark' };
export const HighlightExtension = {
    defineNodes: [{ name: 'Highlight' }, { name: 'HighlightMark' }],
    parseInline: [{
        name: 'Highlight',
        parse(cx, next, pos) {
            if (next !== 61 || cx.char(pos + 1) !== 61 || cx.char(pos + 2) === 61) return -1;
            const before = cx.slice(pos - 1, pos);
            const after = cx.slice(pos + 2, pos + 3);
            const spaceBefore = /\s|^$/.test(before);
            const spaceAfter = /\s|^$/.test(after);
            const punctBefore = PUNCTUATION.test(before);
            const punctAfter = PUNCTUATION.test(after);
            return cx.addDelimiter(
                HighlightDelim, pos, pos + 2,
                !spaceAfter && (!punctAfter || spaceBefore || punctBefore),
                !spaceBefore && (!punctBefore || spaceAfter || punctAfter),
            );
        },
        after: 'Emphasis',
    }],
};

// Solo immagini incorporate o web: niente schemi strani (javascript:, file:)
const SAFE_IMAGE_SRC = /^(data:image\/(png|jpe?g|gif|webp|svg\+xml|avif);base64,|https?:\/\/)/i;

// ── Widget ──────────────────────────────────────────────────────────────────
class BulletWidget extends WidgetType {
    eq() { return true; }
    toDOM() {
        const span = document.createElement('span');
        span.className = 'cm-md-bullet';
        span.textContent = '•';
        return span;
    }
}

class NumberWidget extends WidgetType {
    constructor(text, width) { super(); this.text = text; this.width = width; }
    eq(other) { return other.text === this.text && other.width === this.width; }
    toDOM() {
        const span = document.createElement('span');
        span.className = 'cm-md-number';
        span.style.width = `${this.width.toFixed(2)}em`;
        span.textContent = this.text;
        return span;
    }
}

class RuleWidget extends WidgetType {
    eq() { return true; }
    toDOM() {
        const hr = document.createElement('span');
        hr.className = 'cm-md-hr';
        return hr;
    }
}

class CheckboxWidget extends WidgetType {
    constructor(checked) { super(); this.checked = checked; }
    eq(other) { return other.checked === this.checked; }
    toDOM(view) {
        const wrap = document.createElement('span');
        wrap.className = 'cm-md-checkwrap';
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.className = 'cm-md-check';
        box.checked = this.checked;
        // Il clic cambia solo la casella: il cursore non si sposta
        box.addEventListener('mousedown', e => e.preventDefault());
        box.addEventListener('click', e => {
            e.preventDefault();
            const pos = view.posAtDOM(wrap);
            const marker = view.state.doc.sliceString(pos, pos + 3);
            if (!/^\[[ xX]\]$/.test(marker)) return;
            view.dispatch({ changes: { from: pos, to: pos + 3, insert: marker[1] === ' ' ? '[x]' : '[ ]' } });
        });
        wrap.appendChild(box);
        return wrap;
    }
    ignoreEvent() { return true; }
}

class ImageWidget extends WidgetType {
    constructor(src, alt) { super(); this.src = src; this.alt = alt; }
    eq(other) { return other.src === this.src && other.alt === this.alt; }
    toDOM() {
        const img = document.createElement('img');
        img.className = 'cm-md-img';
        img.alt = this.alt;
        img.src = this.src;
        img.draggable = false;
        return img;
    }
}

// ── Tabelle ─────────────────────────────────────────────────────────────────
function splitRow(line) {
    let s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
    const cells = [];
    let cur = '';
    for (let i = 0; i < s.length; i++) {
        if (s[i] === '\\' && s[i + 1] === '|') { cur += '|'; i++; } else if (s[i] === '|') { cells.push(cur.trim()); cur = ''; } else cur += s[i];
    }
    cells.push(cur.trim());
    return cells;
}

const INLINE_RE = /\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`|\[([^\]]+)\]\(([^)\s]+)\)|==(.+?)==|~~(.+?)~~|<u>(.+?)<\/u>/g;

function renderInline(parent, text) {
    let last = 0;
    let m;
    INLINE_RE.lastIndex = 0;
    while ((m = INLINE_RE.exec(text))) {
        if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
        let el;
        if (m[1] !== undefined) {
            el = document.createElement('strong');
            el.textContent = m[1];
        } else if (m[2] !== undefined) {
            el = document.createElement('em');
            el.textContent = m[2];
        } else if (m[3] !== undefined) {
            el = document.createElement('code');
            el.className = 'cm-md-code';
            el.textContent = m[3];
        } else if (m[4] !== undefined) {
            el = document.createElement('span');
            const internal = parseInternalHref(m[5]);
            if (internal) {
                el.className = 'cm-md-link cm-md-internal';
                el.setAttribute('data-crm-type', internal.type);
                el.setAttribute('data-crm-id', internal.id);
            } else {
                el.className = 'cm-md-link';
                el.setAttribute('data-href', m[5]);
            }
            el.textContent = m[4];
        } else if (m[6] !== undefined) {
            el = document.createElement('mark');
            el.className = 'cm-md-mark';
            el.textContent = m[6];
        } else if (m[7] !== undefined) {
            el = document.createElement('s');
            el.textContent = m[7];
        } else {
            el = document.createElement('u');
            el.textContent = m[8];
        }
        parent.appendChild(el);
        last = m.index + m[0].length;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
}

class TableWidget extends WidgetType {
    constructor(text) { super(); this.text = text; }
    eq(other) { return other.text === this.text; }
    toDOM(view) {
        const lines = this.text.split('\n').filter(l => l.trim());
        const wrap = document.createElement('div');
        wrap.className = 'cm-md-table-wrap';
        wrap.title = 'Clic per modificare la tabella';
        const table = document.createElement('table');
        table.className = 'cm-md-table';
        const header = splitRow(lines[0] || '');
        const aligns = splitRow(lines[1] || '').map(c => (/^:-+:$/.test(c) ? 'center' : /-+:$/.test(c) ? 'right' : 'left'));
        const thead = document.createElement('thead');
        const hr = document.createElement('tr');
        header.forEach((c, i) => {
            const th = document.createElement('th');
            th.style.textAlign = aligns[i] || 'left';
            renderInline(th, c);
            hr.appendChild(th);
        });
        thead.appendChild(hr);
        table.appendChild(thead);
        const tbody = document.createElement('tbody');
        lines.slice(2).forEach(line => {
            const tr = document.createElement('tr');
            const cells = splitRow(line);
            for (let i = 0; i < header.length; i++) {
                const td = document.createElement('td');
                td.style.textAlign = aligns[i] || 'left';
                renderInline(td, cells[i] || '');
                tr.appendChild(td);
            }
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        wrap.appendChild(table);
        wrap.addEventListener('mousedown', (e) => {
            if (e.target.closest('.cm-md-link')) return;
            e.preventDefault();
            const pos = view.posAtDOM(wrap);
            view.dispatch({ selection: { anchor: pos } });
            view.focus();
        });
        return wrap;
    }
    ignoreEvent() { return true; }
}

const setFocusEffect = StateEffect.define();

function buildTables(state, focused) {
    const decos = [];
    const sel = state.selection.ranges;
    syntaxTree(state).iterate({
        enter: (ref) => {
            if (ref.name !== 'Table') return;
            const touched = focused && !state.readOnly && sel.some(r => r.from <= ref.to && r.to >= ref.from);
            if (!touched) {
                decos.push(Decoration.replace({ widget: new TableWidget(state.doc.sliceString(ref.from, ref.to)), block: true }).range(ref.from, ref.to));
            }
            return false;
        },
    });
    return Decoration.set(decos, true);
}

// Le tabelle sono "blocchi": per CodeMirror devono arrivare da uno stato, non da un plugin
export const tablePreview = StateField.define({
    create(state) { return { focused: false, deco: buildTables(state, false) }; },
    update(value, tr) {
        let focused = value.focused;
        let focusChanged = false;
        for (const e of tr.effects) if (e.is(setFocusEffect)) { focused = e.value; focusChanged = true; }
        if (!tr.docChanged && !tr.selection && !focusChanged && !tr.reconfigured && syntaxTree(tr.startState) === syntaxTree(tr.state)) return value;
        return { focused, deco: buildTables(tr.state, focused) };
    },
    provide: f => EditorView.decorations.from(f, v => v.deco),
});

export const trackFocus = EditorView.focusChangeEffect.of((_state, focusing) => setFocusEffect.of(focusing));

// ── Anteprima in linea e a righe ────────────────────────────────────────────
const hide = Decoration.replace({});
const FENCE_RE = /^\s*(```|~~~)/;

export const livePreview = ViewPlugin.fromClass(class {
    constructor(view) {
        this.build(view);
    }

    update(update) {
        if (update.docChanged || update.viewportChanged || update.selectionSet || update.focusChanged
            || update.transactions.some(t => t.reconfigured)
            || syntaxTree(update.startState) !== syntaxTree(update.state)) {
            this.build(update.view);
        }
    }

    build(view) {
        const { state } = view;
        const doc = state.doc;
        const tree = syntaxTree(state);
        const decos = [];
        const atomic = [];
        const ranges = state.selection.ranges;
        // In sola lettura i simboli restano nascosti ovunque, anche se l'editor ha il focus
        const hasFocus = view.hasFocus && !state.readOnly;
        // Senza focus (es. nota in sola lettura) i simboli restano nascosti ovunque
        const touches = (from, to) => hasFocus && ranges.some(r => r.from <= to && r.to >= from);
        const lineTouched = (from, to) => touches(doc.lineAt(from).from, doc.lineAt(Math.min(to, doc.length)).to);
        const addHide = (from, to) => {
            if (to <= from) return;
            const d = hide.range(from, to);
            decos.push(d);
            atomic.push(d);
        };
        const addWidget = (from, to, widget) => {
            const d = Decoration.replace({ widget }).range(from, to);
            decos.push(d);
            atomic.push(d);
        };
        const lineClass = (lineFrom, cls, attributes) => decos.push(Decoration.line({ class: cls, ...(attributes && { attributes }) }).range(lineFrom));
        const dim = (from, to) => { if (to > from) decos.push(Decoration.mark({ class: 'cm-md-syntax' }).range(from, to)); };
        const numberOf = createNumbering(doc);
        const spaceAfter = (pos) => (doc.sliceString(pos, pos + 1) === ' ' ? pos + 1 : pos);

        for (const { from, to } of view.visibleRanges) {
            tree.iterate({
                from, to,
                enter: (ref) => {
                    const name = ref.name;
                    const nf = ref.from;
                    const nt = ref.to;

                    const hm = /^ATXHeading([1-6])$/.exec(name);
                    if (hm) { lineClass(doc.lineAt(nf).from, `cm-md-h cm-md-h${hm[1]}`); return; }
                    if (name === 'HeaderMark') {
                        if (!lineTouched(nf, nt)) addHide(nf, spaceAfter(nt)); else dim(nf, nt);
                        return;
                    }
                    if (name === 'StrongEmphasis') { decos.push(Decoration.mark({ class: 'cm-md-strong' }).range(nf, nt)); return; }
                    if (name === 'Emphasis') { decos.push(Decoration.mark({ class: 'cm-md-em' }).range(nf, nt)); return; }
                    if (name === 'Strikethrough') { decos.push(Decoration.mark({ class: 'cm-md-strike' }).range(nf, nt)); return; }
                    if (name === 'Highlight') { decos.push(Decoration.mark({ class: 'cm-md-mark' }).range(nf, nt)); return; }
                    if (name === 'InlineCode') { decos.push(Decoration.mark({ class: 'cm-md-code' }).range(nf, nt)); return; }
                    if (name === 'EmphasisMark' || name === 'StrikethroughMark' || name === 'HighlightMark') {
                        const parent = ref.node.parent;
                        if (parent && !touches(parent.from, parent.to)) addHide(nf, nt); else dim(nf, nt);
                        return;
                    }
                    if (name === 'CodeMark') {
                        const parent = ref.node.parent;
                        if (parent && parent.name === 'InlineCode') {
                            if (!touches(parent.from, parent.to)) addHide(nf, nt); else dim(nf, nt);
                        } else dim(nf, nt);
                        return;
                    }
                    if (name === 'CodeInfo') { dim(nf, nt); return; }
                    if (name === 'FencedCode' || name === 'CodeBlock') {
                        const first = doc.lineAt(nf).number;
                        const last = doc.lineAt(Math.min(nt, doc.length)).number;
                        const active = touches(nf, nt);
                        const infoNode = name === 'FencedCode' ? ref.node.getChild('CodeInfo') : null;
                        const lang = infoNode ? doc.sliceString(infoNode.from, infoNode.to).trim() : '';
                        for (let n = first; n <= last; n++) {
                            const line = doc.line(n);
                            const isFence = name === 'FencedCode' && (n === first || n === last) && FENCE_RE.test(line.text);
                            let cls = 'cm-md-codeblock';
                            if (n === first) cls += ' cm-md-code-first';
                            if (n === last) cls += ' cm-md-code-last';
                            if (isFence && !active) { cls += ' cm-md-fence-hidden'; addHide(line.from, line.to); }
                            lineClass(line.from, cls, n === first && lang ? { 'data-lang': lang } : undefined);
                        }
                        return;
                    }
                    if (name === 'Blockquote') {
                        const first = doc.lineAt(nf).number;
                        const last = doc.lineAt(Math.min(nt, doc.length)).number;
                        for (let n = first; n <= last; n++) lineClass(doc.line(n).from, 'cm-md-quote');
                        return;
                    }
                    if (name === 'QuoteMark') {
                        if (!touches(nf, nt)) addHide(nf, spaceAfter(nt)); else dim(nf, nt);
                        return;
                    }
                    if (name === 'ListMark') {
                        const item = ref.node.parent;
                        const list = item && item.parent;
                        const isTask = item && item.getChild('Task');
                        const end = spaceAfter(nt);
                        const number = !isTask && list && list.name === 'OrderedList' ? numberOf(item) : null;
                        if (touches(nf, nt) && !number?.nested) { dim(nf, nt); return; }
                        if (isTask) addHide(nf, end);
                        else if (list && list.name === 'BulletList') addWidget(nf, end, new BulletWidget());
                        else if (number) addWidget(nf, end, new NumberWidget(number.text, number.width));
                        return;
                    }
                    if (name === 'TaskMarker') {
                        const checked = /x/i.test(doc.sliceString(nf, nt));
                        if (!touches(nf, nt)) addWidget(nf, spaceAfter(nt), new CheckboxWidget(checked));
                        else dim(nf, nt);
                        if (checked) lineClass(doc.lineAt(nf).from, 'cm-md-done');
                        return;
                    }
                    if (name === 'HorizontalRule') {
                        if (!lineTouched(nf, nt)) addWidget(nf, nt, new RuleWidget()); else dim(nf, nt);
                        return;
                    }
                    if (name === 'Table') {
                        // Visibile come sorgente solo mentre ci scrivi dentro (altrimenti è un blocco, vedi tablePreview)
                        const first = doc.lineAt(nf).number;
                        const last = doc.lineAt(Math.min(nt, doc.length)).number;
                        for (let n = first; n <= last; n++) lineClass(doc.line(n).from, 'cm-md-table-line');
                        return;
                    }
                    if (name === 'TableDelimiter') { dim(nf, nt); return; }
                    if (name === 'Image') {
                        const urlNode = ref.node.getChild('URL');
                        const src = urlNode ? doc.sliceString(urlNode.from, urlNode.to) : '';
                        if (SAFE_IMAGE_SRC.test(src)) {
                            const marks = ref.node.getChildren('LinkMark');
                            const alt = marks.length > 1 ? doc.sliceString(marks[0].to, marks[1].from) : '';
                            // Le immagini incorporate (base64) non si "aprono" mai: il sorgente sarebbe illeggibile
                            if (src.startsWith('data:') || !touches(nf, nt)) addWidget(nf, nt, new ImageWidget(src, alt));
                        }
                        return false;
                    }
                    if (name === 'URL') {
                        const text = doc.sliceString(nf, nt);
                        const href = /^https?:/i.test(text) ? text : /^www\./i.test(text) ? `https://${text}` : '';
                        if (href) decos.push(Decoration.mark({ class: 'cm-md-link', attributes: { 'data-href': href } }).range(nf, nt));
                        return;
                    }
                    if (name === 'Link') {
                        const marks = ref.node.getChildren('LinkMark');
                        const urlNode = ref.node.getChild('URL');
                        if (marks.length < 2) return;
                        const labelFrom = marks[0].to;
                        const labelTo = marks[1].from;
                        const href = urlNode ? doc.sliceString(urlNode.from, urlNode.to) : '';
                        const internal = parseInternalHref(href);
                        const attributes = internal
                            ? { 'data-crm-type': internal.type, 'data-crm-id': internal.id }
                            : { 'data-href': href };
                        if (labelTo > labelFrom) {
                            decos.push(Decoration.mark({ class: internal ? 'cm-md-link cm-md-internal' : 'cm-md-link', attributes }).range(labelFrom, labelTo));
                        }
                        if (!touches(nf, nt)) { addHide(nf, labelFrom); addHide(labelTo, nt); } else { dim(nf, labelFrom); dim(labelTo, nt); }
                        return false;
                    }
                },
            });

            const startLine = doc.lineAt(from).number;
            const endLine = doc.lineAt(Math.min(to, doc.length)).number;
            for (let n = startLine; n <= endLine; n++) {
                const line = doc.line(n);
                const text = line.text;

                // <u>sottolineato</u>: HTML in linea, l'unico che il Markdown non ha
                if (text.includes('<u>')) {
                    const re = /<u>(.+?)<\/u>/g;
                    let match;
                    while ((match = re.exec(text))) {
                        const f = line.from + match.index;
                        const t = f + match[0].length;
                        decos.push(Decoration.mark({ class: 'cm-md-u' }).range(f + 3, t - 4));
                        if (!touches(f, t)) { addHide(f, f + 3); addHide(t - 4, t); } else { dim(f, f + 3); dim(t - 4, t); }
                    }
                }

                // Elenchi: rientro per livello e righe a capo allineate al testo (rientro "sospeso")
                if (!text.trim() || text.trimStart().startsWith('>')) continue;
                const ws = text.length - text.trimStart().length;
                let node = tree.resolveInner(line.from + ws, 1);
                let depth = 0;
                let innermost = null;
                for (; node; node = node.parent) {
                    if (node.name === 'ListItem') { depth++; if (!innermost) innermost = node; }
                }
                if (!innermost) continue;
                const isFirst = innermost.from === line.from + ws;
                const ordered = innermost.parent && innermost.parent.name === 'OrderedList';
                const task = !!innermost.getChild('Task');
                const hang = task ? 1.75 : ordered ? numberOf(innermost).width : 1.4;
                const indent = (depth - 1) * 1.5;
                lineClass(line.from, 'cm-md-li', {
                    style: `padding-left:${(indent + hang).toFixed(2)}em;text-indent:${isFirst ? (-hang).toFixed(2) : 0}em`,
                });
                if (ws > 0) addHide(line.from, line.from + ws);
            }
        }

        this.decorations = Decoration.set(decos, true);
        this.atomics = Decoration.set(atomic, true);
    }
}, {
    decorations: v => v.decorations,
    provide: plugin => EditorView.atomicRanges.of(view => view.plugin(plugin)?.atomics || Decoration.none),
});
