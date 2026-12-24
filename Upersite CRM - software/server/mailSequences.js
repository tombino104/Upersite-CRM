// Sequenze: più email già scritte che partono da sole, a distanza di qualche giorno. Le scrive l'utente in Email → Sequenze.
// Avviandone una nascono subito tutte le sue email, già programmate: da lì in poi sono normali email di mail.js, legate da
//   seq: { run, id, name, step, total, days, time }  (run: questo avvio · days: giorni dopo la precedente · time: a che ora)
//   afterId: l'email precedente · stopOnReply: si ferma tutto se il cliente risponde
// Se un'email parte più tardi del previsto si spostano anche le successive, così le distanze restano quelle volute.
import crypto from 'crypto'
import { clockAfterDays, customerQuote, needsQuote } from '../src/utils/mailTemplates.js'

const MAX_STEPS = 20
const MAX_CUSTOMERS = 200
const HOUR_MS = 60 * 60 * 1000
const FIRST_HOUR = 8 // un'email rimandata non parte di notte
const LAST_HOUR = 20

const fail = (message, status = 400) => Object.assign(new Error(message), { status })
const iso = (time) => new Date(time).toISOString()
const isTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value))

// Giorno di `from` + N giorni, all'ora indicata (ora del server)
const dayAt = (from, days, time) => new Date(clockAfterDays(iso(from), days, undefined, time)).getTime()

// Email ancora da mandare: la sequenza è in corso finché ce n'è una
export const isWaiting = (item) => !['sent', 'stopped'].includes(item.status)

// Un'email che adesso non può partire (server spento, limite del giorno, Gmail scollegato…) riprova più tardi, di giorno
export function laterTry(item, now) {
  const next = now + HOUR_MS
  const hour = new Date(next).getHours()
  if (hour >= FIRST_HOUR && hour < LAST_HOUR) return iso(next)
  const time = isTime(item.seq?.time) ? item.seq.time : '09:00'
  const today = dayAt(next, 0, time)
  return iso(today > next ? today : dayAt(next, 1, time))
}

