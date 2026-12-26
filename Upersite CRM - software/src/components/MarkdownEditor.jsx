import { useState, useRef, useEffect, useCallback } from 'react';
import { EditorState, EditorSelection, Prec, StateField, Compartment } from '@codemirror/state';
import { EditorView, keymap, placeholder, showTooltip, drawSelection } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { syntaxTree } from '@codemirror/language';
import { autocompletion, completionKeymap, startCompletion, closeCompletion, completionStatus } from '@codemirror/autocomplete';
import { livePreview, tablePreview, trackFocus, HighlightExtension } from './markdown/livePreview';
import { numberedListKeys } from './markdown/lists';
import { steadyTyping } from './markdown/steadyTyping';
import LinkPreview from './LinkPreview';
import { aiTextService } from '../utils/aiTextService';
import { getAIChoice, describeChoice, isLocalChoice } from '../utils/aiClient';
import { htmlToMarkdown, internalLink, noteTitle, extractHeadings, toMarkdown, looksLikeHtml } from '../utils/noteMarkdown';

// Editor delle note in Markdown, con anteprima "live" in stile Obsidian (CodeMirror 6).
// Stessa interfaccia del vecchio editor HTML: value / onChange / onDirtyChange / onInternalLinkClick / allFiles / allNotes.

const AI_TOOLS = [
  { id: 'rewrite', label: 'Riscrivi', icon: 'pen' },
  { id: 'summarize', label: 'Riassumi', icon: 'summarize' },
  { id: 'improve', label: 'Migliora', icon: 'wand' },
  { id: 'expand', label: 'Espandi', icon: 'expand' },
  { id: 'ideas', label: 'Idee', icon: 'bulb' },
  { id: 'grammar', label: 'Correggi', icon: 'check', title: 'Correggi grammatica e ortografia' },
];
const AI_LANGUAGES = ['inglese', 'francese', 'spagnolo', 'tedesco', 'portoghese', 'italiano'];

// Estensioni che il CRM non apre mai da una nota (stessa lista di prima)
const BLOCKED_OPEN_EXTENSIONS = /\.(exe|com|bat|cmd|scr|msi|msp|pif|cpl|dll|sys|drv|ps1|psm1|psd1|vbs|vbe|js|jse|wsf|wsh|ws|hta|py|pyw|lnk|url|website|appref-ms|application|settingcontent-ms|search-ms|library-ms|scf|jar|msc|chm|reg|inf|iso|img|vhd|vhdx|xll|xlam|xlsm|docm|pptm|one|diagcab|theme|gadget|msix|appx)$/i;

// ── Icone (tracciati 24x24, stile linea) ────────────────────────────────────
const ICONS = {
  undo: 'M3 7v6h6 M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13',
  redo: 'M21 7v6h-6 M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13',
  bold: 'M6 4h8a4 4 0 0 1 0 8H6z M6 12h9a4 4 0 0 1 0 8H6z',
  italic: 'M19 4h-9 M14 20H5 M15 4 9 20',
  underline: 'M6 4v6a6 6 0 0 0 12 0V4 M4 20h16',
  strike: 'M16 4H9a3 3 0 0 0-2.83 4 M14 12a4 4 0 0 1 0 8H6 M4 12h16',
  mark: 'm9 11-6 6v3h9l3-3 M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4',
  code: 'm16 18 6-6-6-6 M8 6l-6 6 6 6',
  list: 'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01',
  ordered: 'M10 6h11 M10 12h11 M10 18h11 M4 6h1v4 M4 10h2 M6 18H4c0-1 2-2 2-3s-1-1.5-2-1',
  task: 'm3 17 2 2 4-4 M3 7l2 2 4-4 M13 6h8 M13 12h8 M13 18h8',
  quote: 'M10 11H6a1 1 0 0 1-1-1V8a3 3 0 0 1 3-3 M19 11h-4a1 1 0 0 1-1-1V8a3 3 0 0 1 3-3 M5 11v2a3 3 0 0 0 3 3 M14 11v2a3 3 0 0 0 3 3',
  codeblock: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z m10 7 2 2-2 2 M9 10l-2 2 2 2',
  rule: 'M4 12h16',
  table: 'M12 3v18 M3 9h18 M3 15h18 M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
  link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71 M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  note: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M9 13h6 M9 17h6',
  image: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M11 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0z m10 6-3.09-3.09a2 2 0 0 0-2.82 0L6 21',
  upload: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M12 18v-6 m-3 3 3-3 3 3',
  sparkles: 'M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z',
  index: 'M3 6h18 M7 12h14 M11 18h10',
  maximize: 'M8 3H5a2 2 0 0 0-2 2v3 M21 8V5a2 2 0 0 0-2-2h-3 M3 16v3a2 2 0 0 0 2 2h3 M16 21h3a2 2 0 0 0 2-2v-3',
  minimize: 'M8 3v3a2 2 0 0 1-2 2H3 M21 8h-3a2 2 0 0 1-2-2V3 M3 16h3a2 2 0 0 1 2 2v3 M16 21v-3a2 2 0 0 1 2-2h3',
  close: 'M18 6 6 18 M6 6l12 12',
  plus: 'M12 5v14 M5 12h14',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  pen: 'M12 20h9 M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z',
  summarize: 'M17 6H3 M21 12H3 M15 18H3',
  wand: 'M15 4V2 M15 16v-2 M8 9h2 M20 9h2 M17.8 11.8 19 13 M15 9h.01 M17.8 6.2 19 5 M3 21l9-9 M12.2 6.2 11 5',
  expand: 'M15 3h6v6 M9 21H3v-6 M21 3l-7 7 M3 21l7-7',
  bulb: 'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5 M9 18h6 M10 22h4',
  check: 'M20 6 9 17l-5-5',
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M2 12h20 M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
  copy: 'M9 9h11a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1z M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  replace: 'M3 7h13l-3-3 M21 17H8l3 3',
  below: 'M12 3v12 M7 10l5 5 5-5 M4 21h16',
  chevron: 'm6 9 6 6 6-6',
};

function Ico({ name, size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name].split(' M').map((d, i) => <path key={i} d={i === 0 ? d : `M${d}`} />)}
    </svg>
  );
}

function iconNode(name, size = 15) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  ICONS[name].split(' M').forEach((d, i) => {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', i === 0 ? d : `M${d}`);
    svg.appendChild(p);
  });
  return svg;
}

// ── Comandi sul testo ───────────────────────────────────────────────────────

function changeAndFollow(view, changes) {
  const set = view.state.changes(changes);
  view.dispatch({ changes: set, selection: view.state.selection.map(set, 1), scrollIntoView: true });
  view.focus();
}

function toggleWrap(view, open, close = open) {
  const { state } = view;
  view.dispatch(state.changeByRange(range => {
    const before = state.sliceDoc(range.from - open.length, range.from);
    const after = state.sliceDoc(range.to, range.to + close.length);
    if (before === open && after === close) {
      // Già avvolto: si toglie
      return {
        changes: [{ from: range.from - open.length, to: range.from }, { from: range.to, to: range.to + close.length }],
        range: EditorSelection.range(range.from - open.length, range.to - open.length),
      };
    }
    if (range.empty) {
      return {
        changes: { from: range.from, insert: open + close },
        range: EditorSelection.cursor(range.from + open.length),
      };
    }
    return {
      changes: [{ from: range.from, insert: open }, { from: range.to, insert: close }],
      range: EditorSelection.range(range.from + open.length, range.to + open.length),
    };
  }));
  view.focus();
}

// level 0 = testo normale (toglie il titolo)
function setHeading(view, level) {
  const { state } = view;
  const changes = [];
  const seen = new Set();
  for (const r of state.selection.ranges) {
    const first = state.doc.lineAt(r.from).number;
    const last = state.doc.lineAt(r.to).number;
    for (let n = first; n <= last; n++) {
      if (seen.has(n)) continue;
      seen.add(n);
      const line = state.doc.line(n);
      const m = /^(#{1,6})\s+/.exec(line.text);
      const current = m ? m[1].length : 0;
      const prefix = level === 0 || current === level ? '' : `${'#'.repeat(level)} `;
      changes.push({ from: line.from, to: line.from + (m ? m[0].length : 0), insert: prefix });
    }
  }
  changeAndFollow(view, changes);
}

// Prefisso di riga (elenchi, citazioni): si aggiunge, o si toglie se tutte le righe lo hanno già
function toggleLinePrefix(view, prefix, pattern) {
  const { state } = view;
  const lines = [];
  const seen = new Set();
  for (const r of state.selection.ranges) {
    const first = state.doc.lineAt(r.from).number;
    const last = state.doc.lineAt(r.to).number;
    for (let n = first; n <= last; n++) if (!seen.has(n)) { seen.add(n); lines.push(state.doc.line(n)); }
  }
  const allHave = lines.every(l => pattern.test(l.text));
  const changes = lines.map((l, i) => {
    const m = pattern.exec(l.text);
    if (allHave) return { from: l.from, to: l.from + m[0].length, insert: '' };
    if (m) return null;
    const bullet = prefix === '1. ' ? `${i + 1}. ` : prefix;
    return { from: l.from, insert: bullet };
  }).filter(Boolean);
  changeAndFollow(view, changes);
}

function insertBlock(view, text, cursorOffset = null) {
  const { state } = view;
  const pos = state.selection.main.head;
  const line = state.doc.lineAt(pos);
  const atLineStart = pos === line.from && line.text === '';
  const prefix = atLineStart ? '' : '\n';
  const insert = `${prefix}${text}\n`;
  view.dispatch({
    changes: { from: pos, insert },
    selection: { anchor: pos + prefix.length + (cursorOffset ?? text.length + 1) },
    scrollIntoView: true,
  });
  view.focus();
}

function insertRule(view) {
  const { state } = view;
  const line = state.doc.lineAt(state.selection.main.head);
  const blank = !line.text.trim();
  const above = blank ? line.number > 1 && state.doc.line(line.number - 1).text.trim() : line.text.trim();
  const from = blank ? line.from : line.to;
  const insert = `${blank ? '' : '\n'}${above ? '\n' : ''}---\n`;
  view.dispatch({ changes: { from, to: line.to, insert }, selection: { anchor: from + insert.length }, scrollIntoView: true });
  view.focus();
}

function insertAtCursor(view, text) {
  const r = view.state.selection.main;
  view.dispatch({ changes: { from: r.from, to: r.to, insert: text }, selection: { anchor: r.from + text.length } });
  view.focus();
}

function insertCodeBlock(view) {
  const r = view.state.selection.main;
  if (r.empty) {
    insertBlock(view, '```\n\n```', 4);
  } else {
    const text = view.state.sliceDoc(r.from, r.to);
    view.dispatch({ changes: { from: r.from, to: r.to, insert: '```\n' + text + '\n```' } });
    view.focus();
  }
}

function insertTable(view) {
  insertBlock(view, '| Colonna 1 | Colonna 2 |\n| --- | --- |\n|  |  |', 11);
}

function insertLink(view) {
  const r = view.state.selection.main;
  const label = r.empty ? 'testo' : view.state.sliceDoc(r.from, r.to);
  const insert = `[${label}](https://)`;
  const urlStart = r.from + label.length + 3;
  view.dispatch({
    changes: { from: r.from, to: r.to, insert },
    selection: { anchor: urlStart + 8 },
  });
  view.focus();
}

// Tabella da testo CSV
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const firstLine = text.split('\n')[0];
  const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  row.push(cell);
  rows.push(row);
  return rows.filter(r => r.some(c => c.trim() !== ''));
}

