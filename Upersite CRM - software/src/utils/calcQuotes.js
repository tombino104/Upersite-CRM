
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

export const removeCalcQuote = (customer, id) => ({ otherQuotes: others(customer).filter(q => calcQuoteId(q) !== id) });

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

export function updateCalcQuote(customer, id, quote) {
    const next = { ...quote, id };
    if (customer.calcConfig && calcQuoteId(customer.calcConfig) === id) return mainUpdates(next);
    return { otherQuotes: others(customer).map(q => (calcQuoteId(q) === id ? next : q)) };
}

function stateOfOffer(state, index) {
    const { offers, ...base } = state;
    const states = offers.states.map((s, i) => (i === offers.main ? base : s));
    return { ...states[index], offers: { ...offers, main: index, states: states.map((s, i) => (i === index ? null : s)) } };
}

export const offerIndex = (quote) => quote?.config?.state?.offers?.main ?? -1;

export const quoteOfFile = (customer, fileId) => calcQuotes(customer).find(q => hasFile(q, fileId)) || null;

export function chooseOffer(customer, id, index) {
    const pick = (quote) => {
        const offer = quote.offers?.[index];
        if (!offer || !quote.config?.state?.offers) return quote;
        const { quote: detail, hours, margin, summary } = offer;
        return { ...quote, quote: detail, hours, margin, config: { ...quote.config, summary, state: stateOfOffer(quote.config.state, index) } };
    };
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
