import { mapToSvg } from './siteMap';

const safe = name => String(name || '').replace(/[\\/:*?"<>|]+/g, '').trim() || 'sito';

export function download(content, name, type = 'text/plain') {
    const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = safe(name);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadImage(map, name) {
    const { svg, width, height } = mapToSvg(map);
    const scale = Math.min(2, 12000 / Math.max(width, height));
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
        const image = new Image();
        await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('Immagine non riuscita')); image.src = url; });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('Immagine non riuscita: la struttura è troppo grande');
        download(blob, `${name}.png`);
    } finally { URL.revokeObjectURL(url); }
}
