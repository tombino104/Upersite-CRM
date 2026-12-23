// Automazioni a orario (e a intervallo): girano qui, sul server, anche con il CRM chiuso nel browser.
// Le automazioni legate agli eventi (cliente creato, todo completato, …) restano nel browser,
// dove l'evento succede.
import { runWorkflow } from '../src/utils/workflowRunner.js'
import { dueWorkflows, TICK_MS, CATCH_UP_MS } from '../src/utils/workflowSchedule.js'
import { MAX_LOGS } from '../src/utils/engineMerge.js'
import { dueInstallments, todayIso } from '../src/utils/subscriptions.js'

// Quante scritture del motore si ricordano per aggiornare le finestre del CRM rimaste indietro.
// Restano solo in memoria: contengono dati dei clienti, che sul disco sono cifrati.
const MAX_JOURNAL = 2000

// store: { read() → dati o null, write(dati), revision(), backup(), exportCopy() }
// hooks.digest(data, now): chiamata a ogni controllo (es. notifiche push delle scadenze)
export function createScheduler(store, hooks = {}) {
  const journal = [] // { from, to, ops }

  // Lettura, modifica e scrittura senza pause in mezzo: nessun salvataggio può infilarsi
  function change(mutate) {
    const from = store.revision()
    const data = store.read()
    if (!data) return false
    const op = mutate(data)
    if (!op) return false
    store.write(data)
    journal.push({ from, to: store.revision(), ops: [op] })
    if (journal.length > MAX_JOURNAL) journal.splice(0, journal.length - MAX_JOURNAL)
    return true
  }

  // Modifiche fatte dal motore a partire da una certa revisione, se tra quella e la versione
  // attuale del file ha scritto solo il motore. Altrimenti null.
  function changesSince(revision) {
    const current = store.revision()
    if (revision === current) return { revision: current, ops: [] }
    const start = journal.findIndex(e => e.from === revision)
    if (start < 0) return null
    const ops = []
    let at = revision
    for (let i = start; i < journal.length; i++) {
      if (journal[i].from !== at) return null
      ops.push(...journal[i].ops)
      at = journal[i].to
    }
    return at === current ? { revision: current, ops } : null
  }

  const crmActions = {
    updateCustomer(id, updates) {
      change(data => {
        const index = (data.customers || []).findIndex(c => c.id === id)
        if (index < 0) return null
        const customer = data.customers[index]
        const before = Object.fromEntries(Object.keys(updates).map(k => [k, customer[k]]))
        data.customers[index] = { ...customer, ...updates }
        return { type: 'customer', id, before, after: updates }
      })
    },
    getCustomer: (id) => (store.read()?.customers || []).find(c => c.id === id),
    getWorkflow: (id) => (store.read()?.workflows || []).find(w => w.id === id),
    triggerBackup: async () => store.backup(),
    exportBackup: async () => store.exportCopy(),
  }

  const running = new Set()
  const intervalBase = new Map() // id → ultimo avvio a intervallo (o prima volta che è stata vista)
  let startedAt = null
  let lastCheck = null
  let timer = null

  async function run({ id, name, eventType, payload }) {
    const workflow = crmActions.getWorkflow(id)
    if (!workflow) return
    running.add(id)
    try {
      const log = await runWorkflow(workflow, { type: eventType, ...payload }, crmActions,
        { server: true, isLoggedIn: false, isUnlocked: false })
      change(data => {
        data.workflowLogs = [...(data.workflowLogs || []).slice(-(MAX_LOGS - 1)), log]
        return { type: 'log', log }
      })
      console.log(`[CRM] Automazione "${name}": ${log.status}${log.error ? ` (${log.error})` : ''}`)
    } catch (e) {
      console.error(`[CRM] Automazione "${name}" non riuscita: ${e.message}`)
    } finally {
      running.delete(id)
    }
  }

  // Orario già eseguito (prima di un riavvio, o da una vecchia finestra del CRM). Recuperando
  // un orario precedente all'avvio si salta anche l'automazione modificata dopo quell'orario
  function alreadyHandled(data, item) {
    const [h, m] = String(item.payload.scheduledTime).split(':').map(Number)
    const [y, mo, d] = item.payload.scheduledDate.split('-').map(Number)
    const at = new Date(y, mo - 1, d, h, m).getTime()
    const workflow = (data.workflows || []).find(w => w.id === item.id)
    if (at <= startedAt?.getTime() && new Date(workflow?.updatedAt || 0).getTime() > at) return true
    return (data.workflowLogs || []).some(l =>
      l.workflowId === item.id && l.triggeredBy === item.eventType && new Date(l.startedAt).getTime() >= at)
  }

  // Abbonamenti ricorrenti: una volta al giorno (e all'avvio) si creano le rate che stanno per scadere
  let subscriptionsDay = null
  function applySubscriptions(data, now) {
    const today = todayIso(now)
    if (subscriptionsDay === today) return
    subscriptionsDay = today
    let added = 0
    for (const customer of data.customers || []) {
      if (customer.archivedAt || !Array.isArray(customer.subscriptions) || !customer.subscriptions.length) continue
      const result = dueInstallments(customer, today)
      if (!result) continue
      crmActions.updateCustomer(customer.id, { installments: result.installments, subscriptions: result.subscriptions })
      added += result.added
    }
    if (added) console.log(`[CRM] Abbonamenti: create ${added} rate in scadenza`)
  }

  function tick(now = new Date()) {
    try {
      const data = store.read()
      if (!data) { lastCheck = now; return }
      try { applySubscriptions(data, now) } catch (e) { console.error(`[CRM] Abbonamenti non aggiornati: ${e.message}`) }
      try { Promise.resolve(hooks.digest?.(data, now)).catch(e => console.error(`[CRM] Notifiche push non inviate: ${e.message}`)) } catch (e) { console.error(`[CRM] Notifiche push non inviate: ${e.message}`) }
      const lastRun = (id) => {
        const log = [...(data.workflowLogs || [])].reverse()
          .find(l => l.workflowId === id && l.triggeredBy === 'schedule.interval')
        const logged = log ? new Date(log.startedAt).getTime() : 0
        if (!intervalBase.has(id)) intervalBase.set(id, logged || now.getTime())
        return Math.max(intervalBase.get(id), logged)
      }
      const due = dueWorkflows(data.workflows, { now, lastCheck, startedAt, lastRun })
      lastCheck = now
      for (const item of due) {
        if (running.has(item.id)) continue
        if (item.eventType === 'schedule.interval') intervalBase.set(item.id, now.getTime())
        else if (alreadyHandled(data, item)) continue
        run(item)
      }
    } catch (e) {
      console.error(`[CRM] Controllo delle automazioni non riuscito: ${e.message}`)
    }
  }

  function start() {
    if (timer) return
    startedAt = new Date()
    // All'avvio si recuperano gli orari saltati nell'ultima ora (es. riavvio per un aggiornamento)
    lastCheck = new Date(startedAt.getTime() - CATCH_UP_MS)
    timer = setInterval(() => tick(), TICK_MS)
    timer.unref?.()
    setTimeout(() => tick(), 2000).unref?.()
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    console.log(`[CRM] Automazioni a orario attive sul server · fuso ${zone} · ora ${startedAt.toLocaleString('it-IT')}`)
  }

  function stop() {
    clearInterval(timer)
    timer = null
  }

  return { start, stop, tick, changesSince, updateCustomer: crmActions.updateCustomer }
}
