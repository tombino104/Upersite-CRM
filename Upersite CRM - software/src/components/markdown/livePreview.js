// Anteprima "live" del Markdown, in stile Obsidian: il testo si formatta mentre scrivi e i simboli
// (#, **, [](), ...) si nascondono, tranne dove si trova il cursore o la selezione.
// Si appoggia all'albero di sintassi di CodeMirror (@codemirror/lang-markdown).
import { Decoration, ViewPlugin, WidgetType, EditorView } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { parseInternalHref } from '../../utils/noteMarkdown';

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
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.className = 'cm-md-check';
        box.checked = this.checked;
        // Il clic cambia solo la casella: il cursore non si sposta
        box.addEventListener('mousedown', e => e.preventDefault());
        box.addEventListener('click', e => {
            e.preventDefault();
            const pos = view.posAtDOM(box);
            const marker = view.state.doc.sliceString(pos, pos + 3);
            if (!/^\[[ xX]\]$/.test(marker)) return;
            view.dispatch({ changes: { from: pos, to: pos + 3, insert: marker[1] === ' ' ? '[x]' : '[ ]' } });
        });
        return box;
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

// Solo immagini incorporate o web: niente schemi strani (javascript:, file:)
const SAFE_IMAGE_SRC = /^(data:image\/(png|jpe?g|gif|webp|svg\+xml|avif);base64,|https?:\/\/)/i;

const hide = Decoration.replace({});

