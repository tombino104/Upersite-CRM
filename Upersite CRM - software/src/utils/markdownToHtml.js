// Conversione Markdown minimale → HTML per le note (risposte AI, import .md, popup riassunto).
// Il testo viene sempre prima "escapato": l'HTML restituito contiene solo i tag generati qui.
// Chi lo inserisce nel DOM deve comunque passarlo da sanitizeHtml.

export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Formattazione inline: **grassetto**, *corsivo*, `codice`
// (il corsivo con _..._ è escluso apposta: romperebbe snake_case e URL)
function inlineMarkdown(text) {
  const kept = [];
  const keep = html => `\uE000${kept.push(html) - 1}\uE000`;
  const link = (href, label) => `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
  const source = String(text ?? '')
    .replace(/\uE000/g, '')
    .replace(/!\[([^\]]*)\]\(((?:data:image\/(?:png|jpe?g|gif|webp|avif);base64,|https?:\/\/)[^)\s]+)\)/gi, (_, alt, src) => keep(`<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">`))
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gi, (_, label, href) => keep(link(href, label)))
    .replace(/\[([^\]]+)\]\(crm:\/\/[^)\s]+\)/g, (_, label) => keep(`<strong>${escapeHtml(label)}</strong>`))
    .replace(/https?:\/\/[^\s<>()\uE000]*[^\s<>()\uE000.,;:!?'"*]/gi, href => keep(link(href, href)));
  return escapeHtml(source)
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s](?:[^*\n]*?[^*\s])?)\*(?![*\w])/g, '$1<em>$2</em>')
    .replace(/\uE000(\d+)\uE000/g, (_, i) => kept[i]);
}

function listHtml(list) {
  const start = list.tag === 'ol' && list.start !== 1 ? ` start="${list.start}" style="counter-reset: numero ${list.start - 1}"` : '';
  return `<${list.tag}${start}>${list.items.map(item => `<li>${item.html}${item.lists.map(listHtml).join('')}</li>`).join('')}</${list.tag}>`;
}

/**
 * Converte Markdown in HTML.
 * @param {string} markdown
 * @param {{ forceBlocks?: boolean }} options  forceBlocks: anche un solo paragrafo viene avvolto in <p>
 * @returns {{ html: string, isBlock: boolean }}
 *   isBlock = false quando il testo è un solo paragrafo senza elenchi/titoli: l'html è allora
 *   "inline" e si può inserire in mezzo a una frase senza spezzare il paragrafo.
 */
export function markdownToHtml(markdown, { forceBlocks = false } = {}) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let paragraph = [];
  let list = null;
  let open = [];
  let gap = false;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: 'p', html: paragraph.map(inlineMarkdown).join('<br>') });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      blocks.push({ html: listHtml(list) });
      list = null;
      open = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    if (!line.trim()) {
      flushParagraph();
      gap = true;
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ type: `h${heading[1].length}`, html: inlineMarkdown(heading[2]) });
      continue;
    }

    const marker = line.match(/^(\s*)(?:([-*•])|(\d+)[.)])\s+(.*)$/);
    if (marker) {
      flushParagraph();
      const indent = marker[1].replace(/\t/g, '    ').length;
      const tag = marker[2] ? 'ul' : 'ol';
      const item = { html: inlineMarkdown(marker[4]), lists: [] };
      while (open.length && indent < open[open.length - 1].content) open.pop();
      const parent = open[open.length - 1]?.item;
      const siblings = parent ? parent.lists : null;
      const current = parent ? siblings[siblings.length - 1] : list;
      if (current && current.tag === tag) current.items.push(item);
      else {
        const next = { tag, start: tag === 'ol' && parent && open[open.length - 1].tag === 'ol' ? 1 : Number(marker[3]) || 0, items: [item] };
        if (parent) siblings.push(next);
        else { flushList(); list = next; }
      }
      open.push({ item, tag, content: indent + (marker[2] ? 2 : marker[3].length + 2) });
      gap = false;
      continue;
    }
    if (list && !gap && /^\s/.test(line) && open.length) {
      open[open.length - 1].item.html += `<br>${inlineMarkdown(line.trim())}`;
      continue;
    }

    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();

  if (!forceBlocks && blocks.length === 1 && blocks[0].type === 'p') {
    return { html: blocks[0].html, isBlock: false };
  }

  const html = blocks
    .map(b => (b.type ? `<${b.type}>${b.html}</${b.type}>` : b.html))
    .join('');
  return { html, isBlock: true };
}
