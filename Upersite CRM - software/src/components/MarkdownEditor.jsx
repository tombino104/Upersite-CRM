import { useState, useRef, useEffect, useCallback } from 'react';
import { EditorState, EditorSelection, Prec } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { autocompletion, completionKeymap, startCompletion, closeCompletion } from '@codemirror/autocomplete';
import IconComponent from './IconComponent';
import { livePreview, HighlightExtension } from './markdown/livePreview';
import { aiTextService } from '../utils/aiTextService';
import { getAIChoice, describeChoice, isLocalChoice } from '../utils/aiClient';
import { htmlToMarkdown, internalLink, noteTitle, extractHeadings, toMarkdown, looksLikeHtml } from '../utils/noteMarkdown';

// Editor delle note in Markdown, con anteprima "live" in stile Obsidian (CodeMirror 6).
// Stessa interfaccia del vecchio editor HTML: value / onChange / onDirtyChange / onInternalLinkClick / allFiles / allNotes.

const AI_TOOLS = [
  { id: 'rewrite', label: '📝 Riscrivi' },
  { id: 'summarize', label: '📊 Riassumi' },
  { id: 'improve', label: '🚀 Migliora' },
  { id: 'expand', label: '📈 Espandi' },
  { id: 'ideas', label: '💡 Idee' },
  { id: 'grammar', label: '✅ Correggi grammatica' },
];
const AI_LANGUAGES = ['inglese', 'francese', 'spagnolo', 'tedesco', 'portoghese', 'italiano'];

// Estensioni che il CRM non apre mai da una nota (stessa lista di prima)
const BLOCKED_OPEN_EXTENSIONS = /\.(exe|com|bat|cmd|scr|msi|msp|pif|cpl|dll|sys|drv|ps1|psm1|psd1|vbs|vbe|js|jse|wsf|wsh|ws|hta|py|pyw|lnk|url|website|appref-ms|application|settingcontent-ms|search-ms|library-ms|scf|jar|msc|chm|reg|inf|iso|img|vhd|vhdx|xll|xlam|xlsm|docm|pptm|one|diagcab|theme|gadget|msix|appx)$/i;

// ── Comandi sul testo ───────────────────────────────────────────────────────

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
      const prefix = current === level ? '' : `${'#'.repeat(level)} `;
      changes.push({ from: line.from, to: line.from + (m ? m[0].length : 0), insert: prefix });
    }
  }
  view.dispatch({ changes });
  view.focus();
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
  view.dispatch({ changes });
  view.focus();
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
    selection: { anchor: pos + prefix.length + (cursorOffset ?? text.length) },
  });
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
  const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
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

// ── Comandi "/" ─────────────────────────────────────────────────────────────

