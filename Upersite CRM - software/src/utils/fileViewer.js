// Apre foto e documenti sopra al CRM (FileViewer.jsx, montato una volta sola in App).
// Ogni file è { name, type?, url } se sta sul server, oppure { name, type?, data } se è dentro la scheda (data URL).

export const VIEW_FILES_EVENT = 'crm-view-files';

export function viewFiles(files, index = 0) {
    const list = [files].flat().filter(f => f?.url || f?.data);
    if (list.length) window.dispatchEvent(new CustomEvent(VIEW_FILES_EVENT, { detail: { files: list, index: Math.min(index, list.length - 1) } }));
}

const BY_EXTENSION = {
    image: /\.(jpe?g|png|gif|webp|svg|avif|bmp)$/i, pdf: /\.pdf$/i, docx: /\.docx$/i, sheet: /\.(xlsx|xls|ods|csv)$/i,
    text: /\.(txt|md|markdown|json|log|xml|html?|css|js)$/i, video: /\.(mp4|webm|mov)$/i, audio: /\.(mp3|m4a|wav|ogg)$/i,
};

// Come si può mostrare un file: '' = si può solo scaricare
export function viewKind(file) {
    const name = String(file?.name || '');
    const found = Object.keys(BY_EXTENSION).find(kind => BY_EXTENSION[kind].test(name));
    if (found) return found;
    const type = String(file?.type || '');
    if (/^image\/(jpeg|png|gif|webp|svg|avif|bmp)/.test(type)) return 'image';
    if (type === 'application/pdf') return 'pdf';
    if (type.startsWith('text/')) return 'text';
    return ['video', 'audio'].find(kind => type.startsWith(`${kind}/`)) || '';
}

// C'è qualcosa di aperto sopra a questa finestra (un file, i suggerimenti di un campo, un'altra finestra)? Allora Esc chiude solo quello
export const isOverlayOpen = (own) => !!document.querySelector('.fv, .ft-menu') || (!!own && [...document.querySelectorAll('.roi-overlay')].at(-1) !== own);
