// Workflow a blocchi: qui si eseguono, anche con il CRM chiuso. I blocchi sono descritti in src/utils/flows.js.
//
// Applicando un workflow a un cliente nasce un percorso, con la sua copia dei blocchi. Vive tutto sul server, in
// crm_flows.json (cifrato come i dati). Le attese sono date e ore scritte nel file: riavvii e browser chiuso non contano.
// Le email non partono mai da sole: si prepara la bozza e il percorso aspetta che l'utente la invii.
//
// Stati di un percorso: active · paused · done (arrivato in fondo) · stopped (fermato)
// run.waiting, quando il blocco attuale non è finito: { blockId, type, … }
//   time { until } · reply { since, until } · email { mailId, sendAt } · task { taskId } · fix { text, reason }: serve l'utente
import crypto from 'crypto'
import { AUTO_BRIEF, blocksProblem, cleanBlocks, eachBlock, findBlock, flowProblems, isAutomatic, needsYou, nextBlock } from '../src/utils/flows.js'
import { isInPipeline, stageOf, stageProbability } from '../src/utils/leads.js'
import { fillTemplate, templatesOf } from '../src/utils/mailTemplates.js'
import { localDateString } from '../src/utils/taskRecurrence.js'
import { dueWorkflows, CATCH_UP_MS } from '../src/utils/workflowSchedule.js'

const MAX_ENDED = 500
const MAX_TIMED = 10 // percorsi a orario già finiti che si tengono, per workflow
const MAX_STEPS = 100 // blocchi di fila in un solo giro
const MAX_CHAIN = 3 // un workflow che ne fa partire un altro, che ne fa partire un altro…
const MANY_CHANGES = 25 // più schede cambiate insieme: è un'importazione o un ripristino, non il lavoro di tutti i giorni
const PENDING_MS = 10 * 60 * 1000
const MORNING = 9 // le attese a giorni finiscono alle 9, non in piena notte

const fail = (message, status = 400) => Object.assign(new Error(message), { status })
const iso = (time) => new Date(time).toISOString()
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export function waitUntil(now, amount, unit) {
  if (unit === 'hours') return iso(now + amount * 3600000)
  const date = new Date(now)
  date.setDate(date.getDate() + amount * (unit === 'weeks' ? 7 : 1))
  date.setHours(MORNING, 0, 0, 0)
  return iso(date.getTime())
}

function findTask(tasks, id) {
  for (const t of tasks || []) {
    if (t.id === id) return t
    const inside = findTask(t.subtasks, id)
    if (inside) return inside
  }
  return null
}

