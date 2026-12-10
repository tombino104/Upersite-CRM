// Note in Markdown: conversione dalle vecchie note HTML e piccole utilità condivise (titolo, anteprima,
// collegamenti interni). Le note nuove nascono già in Markdown; l'HTML esiste solo nei dati vecchi,
// che vengono convertiti una volta sola (vedi migrateNotesToMarkdown in useCustomers).
//
// Collegamenti interni: [Titolo](crm://note/<id>), [Nome](crm://file/<id>), [Cartella](crm://folder/<percorso nei File>),
// [Cartella](crm://ospath/<percorso del computer>) (si apre solo dall'app desktop)

export const NOTES_FORMAT = 'markdown';

const INTERNAL_RE = /^crm:\/\/(note|file|folder|ospath)\/(.+)$/;

export function internalLink(type, id, label) {
    const safeLabel = String(label || '').replace(/[[\]]/g, '').trim() || 'Collegamento';
    return `[${safeLabel}](crm://${type}/${encodeURI(String(id))})`;
}

export function parseInternalHref(href) {
    const m = INTERNAL_RE.exec(String(href || ''));
    if (!m) return null;
    let id = m[2];
    try { id = decodeURI(id); } catch { /* resta com'è */ }
    return { type: m[1], id };
}

// id delle note collegate dentro un testo Markdown
export function noteLinkTargets(markdown) {
    const ids = [];
    const re = /\]\(crm:\/\/note\/([^)\s]+)\)/g;
    let m;
    while ((m = re.exec(String(markdown || '')))) {
        try { ids.push(decodeURI(m[1])); } catch { ids.push(m[1]); }
    }
    return ids;
}

// ── HTML → Markdown ─────────────────────────────────────────────────────────

const BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'HR', 'TABLE', 'TR']);

// Caratteri che il Markdown leggerebbe come formattazione
function escapeText(text) {
    return text
        .replace(/\u00a0/g, ' ')
        .replace(/\\/g, '\\\\')
        .replace(/([*`[\]<])/g, '\\$1')
        .replace(/(^|\W)_|_(?=\W|$)/g, m => m.replace('_', '\\_'));
}

function isCheckbox(el) {
    return el && el.nodeType === 1 && el.tagName === 'INPUT' && String(el.getAttribute('type')).toLowerCase() === 'checkbox';
}

function wrapInline(content, mark) {
    const trimmed = content.trim();
    if (!trimmed) return content;
    const lead = content.match(/^\s*/)[0];
    const tail = content.match(/\s*$/)[0];
    return `${lead}${mark}${trimmed}${mark}${tail}`;
}

function convertInline(node, ctx) {
    if (node.nodeType === 3) return escapeText(node.nodeValue.replace(/[\r\n]+/g, ' '));
    if (node.nodeType !== 1) return '';
    const tag = node.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE') return '';
    if (tag === 'BR') return '\n';
    if (isCheckbox(node)) return node.checked || node.hasAttribute('checked') ? '[x] ' : '[ ] ';
    if (tag === 'IMG') {
        const src = node.getAttribute('src') || '';
        if (!src) return '';
        return `![${(node.getAttribute('alt') || '').replace(/[[\]]/g, '')}](${src.replace(/ /g, '%20')})`;
    }
    const inner = () => Array.from(node.childNodes).map(c => convertInline(c, ctx)).join('');
    switch (tag) {
        case 'STRONG': case 'B': return wrapInline(inner(), '**');
        case 'EM': case 'I': return wrapInline(inner(), '*');
        case 'S': case 'STRIKE': case 'DEL': return wrapInline(inner(), '~~');
        case 'MARK': return wrapInline(inner(), '==');
        case 'U': { const t = inner(); return t.trim() ? `<u>${t}</u>` : t; }
        case 'CODE': return node.parentElement?.tagName === 'PRE' ? inner() : wrapInline(node.textContent.replace(/`/g, "'"), '`');
        case 'A': {
            const text = inner().trim();
            const internalType = node.getAttribute('data-internal-type');
            const internalId = node.getAttribute('data-internal-id');
            if (internalId && internalType === 'note') return internalLink('note', internalId, text);
            if (internalId && internalType === 'file') return internalLink('file', internalId, text);
            if (internalType === 'folder-nav') return internalLink('folder', internalId || '', text);
            if (node.classList && node.classList.contains('folder-internal-link')) {
                // Le note create in passato hanno i backslash raddoppiati nel data-path
                const path = (node.getAttribute('data-path') || '').replace(/\\\\/g, '\\');
                return internalLink('ospath', path, text);
            }
            const href = node.getAttribute('href') || '';
            if (!href || href === '#') return text;
            return `[${text || href}](${href.replace(/ /g, '%20').replace(/\)/g, '%29')})`;
        }
        case 'SPAN': {
            const style = (node.getAttribute('style') || '').toLowerCase();
            const text = inner();
            // L'evidenziatore (sfondo giallo o simili) diventa ==testo==; i colori del testo si perdono
            if (/background(-color)?\s*:\s*(?!transparent|none|rgba?\(0,\s*0,\s*0,\s*0\))/.test(style)) return wrapInline(text, '==');
            return text;
        }
        default:
            return inner();
    }
}

