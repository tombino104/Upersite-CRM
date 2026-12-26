const known = new Map();

const plain = value => (value ? new DOMParser().parseFromString(value, 'text/html').documentElement.textContent.replace(/\s+/g, ' ').trim() : '');

export const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

export async function checkLink(url, signal) {
    const hit = known.get(url);
    if (hit && Date.now() - hit.at < 600000) return hit.data;
    try {
        const r = await fetch(`/api/map/frame-check?url=${encodeURIComponent(url)}`, { signal, headers: { Accept: 'application/json' } });
        if (!r.ok) return { embeddable: false, reason: 'unreachable' };
        const raw = await r.json();
        const src = raw.finalUrl || url;
        const mixed = raw.embeddable && window.location.protocol === 'https:' && src.startsWith('http:');
        const data = { ...raw, src, title: plain(raw.title), description: plain(raw.description), ...(mixed && { embeddable: false, reason: 'mixed' }) };
        known.set(url, { at: Date.now(), data });
        return data;
    } catch (err) {
        if (err.name === 'AbortError') throw err;
        return { embeddable: false, reason: 'unreachable' };
    }
}