// store: { read() → oggetto o null, write(oggetto) } · readData(): dati del CRM · updateCustomer(id, campi)
// mail: email (mail.js) · backup() → { success, error } · notify({ title, body, tag }): avviso push
export function createFlows({ store, readData, updateCustomer, mail, backup, notify = () => {}, dataRevision = () => '' }) {
  let state = null
  let running = false
  let again = false
  let soonTimer = null
  let changes = 0
  let lastCheck = null
  const started = Date.now()
  const events = [] // { type, value, customerId } arrivati da fuori (email ricevute)
  const touched = new Map() // schede cambiate da un percorso → quanti workflow ci sono già in fila

  function load() {
    if (state) return state
    const saved = store.read() // se il file non si legge ci si ferma: riscriverlo vuoto cancellerebbe i percorsi
    state = { runs: Array.isArray(saved?.runs) ? saved.runs : [], seen: saved?.seen || null, fired: saved?.fired || {}, pending: Array.isArray(saved?.pending) ? saved.pending : [] }
    return state
  }
  const save = () => { changes += 1; store.write(state) }
  const revision = () => `${started.toString(36)}-${changes}-${dataRevision()}`
  const customersOf = (data) => data?.customers || []
  const findCustomer = (id, data = readData()) => customersOf(data).find(c => String(c.id) === String(id))
  const push = (message) => Promise.resolve(notify(message)).catch(() => {})
  const findRun = (id) => {
    const run = load().runs.find(r => r.id === id)
    if (!run) throw fail('Workflow non trovato: ricarica la pagina', 404)
    return run
  }
  const isOpen = (run) => run.status === 'active' || run.status === 'paused'

  // ── Avvio ──

  function checkBlocks(blocks, data = readData()) {
    if (!blocks.length) throw fail('Il workflow è vuoto: aggiungi almeno un blocco')
    const problem = blocksProblem(blocks, templatesOf(data?.settings))
    if (problem) throw fail(`Un blocco è da completare. ${problem}`)
  }

  function begin({ workflowId, name, blocks, customerId, trigger, depth = 0 }, now) {
    const clean = cleanBlocks(blocks)
    checkBlocks(clean)
    if (customerId && load().runs.some(r => isOpen(r) && r.workflowId === workflowId && String(r.customerId) === String(customerId))) throw fail('È già in corso con questo cliente', 409)
    const run = {
      id: crypto.randomUUID(), workflowId: String(workflowId || '').slice(0, 64), name: String(name || 'Workflow').slice(0, 120), customerId: customerId || null,
      trigger, depth, blocks: clean, done: {}, waiting: null, status: 'active', note: '', startedAt: iso(now), updatedAt: iso(now),
    }
    load().runs.push(run)
    return run
  }

  function end(run, status, note, now) {
    Object.assign(run, { status, note: note || '', waiting: null, endedAt: iso(now), updatedAt: iso(now) })
  }

  // Dal browser: si applica a uno o più clienti. Un cliente appena creato può non essere ancora arrivato sul server.
  async function start({ workflowId, name, blocks, customerIds }) {
    const now = Date.now()
    const data = readData()
    const result = { started: [], skipped: [] }
    if (!Array.isArray(customerIds) || !customerIds.length || customerIds.length > 500) throw fail('Scegli almeno un cliente')
    checkBlocks(cleanBlocks(blocks), data)
    for (const customerId of new Set(customerIds.map(String))) {
      const customer = findCustomer(customerId, data)
      const request = { workflowId, name, blocks, customerId, trigger: 'manual' }
      if (!customer) { load().pending.push({ ...request, until: iso(now + PENDING_MS) }); result.started.push(customerId); continue }
      try { begin({ ...request, customerId: customer.id }, now); result.started.push(customerId) } catch (e) { result.skipped.push({ customerId, reason: e.message }) }
    }
    if (result.skipped.length && !result.started.length) throw fail(result.skipped[0].reason, 409)
    save()
    await tick()
    return result
  }

  function startPending(data, now) {
    if (!load().pending.length) return
    state.pending = state.pending.filter(p => {
      const customer = findCustomer(p.customerId, data)
      if (!customer) return new Date(p.until).getTime() > now
      try { begin({ ...p, customerId: customer.id }, now) } catch { /* già in corso */ }
      return false
    })
    save()
  }

  // Fotografia delle schede: dalle differenze si capisce cosa è successo, da qualunque parte sia stato fatto
  const lookOf = (c) => ({
    s: c.status || '', g: c.status === 'prospect' ? stageOf(c) : c.leadStage === 'won' ? 'won' : '', p: c.packageType || '', t: [...(c.tags || [])].sort(),
    i: (c.installments || []).filter(i => i.paid).map(i => String(i.id ?? '')).sort(),
  })

  function detect(data, now) {
    const seen = {}
    for (const c of customersOf(data)) seen[c.id] = lookOf(c)
    const before = load().seen
    if (before && same(before, seen)) return
    state.seen = seen
    save()
    if (!before) return // prima volta: quello che c'è già non fa partire niente
    const found = []
    const changed = new Set()
    for (const c of customersOf(data)) {
      const old = before[c.id]
      const look = seen[c.id]
      const add = (type, value = '') => { found.push({ type, value, customerId: c.id }); changed.add(c.id) }
      if (!old) {
        // Una scheda riapparsa da un backup non è un cliente nuovo
        if (now - new Date(c.createdAt || 0).getTime() < 24 * 3600000) { add('created'); if (look.p) add('package', look.p); look.t.forEach(t => add('tag', t)) }
        continue
      }
      if (look.s !== old.s) add('status', look.s)
      if (look.g && look.g !== old.g) add('stage', look.g)
      if (look.p && look.p !== old.p) add('package', look.p)
      look.t.filter(t => !old.t.includes(t)).forEach(t => add('tag', t))
      if (look.i.length > old.i.length) add('payment')
    }
    if (changed.size > MANY_CHANGES) { console.log(`[CRM] Workflow: ${changed.size} schede cambiate insieme, nessun avvio automatico`); return }
    events.push(...found)
  }

  // Quelli ancora da completare non partono
  const flowsOf = (data) => (data.workflows || []).filter(w => Array.isArray(w.blocks) && w.enabled !== false && isAutomatic(w) && !flowProblems(w, templatesOf(data.settings)).length)

  function startAutomatic(data, now) {
    const flows = flowsOf(data)
    let any = false
    for (const event of events.splice(0)) {
      const customer = findCustomer(event.customerId, data)
      if (!customer || customer.archivedAt) continue
      const depth = (touched.get(String(customer.id)) ?? -1) + 1
      for (const flow of flows) {
        if (flow.start.type !== event.type || (flow.start.value && flow.start.value !== event.value)) continue
        if (depth > MAX_CHAIN) { console.log('[CRM] Workflow: troppi avvii a catena, mi fermo'); continue }
        try { begin({ workflowId: flow.id, name: flow.name, blocks: flow.blocks, customerId: customer.id, trigger: event.type, depth }, now); any = true } catch { /* già in corso con questo cliente */ }
      }
    }
    touched.clear()
    if (any) save()
  }

  // Orari fissi: stesso calendario delle automazioni a orario
  const TIMED = { day: 'schedule.daily', week: 'schedule.weekly', month: 'schedule.monthly' }
  function startTimed(data, now) {
    const since = lastCheck ?? started - CATCH_UP_MS
    lastCheck = now
    const flows = flowsOf(data).filter(f => f.start.type === 'time')
    const due = dueWorkflows(flows.map(f => ({ id: f.id, name: f.name, nodes: [{ type: 'triggerNode', data: { eventType: TIMED[f.start.every] || TIMED.day, eventConfig: f.start } }] })),
      { now: new Date(now), lastCheck: new Date(since), startedAt: new Date(started), lastRun: () => 0 })
    for (const item of due) {
      const flow = flows.find(f => f.id === item.id)
      const slot = `${item.payload.scheduledDate}T${item.payload.scheduledTime}`
      // Già partito a quest'ora (prima di un riavvio), oppure creato o cambiato dopo quell'ora
      if (state.fired[flow.id] >= slot || new Date(flow.updatedAt || 0).getTime() > new Date(slot).getTime()) continue
      state.fired[flow.id] = slot
      try { begin({ workflowId: flow.id, name: flow.name, blocks: flow.blocks, customerId: flow.start.customerId || null, trigger: 'time' }, now) } catch { /* ancora in corso */ }
      save()
    }
  }

  // ── Un blocco ──

  const change = (run, customer, updates) => { touched.set(String(customer.id), Math.max(run.depth || 0, touched.get(String(customer.id)) ?? 0)); updateCustomer(customer.id, updates) }

  // Restituisce { done: { text, … }, finish? } se il blocco è finito, altrimenti { waiting }
  async function perform(run, block, customer, data, now) {
    const waiting = run.waiting
    const words = { customer: customer || {}, packageId: customer?.packageType || '', signature: mail.account().signature, me: mail.account().me }
    const fill = (text) => fillTemplate(text, words, { empty: true })
    const own = `wf-${run.id}-${block.id}` // sempre lo stesso: se il server si ferma a metà, il to-do non si duplica
    const needCustomer = () => { if (!customer) throw fail('Questo blocco lavora su un cliente') }

    switch (block.type) {
      case 'email': {
        needCustomer()
        const item = waiting?.mailId ? mail.item(waiting.mailId) : mail.ofFlow(run.id, block.id)
        if (item) {
          if (item.status === 'sent') return { done: { text: `Inviata a ${item.to}`, at: item.sentAt, mailId: item.id } }
          if (item.status === 'stopped') return { done: { text: 'Non inviata: il cliente ha risposto', mailId: item.id } }
          return { waiting: { type: 'email', mailId: item.id, sendAt: ['scheduled', 'sending'].includes(item.status) ? item.sendAt : '' } }
        }
        if (waiting?.mailId || waiting?.reason === 'deleted') return { waiting: { type: 'fix', reason: 'deleted', text: 'Hai eliminato questa email.' } }
        const templates = templatesOf(data.settings)
        const template = block.template === AUTO_BRIEF ? templates.find(t => t.kind === 'brief' && t.packageId === customer.packageType) : templates.find(t => t.id === block.template)
        if (!template) {
          if (block.template !== AUTO_BRIEF) throw fail('Il modello di questa email non c\'è più: personalizza e scegline un altro.')
          throw Object.assign(fail(customer.packageType ? 'Non c\'è un modello di brief per il suo pacchetto.' : 'Scegli il pacchetto nella scheda: serve per mandare il brief giusto.'), { reason: customer.packageType ? '' : 'package' })
        }
        const draft = mail.prepare({ customer, template, flow: { runId: run.id, blockId: block.id, name: run.name } })
        push({ title: 'Upersite CRM · workflow', body: `Email pronta per ${customer.name || 'un cliente'}: controllala e inviala.`, tag: `flow-${run.id}` })
        return { waiting: { type: 'email', mailId: draft.id, sendAt: '' } }
      }
      case 'reply': {
        needCustomer()
        // Dall'ultima email partita (anche se l'hai mandata tu a mano), oppure dall'inizio del percorso
        const last = mail.lastSent(customer.id)
        const since = last && last.sentAt > run.startedAt ? last.sentAt : run.startedAt
        if (mail.repliedSince(customer.id, since)) return { done: { text: 'Ha risposto', replied: true }, finish: block.then === 'go' ? '' : 'Il cliente ha risposto: ora tocca a te.' }
        if (last?.bounced && last.sentAt > run.startedAt) throw fail('L\'email non è stata consegnata: controlla l\'indirizzo e mandala di nuovo.')
        const from = waiting?.from || iso(now)
        const until = waitUntil(new Date(from).getTime(), block.days, 'days')
        // Prima di dire "non ha risposto" si guarda la posta
        if (now >= new Date(until).getTime() && await mail.canTellReplies(now)) {
          if (mail.repliedSince(customer.id, since)) return { done: { text: 'Ha risposto', replied: true }, finish: block.then === 'go' ? '' : 'Il cliente ha risposto: ora tocca a te.' }
          return { done: { text: 'Nessuna risposta' } }
        }
        return { waiting: { type: 'reply', since, from, until } }
      }
      case 'wait': {
        const from = waiting?.from || iso(now)
        const until = waitUntil(new Date(from).getTime(), block.amount, block.unit)
        return now >= new Date(until).getTime() ? { done: { text: '' } } : { waiting: { type: 'time', from, until } }
      }
      case 'task': {
        needCustomer()
        const existing = findTask(customer.todo, own)
        if (waiting?.type === 'task') return existing && !existing.completed ? { waiting } : { done: { text: existing ? 'Fatto' : 'To-do tolto', taskId: own } }
        if (!existing) {
          const due = new Date(now)
          if (block.days !== '') due.setDate(due.getDate() + block.days)
          change(run, customer, {
            todo: [...(customer.todo || []), {
              id: own, text: fill(block.title) || 'To-do', priority: block.priority, dueDate: block.days === '' ? '' : localDateString(due), completed: false,
              createdAt: iso(now), readAt: null, subtasks: [], description: fill(block.details), linkedFiles: [], linkedNotes: [], recurrence: 'none', createdByWorkflow: true,
            }],
          })
        }
        return block.hold && !existing?.completed ? { waiting: { type: 'task', taskId: own } } : { done: { text: '', taskId: own } }
      }
      case 'note':
        needCustomer()
        if (!(customer.notes || []).some(n => n.id === own)) change(run, customer, { notes: [...(customer.notes || []), { id: own, text: fill(block.text), createdAt: iso(now), updatedAt: iso(now), createdByWorkflow: true }] })
        return { done: { text: '' } }
      case 'status':
        needCustomer()
        if (customer.status !== block.value) change(run, customer, { status: block.value })
        return { done: { text: '' } }
      case 'stage':
        needCustomer()
        if (!isInPipeline(customer)) return { done: { text: 'Non è un prospect: fase non cambiata' } }
        if (stageOf(customer) !== block.value) change(run, customer, { leadStage: block.value, leadProbability: stageProbability(block.value), leadUpdatedAt: iso(now) })
        return { done: { text: '' } }
      case 'tag': {
        needCustomer()
        const tags = customer.tags || []
        const next = block.mode === 'remove' ? tags.filter(t => t !== block.value) : tags.includes(block.value) ? tags : [...tags, block.value]
        if (next.length !== tags.length) change(run, customer, { tags: next })
        return { done: { text: '' } }
      }
      case 'notify':
        push({ title: `Upersite CRM · ${run.name}`, body: fill(block.text), tag: `flow-${run.id}-${block.id}` })
        return { done: { text: '' } }
      case 'if':
        needCustomer()
        return { done: { branch: test(block, customer, run) ? 'yes' : 'no', text: '' } }
      case 'backup': {
        const result = await backup()
        return { done: result?.success === false ? { text: `Non riuscito: ${result.error || result.reason || 'errore'}`, failed: true } : { text: '' } }
      }
      default:
        return { done: { end: true, text: '' } }
    }
  }

  function test(block, customer, run) {
    switch (block.test) {
      case 'status': return customer.status === block.value
      case 'package': return customer.packageType === block.value
      case 'tag': return (customer.tags || []).includes(block.value)
      case 'email': return !!String(customer.email || '').trim()
      case 'unpaid': return (customer.installments || []).some(i => !i.paid && parseFloat(i.amount) > 0)
      default: return mail.repliedSince(customer.id, run.startedAt)
    }
  }

  // Va avanti finché può. Ogni passo si salva subito, così un riavvio riprende da lì.
  async function advance(run, now) {
    for (let steps = 0; steps < MAX_STEPS && run.status === 'active'; steps++) {
      const data = readData()
      if (!data) return
      const customer = run.customerId ? findCustomer(run.customerId, data) : null
      if (run.customerId && !customer) { end(run, 'stopped', 'Il cliente non è più nel CRM.', now); save(); return }
      if (customer?.archivedAt) return // riprende se lo ripristini
      const block = nextBlock(run.blocks, run.done)
      if (!block) { end(run, 'done', run.note, now); save(); return }
      if (run.waiting && run.waiting.blockId !== block.id) run.waiting = null
      const before = run.waiting
      let result
      try { result = await perform(run, block, customer, data, now) } catch (e) { result = { waiting: { type: 'fix', text: e.message, reason: e.reason || '', from: before?.from } } }
      // Mentre si aspettava una risposta (backup, posta) l'utente può averlo fermato o cambiato
      if (run.status !== 'active' || !findBlock(run.blocks, block.id)) return
      if (result.waiting) {
        const waiting = JSON.parse(JSON.stringify({ ...result.waiting, blockId: block.id }))
        if (!same(before, waiting)) { Object.assign(run, { waiting, updatedAt: iso(now) }); save() }
        return
      }
      run.done[block.id] = { at: iso(now), ...result.done }
      Object.assign(run, { waiting: null, updatedAt: iso(now) })
      if (result.done.failed) run.note = result.done.text
      if (result.finish) end(run, 'done', result.finish, now)
      save()
    }
  }

  async function tick(now = Date.now()) {
    if (running) { again = true; return }
    running = true
    try {
      load()
      const data = readData()
      if (!data) return // dati non leggibili adesso: si riprova al prossimo giro
      startPending(data, now)
      detect(data, now)
      startAutomatic(data, now)
      startTimed(data, now)
      for (const run of state.runs.filter(r => r.status === 'active')) {
        try { await advance(run, now) } catch (e) { console.error(`[CRM] Workflow non riuscito: ${e.message}`) }
      }
      trim()
      if (touched.size) again = true // un percorso ha cambiato una scheda: può farne partire un altro
    } finally {
      running = false
      if (again) { again = false; soon() }
    }
  }

  // Chi ha appena salvato non aspetta il prossimo giro
  function soon() {
    if (soonTimer) return
    soonTimer = setTimeout(() => { soonTimer = null; tick().catch(e => console.error(`[CRM] Workflow non riusciti: ${e.message}`)) }, 150)
    soonTimer.unref?.()
  }

  // Se è appena cambiato qualcosa si va avanti adesso, così chi guarda vede già il risultato
  async function settle() {
    if (!soonTimer) return
    clearTimeout(soonTimer)
    soonTimer = null
    try { await tick() } catch (e) { console.error(`[CRM] Workflow non riusciti: ${e.message}`) }
  }

  function trim() {
    const ended = state.runs.filter(r => !isOpen(r)).sort((a, b) => b.endedAt.localeCompare(a.endedAt))
    const timed = {}
    const drop = new Set(ended.filter((r, i) => i >= MAX_ENDED || (!r.customerId && (timed[r.workflowId] = (timed[r.workflowId] || 0) + 1) > MAX_TIMED)).map(r => r.id))
    if (!drop.size) return
    state.runs = state.runs.filter(r => !drop.has(r.id))
    save()
  }

  // ── Comandi dal browser ──

  // Una bozza mai toccata sparisce con il suo blocco; se l'hai modificata resta nella posta
  const dropDraft = (run) => { if (run.waiting?.mailId) mail.dropUntouched(run.waiting.mailId) }

  const actions = {
    pause(run) { if (run.status === 'active') run.status = 'paused' },
    resume(run) { if (run.status === 'paused') Object.assign(run, { status: 'active', note: '' }) },
    stop(run) { if (isOpen(run)) { dropDraft(run); end(run, 'stopped', 'Fermato da te.', Date.now()) } },
    // Salta il blocco attuale: l'attesa finisce adesso, l'email non si manda
    skip(run) {
      const block = isOpen(run) && nextBlock(run.blocks, run.done)
      if (!block) return
      if (run.waiting?.sendAt) throw fail('L\'email è già programmata: annullala prima dalla posta', 409)
      dropDraft(run)
      run.done[block.id] = { at: iso(Date.now()), text: 'Saltato', skipped: true, ...(block.type === 'if' ? { branch: 'no' } : {}) }
      run.waiting = null
      run.status = 'active'
    },
    // Riprova il blocco da capo (es. ripreparare un'email eliminata)
    retry(run) { if (run.status === 'active') run.waiting = null },
  }
  async function act(id, action) {
    const run = findRun(id)
    if (!Object.hasOwn(actions, action)) throw fail('Non trovato', 404)
    actions[action](run)
    run.updatedAt = iso(Date.now())
    save()
    await tick()
  }

  // Personalizza per questo cliente: si cambia solo quello che deve ancora succedere
  async function edit(id, input) {
    const run = findRun(id)
    if (!isOpen(run)) throw fail('È già finito: applicalo di nuovo', 409)
    const blocks = cleanBlocks(input)
    for (const doneId of Object.keys(run.done)) if (!findBlock(blocks, doneId)) throw fail('Nel frattempo è andato avanti: riapri la personalizzazione', 409)
    eachBlock(run.blocks, b => { if (run.done[b.id]?.branch && !findBlock(blocks, b.id)) throw fail('Riapri la personalizzazione', 409) })
    checkBlocks(blocks)
    const current = nextBlock(run.blocks, run.done)
    const next = nextBlock(blocks, run.done)
    if (run.waiting && (next?.id !== current?.id || (next.type === 'email' && !same(next, current)))) {
      if (run.waiting.sendAt) throw fail('L\'email è già programmata: annullala prima dalla posta', 409)
      dropDraft(run)
      run.waiting = null
    }
    Object.assign(run, { blocks, updatedAt: iso(Date.now()) })
    save()
    await tick()
  }

  function remove(id) {
    const run = findRun(id)
    if (isOpen(run)) throw fail('Fermalo prima di toglierlo', 409)
    state.runs = state.runs.filter(r => r.id !== id)
    save()
  }

  // ── Quello che vede il browser ──

  function snapshot(customerId) {
    const data = readData()
    const archived = new Set(customersOf(data).filter(c => c.archivedAt).map(c => String(c.id)))
    const runs = load().runs.filter(r => !customerId || String(r.customerId) === String(customerId))
    return {
      revision: revision(), now: iso(Date.now()), tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      runs: runs.map(r => ({ ...r, archived: archived.has(String(r.customerId)) })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    }
  }
  function attention() {
    const archived = new Set(customersOf(readData()).filter(c => c.archivedAt).map(c => String(c.id)))
    return { count: load().runs.filter(r => needsYou(r) && !archived.has(String(r.customerId))).length }
  }

  // ── Backup ──

  const exportRuns = () => load().runs
  // Si aggiungono solo quelli che mancano, fermi: intanto può essere cambiato tutto. E le schede ripristinate non fanno partire niente.
  function importRuns(list) {
    const known = new Set(load().runs.map(r => r.id))
    const added = (Array.isArray(list) ? list : []).filter(r => r && typeof r.id === 'string' && Array.isArray(r.blocks) && !known.has(r.id))
    for (const r of added) state.runs.push({ ...r, blocks: cleanBlocks(r.blocks), done: r.done || {}, ...(r.status === 'active' ? { status: 'paused', note: 'Arriva da un backup: riprendilo se serve ancora.' } : {}) })
    state.seen = null
    save()
    return added.length
  }

  return {
    start, act, edit, remove, tick, soon, settle, snapshot, attention, revision, exportRuns, importRuns,
    received: (customerId) => { events.push({ type: 'reply', value: '', customerId }); soon() },
  }
}