function convertListItem(li, ctx, depth, marker) {
    const pad = '    '.repeat(depth);
    const parts = [];
    let nested = '';
    let checkbox = null;
    for (const child of Array.from(li.childNodes)) {
        if (isCheckbox(child)) { checkbox = child.checked || child.hasAttribute('checked'); continue; }
        if (child.nodeType === 1 && (child.tagName === 'UL' || child.tagName === 'OL')) {
            nested += convertList(child, ctx, depth + 1);
        } else if (child.nodeType === 1 && BLOCK_TAGS.has(child.tagName) && child.tagName !== 'LI') {
            const inline = Array.from(child.childNodes).map(c => convertInline(c, ctx)).join('').trim();
            if (inline) parts.push(inline);
        } else {
            parts.push(convertInline(child, ctx));
        }
    }
    let text = parts.join('').replace(/^\s+|\s+$/g, '').replace(/\n+/g, ' ');
    if (checkbox === null && /^\[( |x)\] /.test(text)) {
        checkbox = text[1] === 'x';
        text = text.slice(4);
    }
    const prefix = checkbox === null ? marker : `${marker} [${checkbox ? 'x' : ' '}]`;
    return `${pad}${prefix} ${text}\n${nested}`;
}

function convertList(list, ctx, depth = 0) {
    const ordered = list.tagName === 'OL';
    let out = '';
    let n = 1;
    for (const child of Array.from(list.children)) {
        if (child.tagName !== 'LI') continue;
        out += convertListItem(child, ctx, depth, ordered ? `${n++}.` : '-');
    }
    return out;
}

function convertTable(table, ctx) {
    const rows = Array.from(table.querySelectorAll('tr')).map(tr =>
        Array.from(tr.children).filter(c => c.tagName === 'TD' || c.tagName === 'TH')
            .map(c => Array.from(c.childNodes).map(n => convertInline(n, ctx)).join('').replace(/\n+/g, ' ').replace(/\|/g, '\\|').trim()));
    if (!rows.length) return '';
    const width = Math.max(...rows.map(r => r.length));
    const pad = (r) => Array.from({ length: width }, (_, i) => r[i] ?? '');
    const line = (r) => `| ${pad(r).join(' | ')} |`;
    return [line(rows[0]), `| ${Array.from({ length: width }, () => '---').join(' | ')} |`, ...rows.slice(1).map(line)].join('\n') + '\n\n';
}

