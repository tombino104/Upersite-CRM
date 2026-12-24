// Logo o foto profilo: qualunque immagine diventa un quadrato piccolo (pochi KB), perché sta dentro i dati del CRM.

const SIDE = 256;
const MARGIN = 20;

async function load(file) {
    const url = URL.createObjectURL(file);
    try {
        // Con <img> e non createImageBitmap: così si aprono anche gli SVG
        const image = new Image();
        image.src = url;
        await image.decode();
        return image;
    } catch {
        throw new Error(`Non riesco ad aprire «${file.name}»: usa JPG, PNG, WebP o SVG`);
    } finally { URL.revokeObjectURL(url); }
}

function canvasOf(side) {
    const canvas = document.createElement('canvas');
    canvas.width = side;
    canvas.height = side;
    return [canvas, canvas.getContext('2d', { willReadFrequently: true })];
}

// Sfondo trasparente? E il disegno è chiaro (un logo bianco sparirebbe sul bianco)?
function look(image, width, height) {
    const [, context] = canvasOf(64);
    const scale = 64 / Math.max(width, height);
    context.drawImage(image, 0, 0, Math.max(1, width * scale), Math.max(1, height * scale));
    const { data } = context.getImageData(0, 0, Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    let empty = 0, light = 0, solid = 0;
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) { empty++; continue; }
        solid++;
        light += (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
    }
    return { transparent: empty / (data.length / 4) > 0.03, light: solid > 0 && light / solid > 0.85 };
}

export async function prepareLogo(file) {
    const image = await load(file);
    // Un SVG può non avere misure sue
    const width = image.naturalWidth || SIDE;
    const height = image.naturalHeight || SIDE;
    const { transparent, light } = look(image, width, height);
    const [canvas, context] = canvasOf(SIDE);
    context.fillStyle = transparent && light ? '#1b2621' : '#fff';
    context.fillRect(0, 0, SIDE, SIDE);
    const ratio = width / height;
    // Foto e loghi quasi quadrati riempiono il riquadro; un logo lungo ci sta dentro tutto intero
    const fill = !transparent && ratio > 0.6 && ratio < 1.7;
    const scale = fill ? SIDE / Math.min(width, height) : (SIDE - 2 * MARGIN) / Math.max(width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, (SIDE - width * scale) / 2, (SIDE - height * scale) / 2, width * scale, height * scale);
    const png = canvas.toDataURL('image/png');
    const jpeg = canvas.toDataURL('image/jpeg', 0.9);
    return png.length < jpeg.length ? png : jpeg;
}

export const logoOf = customer => (typeof customer?.logo === 'string' && /^(data:image\/|https?:)/.test(customer.logo) ? customer.logo : '');

export const initialsOf = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
