
const idOf = (quote) => quote.id || quote.attachedAt || 'primo';
const withId = (quote) => ({ ...quote, id: idOf(quote) });
const others = (customer) => customer?.otherQuotes || [];

export const calcQuoteTotal = (quote) => Math.round((Number(quote?.quote?.totals?.total) || 0) * 100) / 100;

export function calcQuotes(customer) {
    return [...(customer?.calcConfig ? [{ ...withId(customer.calcConfig), main: true }] : []), ...others(customer).map(withId)]
        .sort((a, b) => String(b.attachedAt || '').localeCompare(String(a.attachedAt || '')));
}

const packageOf = (quote) => (quote.config?.state?.package ? { packageType: quote.config.state.package } : {});
const mainUpdates = (quote) => ({ calcConfig: quote, ...packageOf(quote), quoteAmount: String(calcQuoteTotal(quote)) });

export function addCalcQuote(customer, quote, main = true) {
    const old = customer.calcConfig;
    if (!old) return main ? mainUpdates(quote) : { calcConfig: quote, ...packageOf(quote) };
    if (!main) return { otherQuotes: [...others(customer), quote] };
    return { ...mainUpdates(quote), otherQuotes: [...others(customer), withId(old)] };
}

export function makeMainQuote(customer, id) {
    const picked = others(customer).find(q => idOf(q) === id);
    if (!picked) return {};
    const rest = others(customer).filter(q => q !== picked);
    return { ...mainUpdates(picked), otherQuotes: customer.calcConfig ? [...rest, withId(customer.calcConfig)] : rest };
}

export const removeCalcQuote = (customer, id) => ({ otherQuotes: others(customer).filter(q => idOf(q) !== id) });

export function linkQuoteFiles(customer, id, files) {
    const pdf = files.find(f => /\.pdf$/i.test(f.name)) || files[0];
    const link = (q) => ({ ...q, quoteFileId: pdf.id, quoteFileIds: [...(q.quoteFileIds || []), ...files.map(f => f.id)] });
    if (customer.calcConfig && idOf(customer.calcConfig) === id) return { calcConfig: link(customer.calcConfig) };
    return { otherQuotes: others(customer).map(q => (idOf(q) === id ? link(q) : q)) };
}

const hasFile = (quote, fileId) => quote.quoteFileId === fileId || (quote.quoteFileIds || []).includes(fileId);

export function acceptedQuoteUpdates(customer, fileId) {
    const quote = others(customer).find(q => hasFile(q, fileId));
    return quote ? makeMainQuote(customer, idOf(quote)) : {};
}

export function preferMainFile(customer, files, last) {
    if (!last || !others(customer).some(q => hasFile(q, last.id))) return last;
    return files.find(f => f.id === customer.calcConfig?.quoteFileId) || last;
}