// Blocchi: restituisce Markdown che termina con una riga vuota (tranne dove indicato)
function convertBlock(node, ctx) {
    if (node.nodeType === 3) {
        const t = escapeText(node.nodeValue.replace(/[\r\n]+/g, ' '));
        return t.trim() ? t : '';
    }
    if (node.nodeType !== 1) return '';
    const tag = node.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE') return '';
    if (/^H[1-6]$/.test(tag)) {
        const level = Math.min(Number(tag[1]), 6);
        const text = Array.from(node.childNodes).map(c => convertInline(c, ctx)).join('').replace(/\n+/g, ' ').trim();
        return text ? `${'#'.repeat(level)} ${text}\n\n` : '';
    }
    if (tag === 'UL' || tag === 'OL') return convertList(node, ctx) + '\n';
    if (tag === 'BLOCKQUOTE') {
        const inner = convertChildren(node, ctx).trim();
        return inner ? inner.split('\n').map(l => (l ? `> ${l}` : '>')).join('\n') + '\n\n' : '';
    }
    if (tag === 'PRE') {
        const code = (node.textContent || '').replace(/\u00a0/g, ' ').replace(/\n+$/, '');
        return code.trim() ? '```\n' + code + '\n```\n\n' : '';
    }
    if (tag === 'HR') return '---\n\n';
    if (tag === 'TABLE') return convertTable(node, ctx);
    if (tag === 'IMG') return convertInline(node, ctx) + '\n\n';
    // Riga di checklist dell'editor vecchio: <div class="todo-item"><input type=checkbox><span>testo</span></div>
    if ((tag === 'DIV' || tag === 'P') && node.querySelector(':scope > input[type="checkbox"]')) {
        const box = node.querySelector(':scope > input[type="checkbox"]');
        const text = Array.from(node.childNodes).filter(c => c !== box).map(c => convertInline(c, ctx)).join('').replace(/\n+/g, ' ').trim();
        return `- [${box.checked || box.hasAttribute('checked') ? 'x' : ' '}] ${text}\n`;
    }
    if (tag === 'DIV' || tag === 'P' || tag === 'SECTION' || tag === 'ARTICLE') {
        // Contiene altri blocchi? Si scende dentro. Altrimenti è un paragrafo.
        const hasBlocks = Array.from(node.children).some(c => BLOCK_TAGS.has(c.tagName) || c.tagName === 'TABLE');
        if (hasBlocks) return convertChildren(node, ctx);
        const text = Array.from(node.childNodes).map(c => convertInline(c, ctx)).join('').replace(/[ \t]+\n/g, '\n').trim();
        return text ? text + '\n\n' : (tag === 'P' ? '\n' : '');
    }
    return convertInline(node, ctx);
}

function convertChildren(parent, ctx) {
    // Testo e inline sciolti si raggruppano in un paragrafo, i blocchi si convertono uno per uno
    let out = '';
    let run = '';
    const flush = () => {
        const t = run.replace(/[ \t]+\n/g, '\n').trim();
        if (t) out += t + '\n\n';
        run = '';
    };
    for (const child of Array.from(parent.childNodes)) {
        const isBlock = child.nodeType === 1 && (BLOCK_TAGS.has(child.tagName) || child.tagName === 'TABLE');
        const isTodoLine = child.nodeType === 1 && child.querySelector?.(':scope > input[type="checkbox"]');
        if (isBlock || isTodoLine) {
            flush();
            out += convertBlock(child, ctx);
        } else {
            run += convertInline(child, ctx);
        }
    }
    flush();
    return out;
}