const SLASH_COMMANDS = [
  { id: 'titolo1', label: 'Titolo 1', run: v => setHeading(v, 1) },
  { id: 'titolo2', label: 'Titolo 2', run: v => setHeading(v, 2) },
  { id: 'titolo3', label: 'Titolo 3', run: v => setHeading(v, 3) },
  { id: 'elenco', label: 'Elenco puntato', run: v => toggleLinePrefix(v, '- ', /^\s*[-*+]\s(?!\[)/) },
  { id: 'numerato', label: 'Elenco numerato', run: v => toggleLinePrefix(v, '1. ', /^\s*\d+\.\s/) },
  { id: 'todo', label: 'Checklist', run: v => toggleLinePrefix(v, '- [ ] ', /^\s*[-*+]\s\[[ xX]\]\s/) },
  { id: 'citazione', label: 'Citazione', run: v => toggleLinePrefix(v, '> ', /^\s*>\s?/) },
  { id: 'codice', label: 'Blocco di codice', run: v => insertCodeBlock(v) },
  { id: 'separatore', label: 'Linea di separazione', run: v => insertBlock(v, '---') },
  { id: 'tabella', label: 'Tabella', run: v => insertBlock(v, '| Colonna 1 | Colonna 2 |\n| --- | --- |\n|  |  |', 2) },
  { id: 'evidenzia', label: 'Evidenzia', run: v => toggleWrap(v, '==') },
  { id: 'link', label: 'Link esterno', run: v => insertLink(v) },
  { id: 'nota', label: 'Collega una nota o un file', run: v => { insertAtCursor(v, '[['); startCompletion(v); } },
];

function Btn({ viewRef, icon, title, action, label }) {
  const onMouseDown = (e) => {
    e.preventDefault();
    const view = viewRef.current;
    if (!view) return;
    closeCompletion(view);
    action(view);
  };
  return (
    <button type="button" className="md-btn" title={title} onMouseDown={onMouseDown}>
      {icon ? <IconComponent name={icon} size={16} /> : label}
    </button>
  );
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
  const headingsTimerRef = useRef(null);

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
  const [showIndex, setShowIndex] = useState(true);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [message, setMessage] = useState('');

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

  const scheduleHeadings = useCallback((doc) => {
    clearTimeout(headingsTimerRef.current);
    headingsTimerRef.current = setTimeout(() => setHeadings(extractHeadings(doc)), 150);
  }, []);

  // ── Creazione dell'editor (una sola volta) ──
  useEffect(() => {
    const startDoc = toMarkdown(value || '');
    initialRef.current = startDoc;
    lastEmittedRef.current = startDoc;

    const openLink = (el) => {
      const type = el.getAttribute('data-crm-type');
      if (type) {
        const id = el.getAttribute('data-crm-id');
        if (type === 'ospath') { openOsPath(id); return; }
        onLinkRef.current?.(id, type === 'folder' ? 'folder-nav' : type);
        return;
      }
      const href = el.getAttribute('data-href');
      if (href && /^(https?:|mailto:|tel:)/i.test(href)) window.open(href, '_blank', 'noopener,noreferrer');
    };

    const slashSource = (context) => {
      const m = context.matchBefore(/(?:^|\s)\/[\wàèéìòù]*/);
      if (!m) return null;
      const from = m.from + m.text.lastIndexOf('/');
      return {
        from,
        validFor: /^\/[\wàèéìòù]*$/,
        options: SLASH_COMMANDS.map(cmd => ({
          label: `/${cmd.id}`,
          detail: cmd.label,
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
          detail: x.type === 'note' ? '📝 nota' : '📎 file',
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
      scheduleHeadings(doc);
    };

    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: startDoc,
        extensions: [
          history(),
          markdown({ base: markdownLanguage, extensions: [HighlightExtension] }),
          livePreview,
          EditorView.lineWrapping,
          placeholder('Scrivi in Markdown… (/ per i comandi, [[ per collegare una nota)'),
          autocompletion({ override: [slashSource, linkSource], icons: false, activateOnTyping: true }),
          Prec.high(keymap.of([
            { key: 'Mod-b', run: v => { toggleWrap(v, '**'); return true; } },
            { key: 'Mod-i', run: v => { toggleWrap(v, '*'); return true; } },
            { key: 'Mod-u', run: v => { toggleWrap(v, '<u>', '</u>'); return true; } },
            { key: 'Mod-Shift-x', run: v => { toggleWrap(v, '~~'); return true; } },
            { key: 'Mod-Shift-h', run: v => { toggleWrap(v, '=='); return true; } },
            { key: 'Mod-e', run: v => { toggleWrap(v, '`'); return true; } },
            { key: 'Mod-k', run: v => { insertLink(v); return true; } },
            { key: 'Mod-Shift-a', run: () => { openAIRef.current?.(); return true; } },
          ])),
          keymap.of([...completionKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
          EditorView.updateListener.of(update => { if (update.docChanged) emit(update.view); }),
          EditorView.domEventHandlers({
            mousedown(event) {
              const el = event.target.closest?.('.cm-md-link');
              if (el) { event.preventDefault(); openLink(el); return true; }
              return false;
            },
            paste(event, v) {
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
    setHeadings(extractHeadings(startDoc));

    return () => {
      clearTimeout(headingsTimerRef.current);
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
    setHeadings(extractHeadings(incoming));
  }, [value]);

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

  const openAIRef = useRef(openAI);
  openAIRef.current = openAI;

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

  // ── Indice dei titoli ──
  const goToHeading = (h) => {
    const view = viewRef.current;
    if (!view) return;
    const pos = Math.min(h.from, view.state.doc.length);
    view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 24 }) });
    view.focus();
  };

  // ── Barra degli strumenti ──
  const aiChoice = getAIChoice('editor');

  return (
    <div className={`md-editor ${isFullScreen ? 'md-fullscreen' : ''}`}>
      <div className="md-toolbar" role="toolbar" aria-label="Formattazione nota">
        <Btn viewRef={viewRef} label="H1" title="Titolo 1 (clic di nuovo per toglierlo)" action={v => setHeading(v, 1)} />
        <Btn viewRef={viewRef} label="H2" title="Titolo 2" action={v => setHeading(v, 2)} />
        <Btn viewRef={viewRef} label="H3" title="Titolo 3" action={v => setHeading(v, 3)} />
        <span className="md-sep" />
        <Btn viewRef={viewRef} icon="bold" title="Grassetto (Ctrl/Cmd+B)" action={v => toggleWrap(v, '**')} />
        <Btn viewRef={viewRef} icon="italic" title="Corsivo (Ctrl/Cmd+I)" action={v => toggleWrap(v, '*')} />
        <Btn viewRef={viewRef} icon="underline" title="Sottolineato (Ctrl/Cmd+U)" action={v => toggleWrap(v, '<u>', '</u>')} />
        <Btn viewRef={viewRef} icon="strikethrough" title="Barrato" action={v => toggleWrap(v, '~~')} />
        <Btn viewRef={viewRef} icon="highlight" title="Evidenzia (Ctrl/Cmd+Maiusc+H)" action={v => toggleWrap(v, '==')} />
        <Btn viewRef={viewRef} icon="code" title="Codice in linea (Ctrl/Cmd+E)" action={v => toggleWrap(v, '`')} />
        <span className="md-sep" />
        <Btn viewRef={viewRef} icon="listUnordered" title="Elenco puntato" action={v => toggleLinePrefix(v, '- ', /^\s*[-*+]\s(?!\[)/)} />
        <Btn viewRef={viewRef} icon="listOrdered" title="Elenco numerato" action={v => toggleLinePrefix(v, '1. ', /^\s*\d+\.\s/)} />
        <Btn viewRef={viewRef} icon="checklist" title="Checklist" action={v => toggleLinePrefix(v, '- [ ] ', /^\s*[-*+]\s\[[ xX]\]\s/)} />
        <Btn viewRef={viewRef} icon="quote" title="Citazione" action={v => toggleLinePrefix(v, '> ', /^\s*>\s?/)} />
        <Btn viewRef={viewRef} label="{ }" title="Blocco di codice" action={v => insertCodeBlock(v)} />
        <Btn viewRef={viewRef} label="—" title="Linea di separazione" action={v => insertBlock(v, '---')} />
        <span className="md-sep" />
        <Btn viewRef={viewRef} icon="link" title="Link esterno (Ctrl/Cmd+K)" action={v => insertLink(v)} />
        <Btn viewRef={viewRef} icon="note" title="Collega una nota o un file ([[ )" action={v => { insertAtCursor(v, '[['); startCompletion(v); }} />
        <button type="button" className="md-btn" title="Inserisci un'immagine" onMouseDown={(e) => { e.preventDefault(); imageInputRef.current?.click(); }}>
          <IconComponent name="image" size={16} />
        </button>
        <button type="button" className="md-btn" title="Importa un file (.md, .txt, .html, .csv)" onMouseDown={(e) => { e.preventDefault(); fileInputRef.current?.click(); }}>📄</button>
        <span className="md-spacer" />
        <button type="button" className="md-btn md-btn-ai" title="Strumenti AI sul testo selezionato, o su tutta la nota (Ctrl/Cmd+Maiusc+A)" onMouseDown={(e) => { e.preventDefault(); openAI(); }}>
          <IconComponent name="sparkles" size={16} /> AI
        </button>
        <button type="button" className={`md-btn ${showIndex ? 'md-btn-on' : ''}`} title="Mostra/Nascondi l'indice dei titoli" onMouseDown={(e) => { e.preventDefault(); setShowIndex(s => !s); }}>
          📑
        </button>
        <button type="button" className="md-btn" title={isFullScreen ? 'Esci dallo schermo intero (Esc)' : 'Schermo intero'} onMouseDown={(e) => { e.preventDefault(); setIsFullScreen(f => !f); }}>
          {isFullScreen ? '🗗' : '⛶'}
        </button>
        <input ref={imageInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleImageInput} />
        <input ref={fileInputRef} type="file" accept=".txt,.md,.markdown,.html,.htm,.csv" style={{ display: 'none' }} onChange={handleFileImport} />
      </div>

      <div className="md-body">
        <div ref={hostRef} className="md-host" />

        {showIndex && headings.length > 0 && (
          <div className="md-index">
            <div className="md-index-pills">
              {headings.map((h, i) => <span key={`${h.from}-${i}`} className={`md-pill md-pill-${h.level}`} />)}
            </div>
            <div className="md-index-panel">
              <div className="md-index-title">📑 Indice</div>
              {headings.map((h, i) => (
                <button key={`${h.from}-${i}`} type="button" className={`md-index-item md-index-l${h.level}`} onClick={() => goToHeading(h)} title={h.text}>
                  {h.text}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {message && <div className="md-message">{message}</div>}

      {aiOpen && (
        <div className="md-ai">
          <div className="md-ai-head">
            <strong>✨ AI · {aiTarget?.whole ? 'tutta la nota' : 'testo selezionato'}</strong>
            <button type="button" className="md-btn" onClick={closeAI} title="Chiudi">✕</button>
          </div>
          <div className="md-ai-source" title={aiTarget?.text}>{aiTarget?.text.length > 160 ? `${aiTarget.text.slice(0, 160)}…` : aiTarget?.text}</div>
          <div className="md-ai-tools">
            {AI_TOOLS.map(t => (
              <button key={t.id} type="button" className="md-ai-tool" disabled={aiLoading} onClick={() => runAITool(t.id)}>{t.label}</button>
            ))}
            <span className="md-ai-translate">
              <select value={aiLang} onChange={e => setAiLang(e.target.value)} disabled={aiLoading}>
                {AI_LANGUAGES.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
              <button type="button" className="md-ai-tool" disabled={aiLoading} onClick={() => runAITool('translate')}>🌍 Traduci</button>
            </span>
          </div>
          <div className="md-ai-model">IA: {describeChoice(aiChoice)}{isLocalChoice(aiChoice) ? ' (locale)' : ' (cloud)'}</div>
          {aiLoading && (
            <div className="md-ai-status">
              Elaborazione in corso… <button type="button" className="md-ai-tool" onClick={cancelAI}>Annulla</button>
            </div>
          )}
          {aiError && <div className="md-ai-error">⚠️ {aiError}</div>}
          {aiResult && (
            <>
              <pre className="md-ai-result">{aiResult}</pre>
              {aiTruncated && <div className="md-ai-error">La risposta è stata troncata dal servizio AI.</div>}
              <div className="md-ai-actions">
                <button type="button" className={`md-ai-tool ${aiPreferBelow ? '' : 'md-ai-primary'}`} onClick={() => applyAI('replace')}>Sostituisci</button>
                <button type="button" className={`md-ai-tool ${aiPreferBelow ? 'md-ai-primary' : ''}`} onClick={() => applyAI('below')}>Aggiungi sotto</button>
                <button type="button" className="md-ai-tool" onClick={copyAI}>{aiCopied ? 'Copiato ✓' : 'Copia'}</button>
              </div>
            </>
          )}
        </div>
      )}

      <style>{`
        .md-editor { position: relative; display: flex; flex-direction: column; border: 2px solid var(--border); border-radius: var(--radius-md); background: var(--bg-card); transition: border-color var(--duration-fast); }
        .md-editor:focus-within { border-color: var(--primary-light); }
        .md-fullscreen { position: fixed; inset: 0; z-index: 3000; border-radius: 0; border: none; background: var(--bg-card); }
        .md-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; padding: 6px 8px; border-bottom: 1px solid var(--border-light); background: var(--bg-input); border-radius: var(--radius-md) var(--radius-md) 0 0; }
        .md-btn { min-width: 30px; height: 30px; padding: 0 7px; border: none; border-radius: 8px; background: transparent; color: var(--text-secondary); font-size: 0.8rem; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 4px; }
        .md-btn:hover { background: var(--bg-hover); color: var(--text-primary); }
        .md-btn-on { background: var(--primary-ghost); color: var(--primary); }
        .md-btn-ai { color: var(--primary); }
        .md-sep { width: 1px; height: 18px; background: var(--border); margin: 0 4px; }
        .md-spacer { flex: 1; }
        .md-body { position: relative; display: flex; flex: 1; min-height: 0; }
        .md-host { flex: 1; min-width: 0; display: flex; flex-direction: column; }
        .md-host .cm-editor { flex: 1; min-height: 320px; max-height: 68vh; background: transparent; color: var(--text-primary); font-family: var(--font); font-size: 0.98rem; }
        .md-fullscreen .md-host .cm-editor { max-height: none; height: 100%; }
        .md-fullscreen .md-host { height: 100%; }
        .md-host .cm-editor.cm-focused { outline: none; }
        .md-host .cm-scroller { font-family: inherit; line-height: 1.65; overflow: auto; padding: 8px 44px 8px 8px; }
        .md-host .cm-content { padding: 12px 14px; caret-color: var(--primary); }
        .md-host .cm-line { padding: 1px 0; }
        .md-host .cm-placeholder { color: var(--text-tertiary); }
        .md-host .cm-cursor { border-left-color: var(--primary); }
        .md-host .cm-selectionBackground, .md-host .cm-focused .cm-selectionBackground { background: var(--primary-ghost) !important; }

        .md-host .cm-md-h { font-weight: 700; line-height: 1.3; }
        .md-host .cm-md-h1 { font-size: 1.7em; margin-top: 0.5em; }
        .md-host .cm-md-h2 { font-size: 1.4em; margin-top: 0.4em; }
        .md-host .cm-md-h3 { font-size: 1.18em; margin-top: 0.3em; }
        .md-host .cm-md-h4, .md-host .cm-md-h5, .md-host .cm-md-h6 { font-size: 1.05em; }
        .md-host .cm-md-strong { font-weight: 700; }
        .md-host .cm-md-em { font-style: italic; }
        .md-host .cm-md-strike { text-decoration: line-through; opacity: 0.7; }
        .md-host .cm-md-u { text-decoration: underline; }
        .md-host .cm-md-mark { background: #fde68a; color: #1f2937; border-radius: 3px; padding: 0 2px; }
        .md-host .cm-md-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.9em; background: var(--bg-hover); border-radius: 4px; padding: 1px 5px; }
        .md-host .cm-md-syntax { color: var(--text-tertiary); font-weight: 400; }
        .md-host .cm-md-link { color: var(--primary); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
        .md-host .cm-md-internal { font-weight: 600; text-decoration: none; background: var(--primary-ghost); border-radius: 6px; padding: 1px 6px; }
        .md-host .cm-md-quote { border-left: 3px solid var(--primary-light); padding-left: 12px !important; color: var(--text-secondary); }
        .md-host .cm-md-codeblock { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.88em; background: var(--bg-hover); padding-left: 12px !important; }
        .md-host .cm-md-table-line { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.88em; }
        .md-host .cm-md-done { color: var(--text-tertiary); text-decoration: line-through; }
        .md-host .cm-md-bullet { color: var(--primary); font-weight: 700; display: inline-block; width: 1.2em; }
        .md-host .cm-md-olmark { color: var(--primary); font-weight: 700; }
        .md-host .cm-md-check { margin: 0 8px 0 0; width: 16px; height: 16px; accent-color: var(--primary); cursor: pointer; vertical-align: -2px; }
        .md-host .cm-md-hr { display: block; height: 0; border-top: 2px solid var(--border); margin: 0.7em 0; }
        .md-host .cm-md-img { display: block; max-width: 100%; max-height: 420px; border-radius: 8px; margin: 6px 0; }

        .md-host .cm-tooltip-autocomplete { background: var(--bg-card); border: 1px solid var(--border); border-radius: 10px; box-shadow: var(--shadow-lg); overflow: hidden; }
        .md-host .cm-tooltip-autocomplete ul { font-family: var(--font); max-height: 260px; }
        .md-host .cm-tooltip-autocomplete li { padding: 5px 10px; }
        .md-host .cm-tooltip-autocomplete li[aria-selected] { background: var(--primary-ghost); color: var(--primary); }
        .md-host .cm-completionDetail { margin-left: 10px; font-style: normal; opacity: 0.7; }

        .md-index { position: absolute; right: 6px; top: 12px; z-index: 5; display: flex; flex-direction: column; align-items: flex-end; }
        .md-index-pills { display: flex; flex-direction: column; gap: 5px; padding: 8px 5px; background: var(--bg-card); border: 1px solid var(--border-light); border-radius: 12px; }
        .md-pill { height: 3px; border-radius: 2px; background: var(--border); }
        .md-pill-1 { width: 16px; } .md-pill-2 { width: 11px; } .md-pill-3 { width: 7px; }
        .md-index-panel { display: none; position: absolute; right: 100%; top: 0; margin-right: 8px; width: 260px; max-height: 360px; overflow-y: auto; padding: 12px; background: var(--bg-card); border: 1px solid var(--border); border-radius: 14px; box-shadow: var(--shadow-lg); }
        .md-index:hover .md-index-panel { display: block; }
        .md-index-title { font-size: 0.75rem; font-weight: 700; color: var(--text-tertiary); margin-bottom: 6px; }
        .md-index-item { display: block; width: 100%; text-align: left; border: none; background: transparent; padding: 5px 8px; border-radius: 8px; color: var(--text-primary); font-size: 0.85rem; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .md-index-item:hover { background: var(--primary-ghost); color: var(--primary); }
        .md-index-l2 { padding-left: 20px; } .md-index-l3 { padding-left: 32px; font-size: 0.8rem; }

        .md-message { padding: 6px 12px; font-size: 0.8rem; color: var(--danger); border-top: 1px solid var(--border-light); }

        .md-ai { border-top: 1px solid var(--border-light); padding: 12px; background: var(--bg-input); display: flex; flex-direction: column; gap: 8px; max-height: 45vh; overflow: auto; border-radius: 0 0 var(--radius-md) var(--radius-md); }
        .md-ai-head { display: flex; justify-content: space-between; align-items: center; font-size: 0.85rem; }
        .md-ai-source { font-size: 0.78rem; color: var(--text-tertiary); white-space: pre-wrap; border-left: 3px solid var(--border); padding-left: 8px; }
        .md-ai-tools { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .md-ai-tool { border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); border-radius: 8px; padding: 5px 10px; font-size: 0.8rem; cursor: pointer; }
        .md-ai-tool:hover:not(:disabled) { border-color: var(--primary-light); color: var(--primary); }
        .md-ai-tool:disabled { opacity: 0.5; cursor: default; }
        .md-ai-primary { background: var(--primary); border-color: var(--primary); color: #fff; }
        .md-ai-primary:hover:not(:disabled) { color: #fff; }
        .md-ai-translate { display: inline-flex; gap: 4px; align-items: center; }
        .md-ai-translate select { border: 1px solid var(--border); border-radius: 8px; padding: 4px 6px; font-size: 0.8rem; background: var(--bg-card); color: var(--text-primary); }
        .md-ai-model { font-size: 0.72rem; color: var(--text-tertiary); }
        .md-ai-status { font-size: 0.82rem; color: var(--text-secondary); display: flex; gap: 8px; align-items: center; }
        .md-ai-error { font-size: 0.8rem; color: var(--danger); }
        .md-ai-result { margin: 0; white-space: pre-wrap; word-break: break-word; font-family: var(--font); font-size: 0.88rem; background: var(--bg-card); border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; max-height: 220px; overflow: auto; }
        .md-ai-actions { display: flex; gap: 6px; flex-wrap: wrap; }
      `}</style>
    </div>
  );
}

