
export const calcQuoteId = (quote) => quote.id || quote.attachedAt || 'primo';
const withId = (quote) => ({ ...quote, id: calcQuoteId(quote) });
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
    const picked = others(customer).find(q => calcQuoteId(q) === id);
    if (!picked) return {};
    const rest = others(customer).filter(q => q !== picked);
    return { ...mainUpdates(picked), otherQuotes: customer.calcConfig ? [...rest, withId(customer.calcConfig)] : rest };
}

export function nextMainQuote(customer) {
    const accepted = (quote) => (customer.files || []).some(f => hasFile(quote, f.id) && f.quoteStatus === 'accepted');
    const rest = calcQuotes({ otherQuotes: others(customer) });
    return rest.find(accepted) || rest[0] || null;
}

export const followsQuoteAmount = (customer, quote) => Math.abs((parseFloat(customer.quoteAmount) || 0) - calcQuoteTotal(quote)) < 0.01;

export function removeCalcQuote(customer, id) {
    const main = customer.calcConfig;
    if (!main || calcQuoteId(main) !== id) return { otherQuotes: others(customer).filter(q => calcQuoteId(q) !== id) };
    const next = nextMainQuote(customer);
    if (next) return makeMainQuote({ ...customer, calcConfig: null }, next.id);
    return {
        calcConfig: null,
        ...(followsQuoteAmount(customer, main) ? { quoteAmount: '' } : {}),
        ...(main.config?.state?.package && main.config.state.package === customer.packageType ? { packageType: '' } : {}),
    };
}

export function linkQuoteFiles(customer, id, files) {
    const pdf = files.find(f => /\.pdf$/i.test(f.name)) || files[0];
    const link = (q) => ({ ...q, quoteFileId: pdf.id, quoteFileIds: [...(q.quoteFileIds || []), ...files.map(f => f.id)] });
    if (customer.calcConfig && calcQuoteId(customer.calcConfig) === id) return { calcConfig: link(customer.calcConfig) };
    return { otherQuotes: others(customer).map(q => (calcQuoteId(q) === id ? link(q) : q)) };
}

const hasFile = (quote, fileId) => quote.quoteFileId === fileId || (quote.quoteFileIds || []).includes(fileId);

export function acceptedQuoteUpdates(customer, fileId) {
    const quote = others(customer).find(q => hasFile(q, fileId));
    return quote ? makeMainQuote(customer, calcQuoteId(quote)) : {};
}

export function preferMainFile(customer, files, last) {
    if (!last || !others(customer).some(q => hasFile(q, last.id))) return last;
    return files.find(f => f.id === customer.calcConfig?.quoteFileId) || last;
}

export const filesOfQuote = (customer, quote) => (customer?.files || []).filter(f => f.isQuote && hasFile(quote, f.id));

export const markReplaced = (customer, quote, id) => ({
    ...(customer.replacedQuotes || {}),
    ...Object.fromEntries(filesOfQuote(customer, quote).filter(f => f.storedPath).map(f => [f.storedPath, id])),
});

const extension = (path) => String(path).split('.').pop().toLowerCase();

export function followReplaced(attachments, customer, loose = false) {
    const list = attachments || [];
    const files = customer?.files || [];
    let changed = false;
    const next = list.map(a => {
        if (!a.path || a.doc || files.some(f => f.storedPath === a.path)) return a;
        const id = customer?.replacedQuotes?.[a.path];
        const same = (f) => f.storedPath && extension(f.storedPath) === extension(a.path);
        let found = null;
        if (id) {
            const quote = [customer.calcConfig, ...others(customer)].find(q => q && calcQuoteId(q) === id);
            if (quote) found = filesOfQuote(customer, quote).filter(same).pop();
        } else if (loose && a.quote) {
            const quotes = files.filter(f => f.isQuote && same(f));
            if (quotes.length === 1) found = quotes[0];
        }
        if (!found) return a;
        changed = true;
        return { ...a, name: found.name, path: found.storedPath };
    });
    return changed ? next.filter((a, i) => !a.path || next.findIndex(b => b.path === a.path) === i) : list;
}

export function updateCalcQuote(customer, id, quote) {
    const next = { ...quote, id };
    if (customer.calcConfig && calcQuoteId(customer.calcConfig) === id) return mainUpdates(next);
    return { otherQuotes: others(customer).map(q => (calcQuoteId(q) === id ? next : q)) };
}

function stateOfOffer(state, index) {
    const { offers, document, ...base } = state;
    const states = offers.states.map((s, i) => (i === offers.main ? base : s));
    return { ...states[index], ...(document ? { document } : {}), offers: { ...offers, main: index, states: states.map((s, i) => (i === index ? null : s)) } };
}

export const offerIndex = (quote) => quote?.config?.state?.offers?.main ?? -1;

export const quoteOfFile = (customer, fileId) => calcQuotes(customer).find(q => hasFile(q, fileId)) || null;

const filesLeft = (customer, quote, fileId) => (customer.files || []).filter(f => f.id !== fileId && hasFile(quote, f.id));

export function quoteRemovedWithFile(customer, fileId) {
    const quote = quoteOfFile(customer, fileId);
    return quote && !filesLeft(customer, quote, fileId).length ? quote : null;
}

export function removeQuoteFile(customer, fileId) {
    const files = (customer.files || []).filter(f => f.id !== fileId);
    const quote = quoteOfFile(customer, fileId);
    if (!quote) return { files };
    const left = filesLeft(customer, quote, fileId);
    if (!left.length) return { files, ...removeCalcQuote(customer, quote.id) };
    const link = (q) => {
        const main = left.find(f => f.id === q.quoteFileId) || left.filter(f => /\.pdf$/i.test(f.name)).pop() || left[left.length - 1];
        return { ...q, quoteFileId: main.id, quoteFileIds: left.map(f => f.id) };
    };
    if (quote.main) return { files, calcConfig: link(customer.calcConfig) };
    return { files, otherQuotes: others(customer).map(q => (calcQuoteId(q) === quote.id ? link(q) : q)) };
}

export function offerView(quote, index) {
    const offer = quote.offers?.[index];
    if (!offer || !quote.config?.state?.offers) return quote;
    const { quote: detail, hours, margin, summary } = offer;
    return { ...quote, quote: detail, hours, margin, config: { ...quote.config, summary, state: stateOfOffer(quote.config.state, index) } };
}

export function makeMainOffer(customer, id, index) {
    const chosen = index >= 0 ? chooseOffer(customer, id, index) : {};
    return { ...chosen, ...makeMainQuote({ ...customer, ...chosen }, id) };
}

export function chooseOffer(customer, id, index) {
    const pick = (quote) => offerView(quote, index);
    if (customer.calcConfig && calcQuoteId(customer.calcConfig) === id) return mainUpdates(pick(customer.calcConfig));
    return { otherQuotes: others(customer).map(q => (calcQuoteId(q) === id ? pick(q) : q)) };
}

export function findCalcQuote(customers, link, configName) {
    const owner = link && customers.find(c => c.id === link.customerId);
    const linked = owner && calcQuotes(owner).find(q => q.id === link.quoteId);
    if (linked) return { customer: owner, quote: linked };
    if (!configName) return null;
    for (const customer of customers) {
        const quote = calcQuotes(customer).find(q => q.configName === configName);
        if (quote) return { customer, quote };
    }
    return null;
}