export function htmlToMarkdown(html) {
    const source = String(html || '');
    if (!source.trim()) return '';
    const doc = new DOMParser().parseFromString(source, 'text/html');
    let md = convertChildren(doc.body, {});
    // Righe di checklist consecutive restano un solo elenco; le altre parti si separano con una riga vuota
    md = md.replace(/(- \[[ x]\] [^\n]*)\n\n(?=- \[[ x]\] )/g, '$1\n');
    return md.replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

// Il testo sembra HTML dell'editor vecchio? (serve solo per importazioni e dati di prima della conversione)
// <u>, <mark> e <code> non contano: il Markdown delle note usa <u> per il sottolineato
export function looksLikeHtml(text) {
    return /<\/?(p|div|br|h[1-6]|ul|ol|li|table|img|span|strong|b|i|em|a|blockquote|pre|hr|input)(\s[^>]*)?\/?>/i.test(String(text || ''));
}

export function toMarkdown(text) {
    return looksLikeHtml(text) ? htmlToMarkdown(text) : String(text ?? '');
}

// ── Testo semplice (titoli, anteprime, ricerca, AI) ─────────────────────────

export function markdownToPlain(markdown) {
    // Le sequenze con backslash (\* \_ ...) si mettono da parte: sono testo, non formattazione
    const ESC = '\uE000';
    return String(markdown ?? '')
        .replace(/\\([\\*`[\]<_])/g, (_, c) => ESC + c.charCodeAt(0).toString(16) + ESC)
        .replace(/```[^\n]*\n([\s\S]*?)```/g, '$1')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/^\s{0,3}#{1,6}\s+/gm, '')
        .replace(/^\s*>\s?/gm, '')
        .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, '')
        .replace(/^\s*([-*+]|\d+\.)\s+/gm, '')
        .replace(/^\s*(-{3,}|\*{3,}|_{3,})\s*$/gm, '')
        .replace(/<\/?u>/g, '')
        .replace(/(\*\*|__|~~|==|\*|`)/g, '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .replace(new RegExp(ESC + '([0-9a-f]+)' + ESC, 'g'), (_, h) => String.fromCharCode(parseInt(h, 16)))
        .trim();
}

// Titolo della nota: primo titolo (#) o prima riga di testo
export function noteTitle(markdown, max = 50) {
    const text = String(markdown ?? '');
    const h1 = text.match(/^\s{0,3}#{1,6}\s+(.+)$/m);
    const raw = h1 ? h1[1] : (text.split('\n').find(l => markdownToPlain(l)) || '');
    const title = markdownToPlain(raw).replace(/\s+/g, ' ').trim();
    return title.length > max ? `${title.substring(0, max)}...` : title;
}

// Titoli (#, ##, ###) con la posizione, per l'indice laterale dell'editor
export function extractHeadings(markdown) {
    const headings = [];
    let inFence = false;
    String(markdown ?? '').split('\n').reduce((offset, line) => {
        if (/^\s{0,3}(```|~~~)/.test(line)) inFence = !inFence;
        const m = !inFence && /^(#{1,3})\s+(.+?)\s*#*\s*$/.exec(line);
        if (m) headings.push({ level: m[1].length, text: markdownToPlain(m[2]), from: offset });
        return offset + line.length + 1;
    }, 0);
    return headings;
}

// Converte in Markdown le note e le descrizioni dei task ancora in HTML.
// Restituisce solo i clienti che cambiano: { [idCliente]: { notes, todo } }. I report SmartReport restano in HTML.
export function migrateCustomersToMarkdown(customers) {
    const changes = {};
    const convertTodos = (todos) => {
        let changed = false;
        const next = (todos || []).map(t => {
            let item = t;
            if (t.description && looksLikeHtml(t.description)) {
                item = { ...item, description: htmlToMarkdown(t.description).trim() };
                changed = true;
            }
            if (t.subtasks && t.subtasks.length) {
                const sub = convertTodos(t.subtasks);
                if (sub.changed) { item = { ...item, subtasks: sub.todos }; changed = true; }
            }
            return item;
        });
        return { todos: changed ? next : todos, changed };
    };
    for (const c of customers || []) {
        let notesChanged = false;
        const notes = (c.notes || []).map(n => {
            if (n.type === 'smartreport' || !n.text || !looksLikeHtml(n.text)) return n;
            notesChanged = true;
            return { ...n, text: htmlToMarkdown(n.text).trim() };
        });
        const todo = convertTodos(c.todo);
        if (notesChanged || todo.changed) {
            changes[c.id] = {
                ...(notesChanged && { notes }),
                ...(todo.changed && { todo: todo.todos }),
            };
        }
    }
    return changes;
}