export const livePreview = ViewPlugin.fromClass(class {
    constructor(view) {
        this.build(view);
    }

    update(update) {
        if (update.docChanged || update.viewportChanged || update.selectionSet || update.focusChanged
            || syntaxTree(update.startState) !== syntaxTree(update.state)) {
            this.build(update.view);
        }
    }

    build(view) {
        const { state } = view;
        const doc = state.doc;
        const decos = [];
        const atomic = [];
        const ranges = state.selection.ranges;
        const hasFocus = view.hasFocus;
        // Senza focus (es. nota aperta in sola lettura) i simboli restano nascosti ovunque
        const touches = (from, to) => hasFocus && ranges.some(r => r.from <= to && r.to >= from);
        const lineTouched = (from, to) => touches(doc.lineAt(from).from, doc.lineAt(Math.min(to, doc.length)).to);
        const addHide = (from, to) => {
            if (to <= from) return;
            const d = hide.range(from, to);
            decos.push(d);
            atomic.push(d);
        };
        const addLines = (from, to, cls) => {
            const first = doc.lineAt(from).number;
            const last = doc.lineAt(Math.min(to, doc.length)).number;
            for (let n = first; n <= last; n++) decos.push(Decoration.line({ class: cls }).range(doc.line(n).from));
        };
        const dim = (from, to) => { if (to > from) decos.push(Decoration.mark({ class: 'cm-md-syntax' }).range(from, to)); };

        for (const { from, to } of view.visibleRanges) {
            syntaxTree(state).iterate({
                from, to,
                enter: (ref) => {
                    const name = ref.name;
                    const nf = ref.from;
                    const nt = ref.to;

                    let m = /^ATXHeading([1-6])$/.exec(name);
                    if (m) {
                        addLines(nf, nf, `cm-md-h cm-md-h${m[1]}`);
                        return;
                    }
                    if (name === 'HeaderMark') {
                        if (!lineTouched(nf, nt)) addHide(nf, doc.sliceString(nt, nt + 1) === ' ' ? nt + 1 : nt);
                        else dim(nf, nt);
                        return;
                    }
                    if (name === 'StrongEmphasis') { decos.push(Decoration.mark({ class: 'cm-md-strong' }).range(nf, nt)); return; }
                    if (name === 'Emphasis') { decos.push(Decoration.mark({ class: 'cm-md-em' }).range(nf, nt)); return; }
                    if (name === 'Strikethrough') { decos.push(Decoration.mark({ class: 'cm-md-strike' }).range(nf, nt)); return; }
                    if (name === 'Highlight') { decos.push(Decoration.mark({ class: 'cm-md-mark' }).range(nf, nt)); return; }
                    if (name === 'InlineCode') { decos.push(Decoration.mark({ class: 'cm-md-code' }).range(nf, nt)); return; }
                    if (name === 'EmphasisMark' || name === 'StrikethroughMark' || name === 'HighlightMark') {
                        const parent = ref.node.parent;
                        if (parent && !touches(parent.from, parent.to)) addHide(nf, nt);
                        else dim(nf, nt);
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
                        addLines(nf, nt, 'cm-md-codeblock');
                        return;
                    }
                    if (name === 'Blockquote') {
                        addLines(nf, nt, 'cm-md-quote');
                        return;
                    }
                    if (name === 'QuoteMark') {
                        if (!lineTouched(nf, nt)) addHide(nf, doc.sliceString(nt, nt + 1) === ' ' ? nt + 1 : nt);
                        else dim(nf, nt);
                        return;
                    }
                    if (name === 'ListMark') {
                        const item = ref.node.parent;
                        const list = item && item.parent;
                        const isTask = item && item.getChild('Task');
                        if (isTask) {
                            if (!lineTouched(nf, nt)) addHide(nf, doc.sliceString(nt, nt + 1) === ' ' ? nt + 1 : nt);
                            else dim(nf, nt);
                        } else if (list && list.name === 'BulletList') {
                            if (!lineTouched(nf, nt)) {
                                const d = Decoration.replace({ widget: new BulletWidget() }).range(nf, nt);
                                decos.push(d);
                                atomic.push(d);
                            } else dim(nf, nt);
                        } else {
                            decos.push(Decoration.mark({ class: 'cm-md-olmark' }).range(nf, nt));
                        }
                        return;
                    }
                    if (name === 'TaskMarker') {
                        const checked = /x/i.test(doc.sliceString(nf, nt));
                        if (!touches(nf, nt)) {
                            const d = Decoration.replace({ widget: new CheckboxWidget(checked) }).range(nf, nt);
                            decos.push(d);
                            atomic.push(d);
                        }
                        if (checked) addLines(nf, nf, 'cm-md-done');
                        return;
                    }
                    if (name === 'HorizontalRule') {
                        if (!lineTouched(nf, nt)) {
                            const d = Decoration.replace({ widget: new RuleWidget() }).range(nf, nt);
                            decos.push(d);
                            atomic.push(d);
                        } else dim(nf, nt);
                        return;
                    }
                    if (name === 'Table') { addLines(nf, nt, 'cm-md-table-line'); return; }
                    if (name === 'TableDelimiter') { dim(nf, nt); return; }
                    if (name === 'Image') {
                        const urlNode = ref.node.getChild('URL');
                        const src = urlNode ? doc.sliceString(urlNode.from, urlNode.to) : '';
                        if (SAFE_IMAGE_SRC.test(src)) {
                            const marks = ref.node.getChildren('LinkMark');
                            const alt = marks.length > 1 ? doc.sliceString(marks[0].to, marks[1].from) : '';
                            // Le immagini incorporate (base64) non si "aprono" mai: il sorgente sarebbe illeggibile
                            if (src.startsWith('data:') || !touches(nf, nt)) {
                                const d = Decoration.replace({ widget: new ImageWidget(src, alt) }).range(nf, nt);
                                decos.push(d);
                                atomic.push(d);
                            }
                        }
                        return false;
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
                        if (!touches(nf, nt)) {
                            addHide(nf, labelFrom);
                            addHide(labelTo, nt);
                        } else {
                            dim(nf, labelFrom);
                            dim(labelTo, nt);
                        }
                        return false;
                    }
                },
            });

            // <u>sottolineato</u>: HTML in linea, l'unico che il Markdown non ha
            const startLine = doc.lineAt(from).number;
            const endLine = doc.lineAt(Math.min(to, doc.length)).number;
            for (let n = startLine; n <= endLine; n++) {
                const line = doc.line(n);
                if (!line.text.includes('<u>')) continue;
                const re = /<u>(.+?)<\/u>/g;
                let match;
                while ((match = re.exec(line.text))) {
                    const f = line.from + match.index;
                    const t = f + match[0].length;
                    decos.push(Decoration.mark({ class: 'cm-md-u' }).range(f + 3, t - 4));
                    if (!touches(f, t)) { addHide(f, f + 3); addHide(t - 4, t); } else { dim(f, f + 3); dim(t - 4, t); }
                }
            }
        }

        this.decorations = Decoration.set(decos, true);
        this.atomics = Decoration.set(atomic, true);
    }
}, {
    decorations: v => v.decorations,
    provide: plugin => EditorView.atomicRanges.of(view => view.plugin(plugin)?.atomics || Decoration.none),
});