export function createSequences({ items, save, makeItem, check, account, findCustomer, firstDelay }) {
  const ofRun = (run) => items().filter(i => i.seq?.run === run).sort((a, b) => a.seq.step - b.seq.step)
  const activeOf = (customerId) => items().find(i => i.seq && String(i.customerId) === String(customerId) && isWaiting(i))

  function cleanSteps(steps) {
    if (!Array.isArray(steps) || !steps.length) throw fail('La sequenza è vuota: aggiungi almeno un\'email')
    if (steps.length > MAX_STEPS) throw fail(`Al massimo ${MAX_STEPS} email per sequenza`)
    return steps.map((step, i) => {
      const days = Math.round(Number(step?.days))
      if (!(days >= (i ? 1 : 0) && days <= 365)) throw fail(`Email ${i + 1}: scrivi quanti giorni aspettare`)
      return { days, subject: String(step.subject || ''), body: String(step.body || ''), attachments: step.attachments }
    })
  }

  // Le email di un cliente, pronte ma non ancora salvate. Errore se una non potrebbe partire (dato mancante, foto tolta…)
  function prepare(customer, { seq, steps, stopOnReply }, now) {
    const run = crypto.randomUUID()
    let previous = null
    let subject = ''
    return steps.map((step, i) => {
      // Oggetto vuoto: si risponde alla propria email precedente, nella stessa conversazione
      const own = !!step.subject.trim() || !previous
      const item = makeItem({ customer, subject: own ? step.subject : subject, body: step.body, attachments: step.attachments })
      if (own) subject = /^re\s*:/i.test(item.subject) ? item.subject : `Re: ${item.subject}`
      try { check(item) } catch (e) { throw fail(steps.length > 1 ? `email ${i + 1}: ${e.message.charAt(0).toLowerCase()}${e.message.slice(1)}` : e.message) }
      const at = step.days ? dayAt(previous ? new Date(previous.sendAt).getTime() : now, step.days, seq.time) : now + firstDelay
      previous = Object.assign(item, {
        status: 'scheduled', sendAt: iso(at), stopOnReply, templateName: seq.name,
        seq: { run, id: seq.id, name: seq.name, step: i + 1, total: steps.length, days: step.days, time: seq.time },
        ...(previous ? { afterId: previous.id } : {}),
      })
      return item
    })
  }

  // Avvia la sequenza su uno o più clienti. Chi non può riceverla viene saltato, con il motivo.
  function start(input, now = Date.now()) {
    const { ready, canRead } = account()
    if (!ready) throw fail('Collega prima Gmail: Email → Casella', 409)
    const stopOnReply = input.stopOnReply !== false
    if (stopOnReply && !canRead) throw fail('Ricollega Gmail in Email → Casella: senza poter leggere le risposte la sequenza non saprebbe quando fermarsi', 409)
    const steps = cleanSteps(input.steps)
    const seq = { id: String(input.sequenceId || '').slice(0, 60), name: String(input.name || '').trim().slice(0, 100) || 'Sequenza', time: isTime(input.time) ? input.time : '09:00' }
    const ids = [...new Set((Array.isArray(input.customerIds) ? input.customerIds : []).map(String))]
    if (!ids.length) throw fail('Scegli almeno un cliente')
    if (ids.length > MAX_CUSTOMERS) throw fail(`Al massimo ${MAX_CUSTOMERS} clienti alla volta`)
    const sendsQuote = steps.some(s => needsQuote(s.attachments))
    const quotes = input.quotes // l'ultimo preventivo che il browser ha già, cliente per cliente
    const started = []
    const skipped = []
    for (const id of ids) {
      const customer = findCustomer(id)
      const quote = customerQuote(customer)?.storedPath || ''
      let reason = ''
      // Il salvataggio del browser arriva un attimo dopo: non deve partire il preventivo di prima
      const unsaved = !customer || (!!quotes && String(quotes[id] || '') !== quote)
      if (!customer) reason = 'non è ancora salvato nel CRM'
      else if (customer.archivedAt) reason = 'è archiviato'
      else if (activeOf(id)) reason = `ha già in corso «${activeOf(id).seq.name}»`
      else if (sendsQuote && !quote && !unsaved) reason = 'manca il preventivo'
      else if (unsaved) reason = 'le ultime modifiche non sono ancora salvate'
      else {
        try { items().push(...prepare(customer, { seq, steps, stopOnReply }, now)); started.push(id) } catch (e) { reason = e.message }
      }
      if (reason) skipped.push({ customerId: id, reason, ...(unsaved ? { unsaved: true } : {}) })
    }
    if (started.length) save()
    return { started, skipped }
  }

  // Ferma: le email non ancora partite si tolgono, quelle inviate restano nello storico
  function stop(run) {
    const list = ofRun(run)
    if (!list.length) throw fail('Sequenza non trovata: ricarica la pagina', 404)
    if (list.some(i => i.status === 'sending')) throw fail('Un\'email è in partenza: riprova tra poco', 409)
    // Di un'email incerta va ancora controllato se è partita
    const gone = new Set(list.filter(i => isWaiting(i) && i.status !== 'uncertain').map(i => i.id))
    for (const item of list) if (!gone.has(item.id)) item.seq.ended = true
    return gone
  }

  // Dopo un invio: le successive non arrivano prima dei giorni previsti
  function replan(sent) {
    let last = new Date(sent.sentAt).getTime()
    for (const item of ofRun(sent.seq.run)) {
      if (item.seq.step <= sent.seq.step) continue
      if (item.status === 'scheduled') {
        const at = dayAt(last, item.seq.days, item.seq.time)
        if (at > new Date(item.sendAt).getTime()) item.sendAt = iso(at)
        delete item.retryAt
      }
      last = new Date(item.sendAt || last).getTime()
    }
  }

  return { start, stop, replan }
}