function csvToMarkdownTable(text) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''));
  if (!rows.length) return '';
  const width = Math.max(...rows.map(r => r.length));
  const line = (r) => `| ${Array.from({ length: width }, (_, i) => (r[i] ?? '').trim().replace(/\|/g, '\\|')).join(' | ')} |`;
  return [line(rows[0]), `| ${Array.from({ length: width }, () => '---').join(' | ')} |`, ...rows.slice(1).map(line)].join('\n') + '\n';
}

// Immagine ridimensionata e incorporata nel testo (come prima, max 800x600, JPEG)
function imageFileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) { reject(new Error('Seleziona un file immagine.')); return; }
    if (file.size > 10 * 1024 * 1024) { reject(new Error('Immagine troppo grande (max 10MB).')); return; }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Lettura dell'immagine non riuscita."));
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato immagine non supportato.'));
      img.onload = () => {
        const MAX_WIDTH = 800;
        const MAX_HEIGHT = 600;
        let { width, height } = img;
        if (width > MAX_WIDTH) { height = Math.round(height * (MAX_WIDTH / width)); width = MAX_WIDTH; }
        if (height > MAX_HEIGHT) { width = Math.round(width * (MAX_HEIGHT / height)); height = MAX_HEIGHT; }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// Quali formattazioni sono attive dove si trova il cursore (per evidenziare i pulsanti della barra)
const NO_FORMAT = { heading: 0, bold: false, italic: false, strike: false, mark: false, code: false, underline: false, bullet: false, ordered: false, task: false, quote: false, codeblock: false };

function getActive(state) {
  const pos = state.selection.main.head;
  const tree = syntaxTree(state);
  const active = { ...NO_FORMAT };
  const visit = (node) => {
    for (let n = node; n; n = n.parent) {
      const h = /^ATXHeading([1-6])$/.exec(n.name);
      if (h) active.heading = Number(h[1]);
      else if (n.name === 'StrongEmphasis') active.bold = true;
      else if (n.name === 'Emphasis') active.italic = true;
      else if (n.name === 'Strikethrough') active.strike = true;
      else if (n.name === 'Highlight') active.mark = true;
      else if (n.name === 'InlineCode') active.code = true;
      else if (n.name === 'Blockquote') active.quote = true;
      else if (n.name === 'FencedCode' || n.name === 'CodeBlock') active.codeblock = true;
      else if (n.name === 'ListItem' && !active.bullet && !active.ordered && !active.task) {
        if (n.getChild('Task')) active.task = true;
        else if (n.parent && n.parent.name === 'OrderedList') active.ordered = true;
        else active.bullet = true;
      }
    }
  };
  visit(tree.resolveInner(pos, -1));
  visit(tree.resolveInner(pos, 1));
  const line = state.doc.lineAt(pos);
  const re = /<u>(.+?)<\/u>/g;
  let m;
  while ((m = re.exec(line.text))) {
    if (pos >= line.from + m.index && pos <= line.from + m.index + m[0].length) active.underline = true;
  }
  return active;
}

// ── Comandi "/" ─────────────────────────────────────────────────────────────

const openImagePickerRef = { current: null };
const openFilePickerRef = { current: null };

const SLASH_COMMANDS = [
  { id: 'titolo1', alias: 'h1', icon: 'H1', label: 'Titolo 1', run: v => setHeading(v, 1) },
  { id: 'titolo2', alias: 'h2', icon: 'H2', label: 'Titolo 2', run: v => setHeading(v, 2) },
  { id: 'titolo3', alias: 'h3', icon: 'H3', label: 'Titolo 3', run: v => setHeading(v, 3) },
  { id: 'elenco', alias: 'lista puntata', icon: '•', label: 'Lista puntata', run: v => toggleLinePrefix(v, '- ', /^\s*[-*+]\s(?!\[)/) },
  { id: 'numerato', alias: 'lista numerata', icon: '1.', label: 'Lista numerata', run: v => toggleLinePrefix(v, '1. ', /^\s*\d+\.\s/) },
  { id: 'todo', alias: 'checklist', icon: '☑', label: 'Checklist / Todo', run: v => toggleLinePrefix(v, '- [ ] ', /^\s*[-*+]\s\[[ xX]\]\s/) },
  { id: 'citazione', alias: 'quote', icon: '❝', label: 'Citazione', run: v => toggleLinePrefix(v, '> ', /^\s*>\s?/) },
  { id: 'separatore', alias: 'divider linea', icon: '—', label: 'Separatore', run: v => insertRule(v) },
  { id: 'immagine', alias: 'image', icon: '🖼', label: 'Immagine', run: () => openImagePickerRef.current?.() },
  { id: 'link', alias: 'url', icon: '🔗', label: 'Link esterno', run: v => insertLink(v) },
  { id: 'evidenzia', alias: 'highlight', icon: '🖍', label: 'Evidenzia', run: v => toggleWrap(v, '==') },
  { id: 'codice', alias: 'code', icon: '{ }', label: 'Blocco codice', run: v => insertCodeBlock(v) },
  { id: 'tabella', alias: 'table', icon: '▦', label: 'Tabella', run: v => insertTable(v) },
  { id: 'importa', alias: 'import file csv html', icon: '⇪', label: 'Importa file (.md .txt .html .csv)', run: () => openFilePickerRef.current?.() },
  { id: 'nota', alias: 'collega file', icon: '📝', label: 'Collega nota o file', run: v => { insertAtCursor(v, '[['); startCompletion(v); } },
];

// Menu dei comandi, dei collegamenti e barra sul testo selezionato
const editorTheme = EditorView.theme({
  '.cm-tooltip.cm-tooltip-autocomplete': {
    background: 'var(--bg-card)', border: '1px solid var(--border-light)', borderRadius: 'var(--radius-md)',
    boxShadow: 'var(--shadow-lg)', padding: '8px', overflow: 'hidden', minWidth: '210px',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font)', fontSize: '0.875rem', maxHeight: '300px', minWidth: '0' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
    display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 8px', borderRadius: '4px', color: 'var(--text-primary)', lineHeight: '1.4',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { background: 'var(--bg-input)', color: 'var(--text-primary)' },
  '.cm-tooltip.cm-tooltip-autocomplete .cm-md-opt-icon': {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: '22px', fontSize: '0.8rem', fontWeight: '700', color: 'var(--primary)',
  },
  '.cm-tooltip.cm-tooltip-autocomplete .cm-completionLabel': { fontFamily: 'var(--font)' },
  '.cm-tooltip.cm-tooltip-autocomplete .cm-completionIcon': { display: 'none' },
  '.cm-tooltip.cm-tooltip-autocomplete .cm-completionMatchedText': { textDecoration: 'none', fontWeight: 'inherit', color: 'inherit' },
  '.cm-tooltip.cm-md-floating': {
    display: 'flex', alignItems: 'center', gap: '2px', padding: '4px', background: 'var(--bg-card)', border: '1px solid var(--border)',
    borderRadius: '10px', boxShadow: 'var(--shadow-lg)',
  },
  '.cm-md-floating button': {
    width: '28px', height: '28px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: 'none', borderRadius: '7px',
    background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', padding: '0',
  },
  '.cm-md-floating button:hover': { background: 'var(--bg-hover)', color: 'var(--text-primary)' },
  '.cm-md-floating button.on': { background: 'var(--primary-ghost)', color: 'var(--primary)' },
  '.cm-md-floating .sep': { width: '1px', height: '16px', background: 'var(--border)', margin: '0 3px' },
});

// Barra che compare sopra il testo selezionato
function selectionToolbar(getActions) {
  const create = (view) => {
    const dom = document.createElement('div');
    dom.className = 'cm-md-floating';
    const toggles = [];
    const add = (icon, title, fn, key) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = title;
      b.appendChild(iconNode(icon));
      b.addEventListener('mousedown', (e) => { e.preventDefault(); fn(view); });
      if (key) toggles.push([b, key]);
      dom.appendChild(b);
    };
    const refresh = (state) => {
      const active = getActive(state);
      toggles.forEach(([b, key]) => b.classList.toggle('on', active[key]));
    };
    add('bold', 'Grassetto', v => toggleWrap(v, '**'), 'bold');
    add('italic', 'Corsivo', v => toggleWrap(v, '*'), 'italic');
    add('underline', 'Sottolineato', v => toggleWrap(v, '<u>', '</u>'), 'underline');
    add('strike', 'Barrato', v => toggleWrap(v, '~~'), 'strike');
    add('mark', 'Evidenzia', v => toggleWrap(v, '=='), 'mark');
    add('code', 'Codice', v => toggleWrap(v, '`'), 'code');
    const sep = document.createElement('span');
    sep.className = 'sep';
    dom.appendChild(sep);
    add('link', 'Link', v => insertLink(v));
    add('sparkles', 'AI sul testo selezionato', () => getActions().openAI());
    refresh(view.state);
    return { dom, update: u => refresh(u.state) };
  };
  const tips = (state) => {
    const r = state.selection.main;
    if (state.readOnly || r.empty || r.to - r.from > 5000) return [];
    if (getActive(state).codeblock) return [];
    return [{ pos: r.from, above: true, strictSide: true, arrow: false, create }];
  };
  const field = StateField.define({
    create: tips,
    update(value, tr) { return tr.docChanged || tr.selection || tr.reconfigured ? tips(tr.state) : value; },
    provide: f => showTooltip.computeN([f], state => state.field(f)),
  });
  return field;
}

function Btn({ viewRef, icon, label, title, action, on }) {
  const onMouseDown = (e) => {
    e.preventDefault();
    const view = viewRef.current;
    if (!view) return;
    closeCompletion(view);
    action(view);
  };
  return (
    <button type="button" className={`md-btn ${on ? 'md-btn-on' : ''}`} title={title} aria-label={title} aria-pressed={on ? true : undefined} onMouseDown={onMouseDown}>
      {icon ? <Ico name={icon} /> : label}
    </button>
  );
}

// Pulsante con menu a tendina (stile del paragrafo, Inserisci)
function MenuButton({ icon, label, title, children, className = '' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', onDown, true); document.removeEventListener('keydown', onKey, true); };
  }, [open]);
  return (
    <div className="md-menu" ref={ref}>
      <button type="button" className={`md-btn md-btn-text ${className} ${open ? 'md-btn-on' : ''}`} title={title} aria-label={title} aria-haspopup="menu" aria-expanded={open}
        onMouseDown={(e) => { e.preventDefault(); setOpen(o => !o); }}>
        {icon && <Ico name={icon} size={17} />}
        <span>{label}</span>
        <Ico name="chevron" size={13} />
      </button>
      {open && <div className="md-menu-pop" role="menu" onMouseDown={(e) => e.preventDefault()}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

function MenuItem({ viewRef, close, icon, text, hint, on, action, className = '' }) {
  return (
    <button type="button" role="menuitem" className={`md-menu-item ${on ? 'md-menu-item-on' : ''} ${className}`}
      onMouseDown={(e) => {
        e.preventDefault();
        close();
        const view = viewRef.current;
        if (!view) return;
        closeCompletion(view);
        action(view);
      }}>
      {icon && <span className="md-menu-ico"><Ico name={icon} size={17} /></span>}
      <span className="md-menu-text">{text}</span>
      {hint && <span className="md-menu-hint">{hint}</span>}
    </button>
  );
}

const MODE_KEY = 'upersite_note_mode';
// Una nota vuota si apre sempre in modifica; per le altre vale l'ultima scelta (lettura o modifica)
function initialMode(value) {
  try {
    if (value && String(value).trim() && localStorage.getItem(MODE_KEY) === 'read') return 'read';
  } catch { /* storage non disponibile */ }
  return 'edit';
}

function findActiveHeading(list, head) {
  let idx = -1;
  for (let i = 0; i < list.length; i++) { if (list[i].from <= head) idx = i; else break; }
  return idx;
}

export default function MarkdownEditor({ value, onChange, onDirtyChange, onInternalLinkClick, allFiles, allNotes }) {
  const hostRef = useRef(null);
  const viewRef = useRef(null);
  const imageInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const initialRef = useRef('');
  const dirtyRef = useRef(false);
  const lastEmittedRef = useRef(null);
  const recentEmittedRef = useRef([]); // ultimi testi inviati al genitore: il loro "eco" in ritardo non deve riscrivere l'editor
  const metaTimerRef = useRef(null);
  const activeRef = useRef(NO_FORMAT);

  const onChangeRef = useRef(onChange);
  const onDirtyRef = useRef(onDirtyChange);
  const onLinkRef = useRef(onInternalLinkClick);
  const notesRef = useRef(allNotes);
  const filesRef = useRef(allFiles);
  onChangeRef.current = onChange;
  onDirtyRef.current = onDirtyChange;
  onLinkRef.current = onInternalLinkClick;
  notesRef.current = allNotes;
  filesRef.current = allFiles;

  const [headings, setHeadings] = useState([]);
  const [activeHeading, setActiveHeading] = useState(-1);
  const [mode, setMode] = useState(() => initialMode(value));
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const roCompRef = useRef(null);
  const headingsRef = useRef([]);
  const [stats, setStats] = useState({ words: 0, chars: 0 });
  const [active, setActive] = useState(NO_FORMAT);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [message, setMessage] = useState('');
  const [linkCard, setLinkCard] = useState(null);
  const linkTimerRef = useRef(null);
  const linkFullRef = useRef(false);
  const closeLinkCard = useCallback(() => { clearTimeout(linkTimerRef.current); linkFullRef.current = false; setLinkCard(null); }, []);
  const openLinkFull = useCallback(() => { clearTimeout(linkTimerRef.current); linkFullRef.current = true; }, []);
  const keepLinkCard = useCallback(() => clearTimeout(linkTimerRef.current), []);
  const leaveLinkCard = useCallback(() => {
    clearTimeout(linkTimerRef.current);
    if (!linkFullRef.current) linkTimerRef.current = setTimeout(() => setLinkCard(null), 260);
  }, []);
  useEffect(() => () => clearTimeout(linkTimerRef.current), []);

  // ── AI ──
  const [aiOpen, setAiOpen] = useState(false);
  const [aiTarget, setAiTarget] = useState(null); // { text, from, to, whole }
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiTruncated, setAiTruncated] = useState(false);
  const [aiLastTool, setAiLastTool] = useState(null);
  const [aiLang, setAiLang] = useState('inglese');
  const [aiCopied, setAiCopied] = useState(false);
  const aiAbortRef = useRef(null);

  const flash = useCallback((text) => {
    setMessage(text);
    setTimeout(() => setMessage(m => (m === text ? '' : m)), 4000);
  }, []);

  // Indice dei titoli e conteggio parole: aggiornati poco dopo l'ultimo tasto
  const scheduleMeta = useCallback((doc) => {
    clearTimeout(metaTimerRef.current);
    metaTimerRef.current = setTimeout(() => {
      const hs = extractHeadings(doc);
      headingsRef.current = hs;
      setHeadings(hs);
      if (viewRef.current) setActiveHeading(findActiveHeading(hs, viewRef.current.state.selection.main.head));
      const words = (doc.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
      setStats({ words, chars: doc.length });
    }, 150);
  }, []);

  const openAIRef = useRef(null);

  // ── Creazione dell'editor (una sola volta) ──
  useEffect(() => {
    const startDoc = toMarkdown(value || '');
    initialRef.current = startDoc;
    lastEmittedRef.current = startDoc;

    let touching = false;
    const showLinkCard = (el, pos = null) => {
      const { top, bottom, left } = el.getClientRects()[0] || el.getBoundingClientRect();
      const href = el.getAttribute('data-href');
      setLinkCard(card => (card?.href === href && card.rect.top === top && card.rect.left === left ? card : { href, rect: { top, bottom, left }, pos }));
    };
    const webLink = (target) => {
      const el = target?.closest?.('.cm-md-link[data-href]');
      return el && /^https?:\/\/[^/\s]+\.[^/\s]/i.test(el.getAttribute('data-href')) ? el : null;
    };

    const openLink = (el, event) => {
      const type = el.getAttribute('data-crm-type');
      if (type) {
        const id = el.getAttribute('data-crm-id');
        if (type === 'ospath') { openOsPath(id); return true; }
        onLinkRef.current?.(id, type === 'folder' ? 'folder-nav' : type);
        return true;
      }
      if (touching && webLink(el)) {
        const pos = view.posAtDOM(el);
        const { head } = view.state.selection.main;
        if (modeRef.current === 'edit' && view.hasFocus && head > pos && head < pos + el.textContent.length) return false;
        showLinkCard(el, modeRef.current === 'edit' ? pos + el.textContent.length : null);
        return true;
      }
      // I link esterni si aprono con Cmd/Ctrl + clic (il clic semplice serve a modificarli); in lettura basta il clic
      if (!(event.metaKey || event.ctrlKey || modeRef.current === 'read')) return false;
      const href = el.getAttribute('data-href');
      if (href && /^(https?:|mailto:|tel:)/i.test(href)) { window.open(href, '_blank', 'noopener,noreferrer'); return true; }
      return false;
    };

    // Il menu dei comandi si apre con / oppure con \ (comodo sulle tastiere dove / è scomodo)
    const slashSource = (context) => {
      const m = context.matchBefore(/(?:^|\s)[/\\][\wàèéìòù]*/);
      if (!m) return null;
      const from = m.from + Math.max(m.text.lastIndexOf('/'), m.text.lastIndexOf('\\'));
      const query = m.text.slice(from - m.from + 1).toLowerCase();
      // chi inizia con quello che hai scritto viene prima; poi chi lo contiene in una parola; poi il resto
      const rank = (cmd) => {
        const words = `${cmd.id} ${cmd.alias} ${cmd.label}`.toLowerCase().split(/\s+/);
        if (cmd.id.startsWith(query) || cmd.label.toLowerCase().startsWith(query)) return 0;
        if (words.some(w => w.startsWith(query))) return 1;
        return `${cmd.id} ${cmd.alias} ${cmd.label}`.toLowerCase().includes(query) ? 2 : 3;
      };
      const found = (query ? SLASH_COMMANDS.map((cmd, i) => ({ cmd, i, r: rank(cmd) })).filter(x => x.r < 3).sort((x, y) => x.r - y.r || x.i - y.i).map(x => x.cmd) : SLASH_COMMANDS);
      if (!found.length) return null;
      return {
        from,
        filter: false, // filtriamo noi: così funziona uguale con / e con \\ e l'ordine resta quello della lista
        options: found.map(cmd => ({
          label: cmd.label,
          displayLabel: cmd.label,
          type: cmd.icon,
          apply: (view, _completion, f, t) => {
            view.dispatch({ changes: { from: f, to: t, insert: '' } });
            cmd.run(view);
          },
        })),
      };
    };

    const linkSource = (context) => {
      const m = context.matchBefore(/\[\[[^\]\n]*/);
      if (!m) return null;
      const query = m.text.slice(2).trim().toLowerCase();
      const notes = (notesRef.current || []).map(n => ({ type: 'note', id: n.id, title: noteTitle(n.text, 60) || 'Nota senza titolo' }));
      const files = (filesRef.current || []).filter(f => f && f.id && f.name).map(f => ({ type: 'file', id: f.id, title: f.name }));
      const options = [...notes, ...files]
        .filter(x => !query || x.title.toLowerCase().includes(query))
        .slice(0, 40)
        .map(x => ({
          label: x.title,
          type: x.type === 'note' ? '📝' : '📎',
          apply: (view, _completion, f, t) => {
            const link = internalLink(x.type, x.id, x.title);
            view.dispatch({ changes: { from: f, to: t, insert: link }, selection: { anchor: f + link.length } });
          },
        }));
      return { from: m.from, filter: false, options };
    };

    const emit = (view) => {
      const doc = view.state.doc.toString();
      lastEmittedRef.current = doc;
      recentEmittedRef.current = [...recentEmittedRef.current.slice(-30), doc];
      onChangeRef.current?.(doc);
      const dirty = doc !== initialRef.current;
      if (dirty !== dirtyRef.current) {
        dirtyRef.current = dirty;
        onDirtyRef.current?.(dirty);
      }
      scheduleMeta(doc);
    };

    const refreshActive = (state) => {
      setActiveHeading(findActiveHeading(headingsRef.current, state.selection.main.head));
      const next = getActive(state);
      if (JSON.stringify(next) !== JSON.stringify(activeRef.current)) {
        activeRef.current = next;
        setActive(next);
      }
    };

    roCompRef.current = new Compartment();
    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: startDoc,
        extensions: [
          roCompRef.current.of(EditorState.readOnly.of(modeRef.current === 'read')),
          history(),
          Prec.high(keymap.of(numberedListKeys)),
          steadyTyping,
          markdown({ base: markdownLanguage, extensions: [HighlightExtension] }),
          livePreview,
          tablePreview,
          trackFocus,
          editorTheme,
          drawSelection(),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ spellcheck: 'true', autocorrect: 'on', 'aria-label': 'Testo della nota' }),
          placeholder('Scrivi in Markdown… ( / o \\ per i comandi, [[ per collegare una nota )'),
          autocompletion({
            override: [slashSource, linkSource],
            icons: false,
            activateOnTyping: true,
            addToOptions: [{
              position: 20,
              render: (completion) => {
                const span = document.createElement('span');
                span.className = 'cm-md-opt-icon';
                span.textContent = completion.type || '';
                return span;
              },
            }],
          }),
          selectionToolbar(() => ({ openAI: () => openAIRef.current?.() })),
          Prec.high(keymap.of([
            { key: 'Mod-b', run: v => { if (v.state.readOnly) return false; toggleWrap(v, '**'); return true; } },
            { key: 'Mod-i', run: v => { if (v.state.readOnly) return false; toggleWrap(v, '*'); return true; } },
            { key: 'Mod-u', run: v => { if (v.state.readOnly) return false; toggleWrap(v, '<u>', '</u>'); return true; } },
            { key: 'Mod-Shift-x', run: v => { if (v.state.readOnly) return false; toggleWrap(v, '~~'); return true; } },
            { key: 'Mod-Shift-h', run: v => { if (v.state.readOnly) return false; toggleWrap(v, '=='); return true; } },
            { key: 'Mod-e', run: v => { if (v.state.readOnly) return false; toggleWrap(v, '`'); return true; } },
            { key: 'Mod-k', run: v => { if (v.state.readOnly) return false; insertLink(v); return true; } },
            { key: 'Mod-Shift-a', run: v => { if (v.state.readOnly) return false; openAIRef.current?.(); return true; } },
          ])),
          keymap.of([...completionKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
          EditorView.updateListener.of(update => {
            if (update.docChanged) { emit(update.view); closeLinkCard(); }
            if (update.docChanged || update.selectionSet) refreshActive(update.state);
          }),
          // Esc chiude solo il menu dei comandi: non deve arrivare alla finestra della nota (che chiederebbe di uscire)
          Prec.highest(EditorView.domEventHandlers({
            keydown(event, v) {
              if (event.key === 'Escape' && completionStatus(v.state) === 'active') event.stopPropagation();
              return false;
            },
          })),
          EditorView.domEventObservers({
            pointerdown(event) { touching = event.pointerType === 'touch'; if (!touching) clearTimeout(linkTimerRef.current); },
            pointerover(event) {
              const el = event.pointerType === 'mouse' && !event.buttons ? webLink(event.target) : null;
              if (!el) return;
              clearTimeout(linkTimerRef.current);
              linkTimerRef.current = setTimeout(() => { if (el.isConnected) showLinkCard(el); }, 400);
            },
            pointerout(event) {
              const el = event.pointerType === 'mouse' ? webLink(event.target) : null;
              if (el && !el.contains(event.relatedTarget)) leaveLinkCard();
            },
            scroll() { if (!linkFullRef.current) closeLinkCard(); },
          }),
          EditorView.domEventHandlers({
            mousedown(event) {
              const el = event.target.closest?.('.cm-md-link');
              if (el && event.button === 0 && openLink(el, event)) { event.preventDefault(); return true; }
              return false;
            },
            paste(event, v) {
              if (v.state.readOnly) return false;
              const data = event.clipboardData;
              if (!data) return false;
              const imageFile = Array.from(data.files || []).find(f => f.type.startsWith('image/'));
              if (imageFile) {
                event.preventDefault();
                insertImageFile(v, imageFile);
                return true;
              }
              const html = data.getData('text/html');
              const plain = data.getData('text/plain');
              // Un indirizzo incollato sul testo selezionato lo trasforma in link
              const sel = v.state.selection.main;
              if (!sel.empty && /^https?:\/\/\S+$/.test(plain.trim())) {
                event.preventDefault();
                const label = v.state.sliceDoc(sel.from, sel.to);
                insertAtCursor(v, `[${label}](${plain.trim()})`);
                return true;
              }
              // Testo copiato da una pagina web o da Word: si converte in Markdown
              if (html && html.length < 500000 && looksLikeHtml(html) && !/^\s*(#{1,6}\s|[-*]\s|\d+\.\s)/m.test(plain)) {
                event.preventDefault();
                const md = htmlToMarkdown(html).trim();
                if (md) insertAtCursor(v, md);
                return true;
              }
              return false;
            },
            drop(event, v) {
              if (v.state.readOnly) return false;
              const imageFile = Array.from(event.dataTransfer?.files || []).find(f => f.type.startsWith('image/'));
              if (!imageFile) return false;
              event.preventDefault();
              insertImageFile(v, imageFile);
              return true;
            },
          }),
        ],
      }),
    });
    viewRef.current = view;
    scheduleMeta(startDoc);

    return () => {
      clearTimeout(metaTimerRef.current);
      aiAbortRef.current?.abort();
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Il valore cambia dall'esterno (altra nota, campo svuotato dopo il salvataggio): si ricarica
  useEffect(() => {
    const view = viewRef.current;
    if (!view || value === undefined || value === null) return;
    const incoming = toMarkdown(value);
    if (incoming === view.state.doc.toString()) return;
    if (recentEmittedRef.current.includes(incoming)) return;
    recentEmittedRef.current = [];
    initialRef.current = incoming;
    lastEmittedRef.current = incoming;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: incoming } });
    if (dirtyRef.current) {
      dirtyRef.current = false;
      onDirtyRef.current?.(false);
    }
    scheduleMeta(incoming);
  }, [value, scheduleMeta]);

  // Lettura / modifica
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !roCompRef.current) return;
    view.dispatch({ effects: roCompRef.current.reconfigure(EditorState.readOnly.of(mode === 'read')) });
    if (mode === 'read') closeCompletion(view);
  }, [mode]);

  // Schermo intero: Esc per uscire
  useEffect(() => {
    if (!isFullScreen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) setIsFullScreen(false); };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = previous; };
  }, [isFullScreen]);

  // ── Immagini e file ──
  async function insertImageFile(view, file) {
    try {
      const dataUrl = await imageFileToDataUrl(file);
      insertBlock(view, `![Immagine](${dataUrl})`);
    } catch (err) {
      flash(err.message);
    }
  }

  const handleImageInput = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file && viewRef.current) insertImageFile(viewRef.current, file);
  };

  const handleFileImport = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const view = viewRef.current;
    if (!file || !view) return;
    if (file.size > 5 * 1024 * 1024) { flash('File troppo grande (max 5MB).'); return; }
    const text = await file.text();
    const name = file.name.toLowerCase();
    let md = text;
    if (/\.html?$/.test(name)) md = htmlToMarkdown(text);
    else if (/\.csv$/.test(name)) md = csvToMarkdownTable(text);
    insertAtCursor(view, md.trim() + '\n');
  };

  async function openOsPath(path) {
    if (!path) return;
    const copyPath = () => navigator.clipboard?.writeText(path).catch(() => {});
    const cleanPath = path.replace(/[. ]+$/, '');
    if (BLOCKED_OPEN_EXTENSIONS.test(cleanPath)) {
      copyPath();
      alert('Per sicurezza i file eseguibili non si aprono da una nota. Il percorso è stato copiato negli appunti.');
      return;
    }
    if (!window.electronAPI) {
      copyPath();
      alert("Apertura cartelle disponibile solo nell'app desktop. Il percorso è stato copiato negli appunti.");
      return;
    }
    if (/\.[a-z0-9-]{1,20}$/i.test(cleanPath) && !window.confirm(`Aprire questo file?\n\n${path}`)) return;
    try {
      await window.electronAPI.openPath(path);
    } catch (err) {
      copyPath();
      alert('Errore: ' + err.message + '. Percorso copiato.');
    }
  }

  // ── AI ──
  const resetAI = () => {
    setAiResult('');
    setAiError('');
    setAiTruncated(false);
    setAiLastTool(null);
    setAiCopied(false);
  };

  const cancelAI = () => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setAiLoading(false);
  };

  const closeAI = () => {
    cancelAI();
    resetAI();
    setAiOpen(false);
    setAiTarget(null);
    viewRef.current?.focus();
  };

  // Sul testo selezionato, oppure su tutta la nota se non c'è selezione
  const openAI = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    const r = view.state.selection.main;
    const whole = r.empty;
    const from = whole ? 0 : r.from;
    const to = whole ? view.state.doc.length : r.to;
    const text = view.state.sliceDoc(from, to).trim();
    if (!text) { flash('Scrivi o seleziona del testo prima di usare l\'AI.'); return; }
    cancelAI();
    resetAI();
    setAiTarget({ text, from, to, whole });
    setAiOpen(true);
  }, [flash]);

  openAIRef.current = openAI;
  openImagePickerRef.current = () => imageInputRef.current?.click();
  openFilePickerRef.current = () => fileInputRef.current?.click();

  const runAITool = async (tool) => {
    if (!aiTarget) return;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    const options = { signal: controller.signal };
    setAiLoading(true);
    resetAI();
    setAiLastTool(tool);
    try {
      const text = aiTarget.text;
      let response;
      switch (tool) {
        case 'rewrite': response = await aiTextService.rewrite(text, options); break;
        case 'summarize': response = await aiTextService.summarize(text, options); break;
        case 'improve': response = await aiTextService.improve(text, options); break;
        case 'expand': response = await aiTextService.expand(text, options); break;
        case 'translate': response = await aiTextService.translate(text, aiLang, options); break;
        case 'ideas': response = await aiTextService.generateIdeas(text, options); break;
        case 'grammar': response = await aiTextService.fixGrammar(text, options); break;
        default: throw new Error('Strumento non riconosciuto');
      }
      if (controller.signal.aborted) return;
      setAiResult(response.text);
      setAiTruncated(response.truncated);
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error('AI Error:', error);
      setAiError(error.message || 'Errore imprevisto del servizio AI.');
    } finally {
      if (aiAbortRef.current === controller) {
        aiAbortRef.current = null;
        setAiLoading(false);
      }
    }
  };

  // replace: sostituisce il testo elaborato; below: lo aggiunge dopo
  const applyAI = (mode) => {
    const view = viewRef.current;
    if (!view || !aiResult || !aiTarget) return;
    const len = view.state.doc.length;
    const from = Math.min(aiTarget.from, len);
    const to = Math.min(aiTarget.to, len);
    if (mode === 'replace') {
      view.dispatch({ changes: { from, to, insert: aiResult }, selection: { anchor: from + aiResult.length } });
    } else {
      const lineEnd = view.state.doc.lineAt(to).to;
      const insert = `\n\n${aiResult}\n`;
      view.dispatch({ changes: { from: lineEnd, insert }, selection: { anchor: lineEnd + insert.length } });
    }
    closeAI();
  };

  const copyAI = async () => {
    try {
      await navigator.clipboard.writeText(aiResult);
      setAiCopied(true);
      setTimeout(() => setAiCopied(false), 1500);
    } catch { /* appunti non disponibili */ }
  };

  const aiPreferBelow = aiLastTool === 'summarize' || aiLastTool === 'ideas' || (aiTarget?.whole && aiLastTool !== 'rewrite' && aiLastTool !== 'improve' && aiLastTool !== 'grammar' && aiLastTool !== 'translate');

  // ── Lettura / modifica ──
  const switchMode = (next) => {
    if (next === modeRef.current) return;
    try { localStorage.setItem(MODE_KEY, next); } catch { /* storage non disponibile */ }
    if (next === 'read') {
      cancelAI();
      setAiOpen(false);
      viewRef.current?.contentDOM.blur();
    }
    setMode(next);
    if (next === 'edit') requestAnimationFrame(() => viewRef.current?.focus());
  };

  // ── Indice dei titoli ──
  const goToHeading = (h) => {
    const view = viewRef.current;
    if (!view) return;
    const pos = Math.min(h.from, view.state.doc.length);
    const scroller = view.scrollDOM;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const targetTop = () => {
      const docOffset = view.documentTop - scroller.getBoundingClientRect().top + scroller.scrollTop;
      return Math.max(0, Math.round(docOffset + view.lineBlockAt(pos).top - 28));
    };
    view.dispatch({ selection: { anchor: pos } });
    view.focus();
    scroller.scrollTo({ top: targetTop(), behavior: reduce ? 'auto' : 'smooth' });
    // Per note lunghe le altezze delle righe lontane sono stimate: a scorrimento finito si corregge
    setTimeout(() => {
      if (!viewRef.current) return;
      const fix = targetTop();
      if (Math.abs(fix - scroller.scrollTop) > 6) scroller.scrollTo({ top: fix, behavior: reduce ? 'auto' : 'smooth' });
      const node = view.domAtPos(pos).node;
      const line = (node.nodeType === 3 ? node.parentElement : node)?.closest?.('.cm-line');
      if (line) { line.classList.add('md-flash'); setTimeout(() => line.classList.remove('md-flash'), 1400); }
    }, reduce ? 0 : 520);
  };

  const aiChoice = getAIChoice('editor');

  return (
    <div className={`md-editor ${isFullScreen ? 'md-fullscreen' : ''} ${mode === 'read' ? 'md-reading' : ''}`}>
      <div className="md-toolbar" role="toolbar" aria-label="Formattazione nota">
        <div className="md-tb-inner">
          <div className="md-seg" role="group" aria-label="Modalità">
            <button type="button" className={mode === 'edit' ? 'on' : ''} aria-pressed={mode === 'edit'} title="Modifica la nota" onMouseDown={(e) => { e.preventDefault(); switchMode('edit'); }}>
              <Ico name="pen" size={14} /> Modifica
            </button>
            <button type="button" className={mode === 'read' ? 'on' : ''} aria-pressed={mode === 'read'} title="Lettura: testo pulito, senza modifiche accidentali" onMouseDown={(e) => { e.preventDefault(); switchMode('read'); }}>
              <Ico name="eye" size={14} /> Lettura
            </button>
          </div>
          {mode === 'edit' && (<>
          <div className="md-grp">
            <Btn viewRef={viewRef} icon="undo" title="Annulla (Ctrl/Cmd+Z)" action={v => { undo(v); v.focus(); }} />
            <Btn viewRef={viewRef} icon="redo" title="Ripeti (Ctrl/Cmd+Maiusc+Z)" action={v => { redo(v); v.focus(); }} />
          </div>

          <div className="md-grp">
            <MenuButton label={active.heading ? `Titolo ${Math.min(active.heading, 6)}` : 'Testo'} title="Stile del paragrafo: testo o titolo" className="md-btn-style">
              {(close) => (
                <>
                  <MenuItem viewRef={viewRef} close={close} text="Testo normale" on={!active.heading} action={v => setHeading(v, 0)} />
                  <MenuItem viewRef={viewRef} close={close} text="Titolo 1" className="md-mi-h1" on={active.heading === 1} action={v => setHeading(v, 1)} />
                  <MenuItem viewRef={viewRef} close={close} text="Titolo 2" className="md-mi-h2" on={active.heading === 2} action={v => setHeading(v, 2)} />
                  <MenuItem viewRef={viewRef} close={close} text="Titolo 3" className="md-mi-h3" on={active.heading === 3} action={v => setHeading(v, 3)} />
                </>
              )}
            </MenuButton>
          </div>

          <div className="md-grp">
            <Btn viewRef={viewRef} icon="bold" title="Grassetto (Ctrl/Cmd+B)" on={active.bold} action={v => toggleWrap(v, '**')} />
            <Btn viewRef={viewRef} icon="italic" title="Corsivo (Ctrl/Cmd+I)" on={active.italic} action={v => toggleWrap(v, '*')} />
            <Btn viewRef={viewRef} icon="underline" title="Sottolineato (Ctrl/Cmd+U)" on={active.underline} action={v => toggleWrap(v, '<u>', '</u>')} />
            <Btn viewRef={viewRef} icon="strike" title="Barrato (Ctrl/Cmd+Maiusc+X)" on={active.strike} action={v => toggleWrap(v, '~~')} />
            <Btn viewRef={viewRef} icon="mark" title="Evidenzia (Ctrl/Cmd+Maiusc+H)" on={active.mark} action={v => toggleWrap(v, '==')} />
            <Btn viewRef={viewRef} icon="code" title="Codice in linea (Ctrl/Cmd+E)" on={active.code} action={v => toggleWrap(v, '`')} />
          </div>

          <div className="md-grp">
            <Btn viewRef={viewRef} icon="list" title="Lista puntata" on={active.bullet} action={v => toggleLinePrefix(v, '- ', /^\s*[-*+]\s(?!\[)/)} />
            <Btn viewRef={viewRef} icon="ordered" title="Lista numerata" on={active.ordered} action={v => toggleLinePrefix(v, '1. ', /^\s*\d+\.\s/)} />
            <Btn viewRef={viewRef} icon="task" title="Checklist" on={active.task} action={v => toggleLinePrefix(v, '- [ ] ', /^\s*[-*+]\s\[[ xX]\]\s/)} />
            <Btn viewRef={viewRef} icon="quote" title="Citazione" on={active.quote} action={v => toggleLinePrefix(v, '> ', /^\s*>\s?/)} />
          </div>

          <div className="md-grp">
            <MenuButton icon="plus" label="Inserisci" title="Inserisci una tabella, un blocco di codice, un'immagine, un link…">
              {(close) => (
                <>
                  <MenuItem viewRef={viewRef} close={close} icon="table" text="Tabella" action={v => insertTable(v)} />
                  <MenuItem viewRef={viewRef} close={close} icon="codeblock" text="Blocco di codice" action={v => insertCodeBlock(v)} />
                  <MenuItem viewRef={viewRef} close={close} icon="image" text="Immagine" action={() => imageInputRef.current?.click()} />
                  <MenuItem viewRef={viewRef} close={close} icon="link" text="Link esterno" hint="Ctrl/Cmd+K" action={v => insertLink(v)} />
                  <MenuItem viewRef={viewRef} close={close} icon="note" text="Collega nota o file" hint="[[" action={v => { insertAtCursor(v, '[['); startCompletion(v); }} />
                  <MenuItem viewRef={viewRef} close={close} icon="rule" text="Linea di separazione" action={v => insertRule(v)} />
                  <MenuItem viewRef={viewRef} close={close} icon="upload" text="Importa un file…" hint=".md .html .csv" action={() => fileInputRef.current?.click()} />
                </>
              )}
            </MenuButton>
          </div>

          <button type="button" className="md-btn md-btn-ai" title="Strumenti AI sul testo selezionato, o su tutta la nota (Ctrl/Cmd+Maiusc+A)" onMouseDown={(e) => { e.preventDefault(); openAI(); }}>
            <Ico name="sparkles" size={16} /> <span>AI</span>
          </button>
          </>)}
        </div>

        <button type="button" className="md-btn md-tb-corner" title={isFullScreen ? 'Esci dallo schermo intero (Esc)' : 'Schermo intero'} aria-label="Schermo intero" onMouseDown={(e) => { e.preventDefault(); setIsFullScreen(f => !f); }}>
          <Ico name={isFullScreen ? 'minimize' : 'maximize'} size={17} />
        </button>
        <input ref={imageInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleImageInput} />
        <input ref={fileInputRef} type="file" accept=".txt,.md,.markdown,.html,.htm,.csv" style={{ display: 'none' }} onChange={handleFileImport} />
      </div>

      <div className="md-body">
        <div ref={hostRef} className="md-host" />

        {headings.length > 1 && (
          <div className="md-index">
            <div className="md-index-pills">
              {headings.map((h, i) => <span key={`${h.from}-${i}`} className={`md-pill md-pill-${Math.min(h.level, 3)} ${i === activeHeading ? 'md-pill-on' : ''}`} />)}
            </div>
            <div className="md-index-panel">
              <div className="md-index-card">
                <div className="md-index-title">Indice</div>
                {headings.map((h, i) => (
                  <button key={`${h.from}-${i}`} type="button" style={{ '--i': i }} className={`md-index-item md-index-l${Math.min(h.level, 3)} ${i === activeHeading ? 'md-index-item-on' : ''}`} onClick={() => goToHeading(h)} title={h.text}>
                    {h.text}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {message && <div className="md-message">{message}</div>}

      {linkCard && (
        <LinkPreview key={linkCard.href} link={linkCard} onClose={closeLinkCard} onEnter={keepLinkCard} onLeave={leaveLinkCard} onFull={openLinkFull}
          onEdit={linkCard.pos === null ? undefined : () => {
            const view = viewRef.current;
            closeLinkCard();
            view.dispatch({ selection: { anchor: linkCard.pos } });
            view.focus();
          }} />
      )}

      {aiOpen && mode === 'edit' && (
        <div className="md-ai" role="region" aria-label="Assistente AI">
          <div className="md-ai-head">
            <span className="md-ai-badge"><Ico name="sparkles" size={13} /></span>
            <strong>AI</strong>
            <span className="md-ai-scope" title={aiTarget?.text}>{aiTarget?.whole ? 'tutta la nota' : 'testo selezionato'}</span>
            <span className="md-ai-model" title={`${describeChoice(aiChoice)} · ${isLocalChoice(aiChoice) ? 'locale' : 'cloud'}`}>
              <span className={`md-ai-dot ${isLocalChoice(aiChoice) ? 'md-ai-dot-local' : ''}`} />
              <span>{describeChoice(aiChoice)}</span>
            </span>
            <button type="button" className="md-btn md-ai-close" onClick={closeAI} title="Chiudi" aria-label="Chiudi"><Ico name="close" size={14} /></button>
          </div>
          <div className="md-ai-tools">
            {AI_TOOLS.map(t => (
              <button key={t.id} type="button" title={t.title || t.label} className={`md-ai-tool ${aiLastTool === t.id && (aiLoading || aiResult) ? 'md-ai-tool-on' : ''}`} disabled={aiLoading} onClick={() => runAITool(t.id)}>
                <Ico name={t.icon} size={14} /> {t.label}
              </button>
            ))}
            <span className="md-ai-translate">
              <Ico name="globe" size={14} />
              <select value={aiLang} onChange={e => setAiLang(e.target.value)} disabled={aiLoading} aria-label="Lingua di destinazione">
                {AI_LANGUAGES.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
              <button type="button" className="md-ai-tool md-ai-go" disabled={aiLoading} onClick={() => runAITool('translate')}>Traduci</button>
            </span>
          </div>
          {aiLoading && (
            <div className="md-ai-status">
              <span className="md-ai-spin" /> <span>Elaborazione in corso…</span>
              <button type="button" className="md-ai-tool" onClick={cancelAI}>Annulla</button>
              <span className="md-ai-bar" />
            </div>
          )}
          {aiError && <div className="md-ai-error">{aiError}</div>}
          {aiResult && (
            <div className="md-ai-resultbox">
              <pre className="md-ai-result">{aiResult}</pre>
              {aiTruncated && <div className="md-ai-error">La risposta è stata troncata dal servizio AI.</div>}
              <div className="md-ai-actions">
                <button type="button" className={`md-ai-tool ${aiPreferBelow ? '' : 'md-ai-primary'}`} onClick={() => applyAI('replace')}><Ico name="replace" size={14} /> Sostituisci</button>
                <button type="button" className={`md-ai-tool ${aiPreferBelow ? 'md-ai-primary' : ''}`} onClick={() => applyAI('below')}><Ico name="below" size={14} /> Aggiungi sotto</button>
                <button type="button" className="md-ai-tool" onClick={copyAI}><Ico name={aiCopied ? 'check' : 'copy'} size={14} /> {aiCopied ? 'Copiato' : 'Copia'}</button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="md-status">
        <span>{stats.words} {stats.words === 1 ? 'parola' : 'parole'} · {stats.chars} caratteri</span>
        <span className="md-status-hint">{mode === 'read' ? 'Modalità lettura · i link si aprono con un clic' : '/ o \\ comandi · [[ collega una nota · testo selezionato per formattare'}</span>
      </div>

      <style>{`
        .md-editor { position: relative; display: flex; flex-direction: column; border: 2px solid var(--border); border-radius: var(--radius-md); background: var(--bg-card); transition: border-color var(--duration-fast); min-width: 0; }
        .md-editor:focus-within { border-color: var(--primary-light); }
        .md-fullscreen { position: fixed; inset: 0; z-index: 3000; border-radius: 0; border: none; background: var(--bg-card); }

        .md-toolbar { position: relative; display: flex; justify-content: center; padding: 8px 46px; border-bottom: 1px solid var(--border-light); background: var(--bg-input); border-radius: calc(var(--radius-md) - 2px) calc(var(--radius-md) - 2px) 0 0; }
        .md-tb-inner { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px; }
        .md-grp { display: inline-flex; align-items: center; gap: 1px; padding: 2px; background: var(--bg-card); border: 1px solid var(--border-light); border-radius: 10px; }
        .md-btn { min-width: 30px; height: 30px; padding: 0 7px; border: none; border-radius: 8px; background: transparent; color: var(--text-secondary); font-family: var(--font); font-size: 0.82rem; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; transition: background var(--duration-fast), color var(--duration-fast); }
        .md-btn:hover { background: var(--bg-hover); color: var(--text-primary); }
        .md-btn-on { background: var(--primary-ghost); color: var(--primary); }
        .md-btn-text { padding: 0 8px 0 10px; }
        .md-btn-style { min-width: 92px; justify-content: space-between; }
        .md-btn-ai { height: 34px; padding: 0 14px; border-radius: 10px; background: var(--primary-ghost); color: var(--primary); font-weight: 700; }
        .md-btn-ai:hover { background: var(--primary); color: #fff; }
        .md-tb-corner { position: absolute; right: 8px; top: 8px; height: 34px; min-width: 34px; }
        .md-menu { position: relative; display: inline-flex; }
        .md-menu-pop { position: absolute; top: calc(100% + 6px); left: 0; z-index: 20; min-width: 250px; padding: 6px; background: var(--bg-card); border: 1px solid var(--border); border-radius: 12px; box-shadow: var(--shadow-lg); display: flex; flex-direction: column; gap: 1px; }
        .md-menu-item { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 10px; border: none; border-radius: 8px; background: transparent; color: var(--text-primary); font-family: var(--font); font-size: 0.88rem; text-align: left; cursor: pointer; }
        .md-menu-item:hover { background: var(--primary-ghost); color: var(--primary); }
        .md-menu-item-on { background: var(--bg-hover); font-weight: 700; }
        .md-menu-ico { display: inline-flex; color: var(--text-tertiary); }
        .md-menu-item:hover .md-menu-ico { color: var(--primary); }
        .md-menu-text { flex: 1; white-space: nowrap; }
        .md-menu-hint { font-size: 0.72rem; color: var(--text-tertiary); }
        .md-mi-h1 { font-size: 1.25rem; font-weight: 800; } .md-mi-h2 { font-size: 1.08rem; font-weight: 700; } .md-mi-h3 { font-size: 0.95rem; font-weight: 700; }

        .md-body { position: relative; display: flex; flex: 1; min-height: 0; }
        .md-host { flex: 1; min-width: 0; display: flex; flex-direction: column; }
        .md-host .cm-editor { flex: 1; min-height: 300px; max-height: 70vh; background: transparent; color: var(--text-primary); font-family: var(--font); font-size: 0.97rem; }
        .md-fullscreen .md-body { overflow: hidden; }
        .md-fullscreen .md-host { height: 100%; }
        .md-fullscreen .md-host .cm-editor { max-height: none; height: 100%; }
        .md-host .cm-editor.cm-focused { outline: none; }
        .md-host .cm-scroller { font-family: inherit; line-height: 1.7; overflow: auto; padding: 14px 44px 28px 12px; }
        .md-host .cm-content { padding: 0 14px; caret-color: var(--primary); max-width: 860px; margin: 0 auto; min-height: 260px; }
        .md-fullscreen .md-host .cm-content { padding: 0 24px; }
        .md-fullscreen .md-host .cm-scroller { padding-left: 44px; }
        .md-host .cm-line { padding: 1px 2px; }
        .md-host .cm-placeholder { color: var(--text-tertiary); }
        .md-host .cm-cursor { border-left: 2px solid var(--primary); }
        .md-host .cm-selectionBackground, .md-host .cm-focused .cm-selectionBackground { background: var(--primary-ghost) !important; }

        .md-host .cm-md-h { font-weight: 700; line-height: 1.3; letter-spacing: -0.01em; }
        .md-host .cm-md-h1 { font-size: 1.85em; padding-top: 0.55em !important; padding-bottom: 0.1em !important; }
        .md-host .cm-md-h2 { font-size: 1.42em; padding-top: 0.5em !important; }
        .md-host .cm-md-h3 { font-size: 1.2em; padding-top: 0.4em !important; }
        .md-host .cm-md-h4, .md-host .cm-md-h5, .md-host .cm-md-h6 { font-size: 1.05em; padding-top: 0.3em !important; }
        .md-host .cm-line.cm-md-h:first-child { padding-top: 1px !important; }
        .md-host .cm-md-strong { font-weight: 700; }
        .md-host .cm-md-em { font-style: italic; }
        .md-host .cm-md-strike { text-decoration: line-through; opacity: 0.7; }
        .md-host .cm-md-u { text-decoration: underline; text-underline-offset: 2px; }
        .md-host .cm-md-mark, .md-host .cm-md-table .cm-md-mark { background: #fde68a; color: #1f2937; border-radius: 3px; padding: 0 2px; }
        .md-host .cm-md-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.88em; background: var(--bg-hover); border-radius: 5px; padding: 1px 6px; }
        .md-host .cm-md-syntax { color: var(--text-tertiary); font-weight: 400; font-style: normal; }
        .md-host .cm-md-link { color: var(--primary); text-decoration: underline; text-underline-offset: 2px; cursor: text; }
        .md-host .cm-md-internal { font-weight: 600; text-decoration: none; background: var(--primary-ghost); border-radius: 6px; padding: 1px 7px; cursor: pointer; }
        .md-host .cm-md-quote { border-left: 3px solid var(--primary-light); padding-left: 14px !important; margin-left: 2px; color: var(--text-secondary); background: linear-gradient(90deg, var(--primary-ghost), transparent 70%); }

        .md-host .cm-md-codeblock { position: relative; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.87em; line-height: 1.6; background: var(--bg-input); padding: 0 14px !important; border-left: 1px solid var(--border-light); border-right: 1px solid var(--border-light); }
        .md-host .cm-md-code-first { border-top: 1px solid var(--border-light); border-radius: 10px 10px 0 0; padding-top: 6px !important; }
        .md-host .cm-md-code-last { border-bottom: 1px solid var(--border-light); border-radius: 0 0 10px 10px; padding-bottom: 6px !important; }
        .md-host .cm-md-code-first.cm-md-code-last { border-radius: 10px; }
        .md-host .cm-md-code-first[data-lang]::after { content: attr(data-lang); position: absolute; right: 12px; top: 4px; font-size: 0.72rem; color: var(--text-tertiary); font-family: var(--font); }
        .md-host .cm-md-fence-hidden { height: 10px; line-height: 10px; padding-top: 0 !important; padding-bottom: 0 !important; overflow: hidden; }
        .md-host .cm-md-table-line { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.86em; background: var(--bg-input); padding: 0 12px !important; }
        .md-host .cm-md-done { color: var(--text-tertiary); }
        .md-host .cm-md-done .cm-md-checkwrap ~ * { text-decoration: line-through; }

        .md-host .cm-md-bullet, .md-host .cm-md-number, .md-host .cm-md-checkwrap { text-indent: 0; display: inline-block; box-sizing: border-box; }
        .md-host .cm-md-bullet { width: 1.4em; color: var(--primary); font-weight: 700; text-align: center; padding-right: 0.35em; }
        .md-host .cm-md-number { width: 1.7em; color: var(--primary); font-weight: 600; text-align: left; padding-right: 0.35em; font-variant-numeric: tabular-nums; }
        .md-host .cm-md-checkwrap { width: 1.75em; vertical-align: baseline; }
        .md-host .cm-md-check { margin: 0; width: 16px; height: 16px; accent-color: var(--primary); cursor: pointer; vertical-align: -3px; }
        .md-host .cm-md-hr { display: block; height: 0; border-top: 2px solid var(--border); margin: 0.5em 0; }
        .md-host .cm-md-img { display: block; max-width: 100%; max-height: 460px; border-radius: 10px; margin: 8px 0; border: 1px solid var(--border-light); }

        .md-host .cm-md-table-wrap { margin: 10px 0; overflow-x: auto; cursor: text; }
        .md-host .cm-md-table { border-collapse: separate; border-spacing: 0; width: 100%; font-size: 0.92em; border: 1px solid var(--border); border-radius: 10px; overflow: hidden; }
        .md-host .cm-md-table th, .md-host .cm-md-table td { padding: 7px 12px; border-bottom: 1px solid var(--border-light); border-right: 1px solid var(--border-light); vertical-align: top; }
        .md-host .cm-md-table th { background: var(--bg-input); font-weight: 700; }
        .md-host .cm-md-table tr:last-child td { border-bottom: none; }
        .md-host .cm-md-table th:last-child, .md-host .cm-md-table td:last-child { border-right: none; }

        .md-index { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); z-index: 5; display: flex; flex-direction: column; align-items: flex-end; }
        .md-index-pills { cursor: default; display: flex; flex-direction: column; align-items: flex-end; gap: 5px; padding: 8px 6px; background: var(--bg-card); border: 1px solid var(--border-light); border-radius: 12px; }
        .md-pill { height: 3px; border-radius: 2px; background: var(--border); transition: width .2s ease, background .2s ease, transform .2s ease; }
        .md-pill-1 { width: 16px; } .md-pill-2 { width: 11px; } .md-pill-3 { width: 7px; }
        .md-pill-on { background: var(--primary); transform: scaleY(1.5); }
        .md-index:hover .md-pill-1 { width: 20px; } .md-index:hover .md-pill-2 { width: 14px; } .md-index:hover .md-pill-3 { width: 9px; }
        .md-index-panel { position: absolute; right: 100%; top: 50%; transform: translate(10px, -50%) scale(.98); transform-origin: right center; padding-right: 14px; visibility: hidden; opacity: 0; transition: opacity .18s ease .35s, transform .22s cubic-bezier(.2,.8,.2,1) .35s, visibility 0s linear .55s; }
        .md-index:hover .md-index-panel, .md-index:focus-within .md-index-panel { visibility: visible; opacity: 1; transform: translate(0, -50%) scale(1); transition-delay: 0s; }
        .md-index:hover .md-index-item, .md-index:focus-within .md-index-item { animation: mdItemIn .24s cubic-bezier(.2,.8,.2,1) both; animation-delay: calc(var(--i, 0) * 22ms); }
        .md-index-card { width: 260px; max-height: 280px; overflow-y: auto; padding: 12px; background: var(--bg-card); border: 1px solid var(--border); border-radius: 14px; box-shadow: var(--shadow-lg); }
        .md-index-title { font-size: 0.7rem; font-weight: 700; color: var(--text-tertiary); margin-bottom: 6px; text-transform: uppercase; }
        .md-index-item { display: block; width: 100%; text-align: left; border: none; background: transparent; padding: 5px 8px; border-radius: 8px; color: var(--text-primary); font-size: 0.85rem; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .md-index-item:hover { background: var(--primary-ghost); color: var(--primary); }
        .md-index-item { transition: background .14s ease, color .14s ease; }
        .md-index-item-on { color: var(--primary); font-weight: 700; }
        .md-index-l2 { padding-left: 20px; } .md-index-l3 { padding-left: 32px; font-size: 0.8rem; }

        .md-message { padding: 6px 12px; font-size: 0.8rem; color: var(--danger); border-top: 1px solid var(--border-light); }
        .md-status { display: flex; justify-content: space-between; gap: 12px; padding: 5px 12px; font-size: 0.72rem; color: var(--text-tertiary); border-top: 1px solid var(--border-light); }
        .md-status-hint { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

        .md-ai { border-top: 1px solid var(--border-light); padding: 8px 12px 10px; background: var(--bg-input); display: flex; flex-direction: column; gap: 8px; max-height: 34vh; overflow: auto; animation: mdSlideUp .26s cubic-bezier(.2,.8,.2,1); }
        .md-ai-head { display: flex; align-items: center; gap: 8px; min-height: 26px; }
        .md-ai-head strong { font-size: 0.84rem; color: var(--text-primary); }
        .md-ai-badge { width: 22px; height: 22px; border-radius: 7px; background: var(--primary-ghost); color: var(--primary); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .md-ai-scope { font-size: 0.72rem; color: var(--text-secondary); padding: 2px 9px; border-radius: 20px; background: var(--bg-card); border: 1px solid var(--border-light); white-space: nowrap; }
        .md-ai-model { margin-left: auto; min-width: 0; display: inline-flex; align-items: center; gap: 6px; font-size: 0.7rem; color: var(--text-tertiary); }
        .md-ai-model > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 190px; }
        .md-ai-close { min-width: 24px; height: 24px; padding: 0; }
        .md-ai-tools { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .md-ai-tool { display: inline-flex; align-items: center; justify-content: center; gap: 5px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); border-radius: 8px; padding: 4px 10px; font-family: var(--font); font-size: 0.78rem; font-weight: 600; cursor: pointer; white-space: nowrap; transition: transform .14s ease, background .16s ease, border-color .16s ease, color .16s ease, box-shadow .16s ease; }
        .md-ai-tool:hover:not(:disabled) { border-color: var(--primary-light); color: var(--primary); background: var(--primary-ghost); transform: translateY(-1px); }
        .md-ai-tool:active:not(:disabled) { transform: scale(.97); }
        .md-ai-tool:disabled { opacity: 0.5; cursor: default; }
        .md-ai-tool-on { border-color: var(--primary-light); color: var(--primary); background: var(--primary-ghost); }
        .md-ai-primary { background: var(--primary); border-color: var(--primary); color: #fff; }
        .md-ai-primary:hover:not(:disabled) { color: #fff; background: var(--primary); filter: brightness(1.06); }
        .md-ai-translate { display: inline-flex; align-items: center; gap: 4px; padding: 2px 2px 2px 9px; background: var(--bg-card); border: 1px solid var(--border); border-radius: 9px; color: var(--text-secondary); }
        .md-ai-translate select { height: 24px; border: none; background: transparent; padding: 0 2px; font-family: var(--font); font-size: 0.78rem; text-transform: capitalize; color: var(--text-primary); cursor: pointer; }
        .md-ai-go { background: var(--primary); border-color: var(--primary); color: #fff; padding: 3px 9px; }
        .md-ai-go:hover:not(:disabled) { background: var(--primary); color: #fff; filter: brightness(1.06); }
        .md-ai-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--text-tertiary); flex-shrink: 0; }
        .md-ai-dot-local { background: #3fb950; }
        .md-ai-status { position: relative; display: flex; align-items: center; gap: 8px; padding: 7px 10px; background: var(--bg-card); border: 1px solid var(--border-light); border-radius: 10px; font-size: 0.8rem; color: var(--text-secondary); overflow: hidden; animation: mdFade .2s ease; }
        .md-ai-status .md-ai-tool { margin-left: auto; padding: 3px 9px; }
        .md-ai-spin { width: 13px; height: 13px; border-radius: 50%; border: 2px solid var(--border); border-top-color: var(--primary); animation: mdSpin .7s linear infinite; flex-shrink: 0; }
        .md-ai-bar { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: linear-gradient(90deg, transparent, var(--primary), transparent); background-size: 50% 100%; background-repeat: no-repeat; animation: mdBar 1.2s ease-in-out infinite; }
        .md-ai-error { padding: 6px 10px; border-radius: 8px; background: rgba(220, 53, 69, .08); font-size: 0.78rem; color: var(--danger); animation: mdFade .2s ease; }
        .md-ai-resultbox { display: flex; flex-direction: column; gap: 6px; animation: mdSlideUp .26s cubic-bezier(.2,.8,.2,1); }
        .md-ai-result { margin: 0; white-space: pre-wrap; word-break: break-word; font-family: var(--font); font-size: 0.85rem; line-height: 1.5; background: var(--bg-card); border: 1px solid var(--border); border-radius: 10px; padding: 8px 10px; max-height: 150px; overflow: auto; }
        .md-ai-actions { display: flex; gap: 6px; flex-wrap: wrap; }

        /* Animazioni */
        @keyframes mdPop { from { opacity: 0; transform: translateY(-5px) scale(.97); } to { opacity: 1; transform: none; } }
        @keyframes mdFade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes mdSlideUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
        @keyframes mdItemIn { from { opacity: 0; transform: translateX(8px); } to { opacity: 1; transform: none; } }
        @keyframes mdFull { from { opacity: 0; transform: scale(.985); } to { opacity: 1; transform: none; } }
        @keyframes mdSpin { to { transform: rotate(360deg); } }
        @keyframes mdBar { from { background-position: -60% 0; } to { background-position: 160% 0; } }
        .md-fullscreen { animation: mdFull .2s ease-out; }
        .md-host .cm-tooltip { animation: mdFade .14s ease; }
        .md-menu-pop { transform-origin: top left; animation: mdPop .16s cubic-bezier(.2,.8,.2,1); }
        .md-menu-item { transition: background .12s ease, color .12s ease, padding-left .12s ease; }
        .md-menu-item:hover { padding-left: 13px; }
        .md-btn:active { transform: scale(.93); }
        .md-btn { transition: background var(--duration-fast), color var(--duration-fast), transform .1s ease; }
        .md-host .cm-cursor { transition: left .09s cubic-bezier(.25,.8,.3,1), top .09s cubic-bezier(.25,.8,.3,1), height .09s ease; border-left-width: 2px; border-radius: 1px; }
        .md-host .cm-focused > .cm-scroller > .cm-cursorLayer { animation-timing-function: ease-in-out !important; }
        .md-host .cm-selectionLayer { z-index: 2 !important; }
        .md-host .cm-selectionBackground, .md-host .cm-focused .cm-selectionBackground { background: color-mix(in srgb, var(--primary) 20%, transparent) !important; border-radius: 3px; }
        .md-host .cm-line { transition: color .2s ease; }
        .md-host .cm-md-check { transition: transform .15s cubic-bezier(.3,1.6,.5,1); }
        .md-host .cm-md-check:active { transform: scale(.85); }
        .md-host .cm-md-check:checked { animation: mdCheck .25s cubic-bezier(.3,1.6,.5,1); }
        @keyframes mdCheck { 0% { transform: scale(.8); } 60% { transform: scale(1.2); } 100% { transform: scale(1); } }
        .md-seg { display: inline-flex; padding: 2px; gap: 2px; background: var(--bg-card); border: 1px solid var(--border-light); border-radius: 10px; }
        .md-seg button { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 11px; border: none; border-radius: 8px; background: transparent; color: var(--text-secondary); font-family: var(--font); font-size: 0.82rem; font-weight: 600; cursor: pointer; transition: background .2s ease, color .2s ease, transform .1s ease; }
        .md-seg button:hover:not(.on) { color: var(--text-primary); background: var(--bg-hover); }
        .md-seg button:active { transform: scale(.96); }
        .md-seg button.on { background: var(--primary); color: #fff; }
        .md-reading .cm-cursorLayer { display: none !important; }
        .md-reading .cm-content { cursor: auto; }
        .md-reading .md-host .cm-content { max-width: 760px; font-size: 1.06rem; }
        .md-reading .md-host .cm-scroller { line-height: 1.85; }
        .md-host .cm-content { transition: max-width .25s ease; }
        .md-host .cm-line.md-flash { animation: mdFlash 1.3s ease-out; border-radius: 6px; }
        @keyframes mdFlash { 0% { background: color-mix(in srgb, var(--primary) 24%, transparent); } 100% { background: transparent; } }
        @media (prefers-reduced-motion: reduce) {
          .md-editor *, .md-editor *::before, .md-editor *::after { animation: none !important; transition: none !important; }
        }

        @media (max-width: 700px) {
          .md-status-hint { display: none; }
          .md-host .cm-scroller { padding-right: 28px; }
        }
        @media (max-width: 600px) {
          .md-toolbar { padding: 6px 46px 6px 8px; }
          .md-tb-inner { flex-wrap: nowrap; justify-content: flex-start; overflow-x: auto; scrollbar-width: none; }
          .md-tb-inner::-webkit-scrollbar { display: none; }
          .md-tb-inner > * { flex-shrink: 0; }
          .md-menu-pop { position: fixed; top: auto; left: 16px; right: 16px; margin-top: 22px; }
        }
      `}</style>
    </div>
  );
}
