// Abbonamenti ricorrenti: da una definizione (importo, frequenza, data di inizio) il CRM crea da solo
// le rate man mano che scadono, senza doverle inserire a mano.
//
// Una definizione sta nel cliente:  customer.subscriptions = [{ id, description, amount, frequency,
//   startDate, endDate, active, generatedUntil }]
// Le rate create sono normali rate del cliente (customer.installments) con id "sub-<id>-<data>":
// l'id è sempre lo stesso per la stessa scadenza, quindi anche se due parti (browser e server) le
// creano insieme non nascono doppioni.
//
// Funzioni pure, senza dipendenze: le usano sia il browser sia il server.

export const FREQUENCIES = {
    monthly: { months: 1, label: 'Ogni mese' },
    quarterly: { months: 3, label: 'Ogni 3 mesi' },
    semiannual: { months: 6, label: 'Ogni 6 mesi' },
    yearly: { months: 12, label: 'Ogni anno' },
}

// Quanti giorni prima della scadenza compare la rata (così arriva anche l'avviso "in scadenza")
export const HORIZON_DAYS = 30
// Tetto di sicurezza: un abbonamento sbagliato (es. inizio nel 1990) non deve creare migliaia di rate
export const MAX_NEW_PER_RUN = 60

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/

function parse(iso) {
    const m = ISO.exec(String(iso || ''))
    if (!m) return null
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
    const check = new Date(Date.UTC(y, mo - 1, d))
    return check.getUTCFullYear() === y && check.getUTCMonth() === mo - 1 && check.getUTCDate() === d ? { y, mo, d } : null
}

const pad = (n) => String(n).padStart(2, '0')
const fmt = (y, mo, d) => `${y}-${pad(mo)}-${pad(d)}`
const daysInMonth = (y, mo) => new Date(Date.UTC(y, mo, 0)).getUTCDate()

// Data di oggi (fuso del dispositivo) come AAAA-MM-GG
export function todayIso(now = new Date()) {
    return fmt(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

export function addDays(iso, days) {
    const p = parse(iso)
    if (!p) return null
    const t = new Date(Date.UTC(p.y, p.mo - 1, p.d + days))
    return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

// Scadenza numero n: sempre calcolata dalla data di inizio (il 31 gennaio → 28 febbraio → 31 marzo)
export function occurrence(startDate, frequency, n) {
    const p = parse(startDate)
    const step = FREQUENCIES[frequency]?.months
    if (!p || !step || !Number.isInteger(n) || n < 0) return null
    const total = p.mo - 1 + n * step
    const y = p.y + Math.floor(total / 12)
    const mo = (total % 12) + 1
    return fmt(y, mo, Math.min(p.d, daysInMonth(y, mo)))
}

const amountOf = (sub) => {
    const n = parseFloat(sub?.amount)
    return Number.isFinite(n) && n > 0 ? n : 0
}

export const isValidSubscription = (sub) =>
    !!sub && !!sub.id && amountOf(sub) > 0 && !!FREQUENCIES[sub.frequency] && !!parse(sub.startDate)

export const installmentId = (sub, dueDate) => `sub-${sub.id}-${dueDate}`

// Prossime scadenze (anche future) per mostrarle nell'elenco: date, senza creare nulla
export function upcomingDates(sub, fromIso, count = 3) {
    if (!isValidSubscription(sub)) return []
    const out = []
    for (let n = 0; out.length < count && n < 5000; n++) {
        const date = occurrence(sub.startDate, sub.frequency, n)
        if (sub.endDate && parse(sub.endDate) && date > sub.endDate) break
        if (date >= fromIso) out.push(date)
    }
    return out
}

// Rate da creare adesso per un cliente. Restituisce null se non c'è nulla da fare, altrimenti
// { installments: elenco completo aggiornato, subscriptions: elenco aggiornato, added: numero }.
export function dueInstallments(customer, today = todayIso(), horizonDays = HORIZON_DAYS) {
    const subs = Array.isArray(customer?.subscriptions) ? customer.subscriptions : []
    if (!subs.length) return null
    const limit = addDays(today, horizonDays)
    const existing = Array.isArray(customer.installments) ? customer.installments : []
    const known = new Set(existing.map(i => i?.id))
    const created = []
    let changed = false

    const nextSubs = subs.map(sub => {
        if (!sub || sub.active === false || !isValidSubscription(sub)) return sub
        let last = sub.generatedUntil && parse(sub.generatedUntil) ? sub.generatedUntil : null
        for (let n = 0; n < 5000 && created.length < MAX_NEW_PER_RUN; n++) {
            const date = occurrence(sub.startDate, sub.frequency, n)
            if (date > limit) break
            if (sub.endDate && parse(sub.endDate) && date > sub.endDate) break
            if (last && date <= last) continue
            const id = installmentId(sub, date)
            if (!known.has(id)) {
                known.add(id)
                created.push({ id, amount: String(sub.amount), dueDate: date, description: sub.description || 'Abbonamento', paid: false, subscriptionId: sub.id })
            }
            last = date
        }
        if (last !== (sub.generatedUntil || null)) { changed = true; return { ...sub, generatedUntil: last } }
        return sub
    })

    if (!created.length && !changed) return null
    return { installments: [...existing, ...created], subscriptions: nextSubs, added: created.length }
}
