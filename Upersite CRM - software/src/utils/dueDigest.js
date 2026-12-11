// Cosa scade: attività (todo) e rate di tutti i clienti non archiviati. Funzione pura, usata dal server
// per le notifiche push e per il server MCP.
//
// Una scadenza "vicina" è entro `nearDays` giorni da oggi. Le date sono stringhe AAAA-MM-GG (anche
// con l'ora dopo: si guardano solo i primi 10 caratteri).

const day = (value) => String(value || '').slice(0, 10)

function addDaysIso(iso, days) {
    const [y, m, d] = iso.split('-').map(Number)
    const t = new Date(Date.UTC(y, m - 1, d + days))
    return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`
}

export function buildDigest(data, today, nearDays = 3) {
    const limit = addDaysIso(today, nearDays)
    const todos = []
    const payments = []

    const walk = (customer, tasks) => {
        for (const t of tasks || []) {
            const due = day(t.dueDate)
            if (due && !t.completed && due <= limit) {
                todos.push({ customerId: customer.id, customer: customer.name || '', id: t.id, text: t.text || '', due, overdue: due < today })
            }
            if (Array.isArray(t.subtasks) && t.subtasks.length) walk(customer, t.subtasks)
        }
    }

    for (const c of data?.customers || []) {
        if (c.archivedAt) continue
        walk(c, c.todo)
        for (const i of c.installments || []) {
            const due = day(i.dueDate)
            if (due && !i.paid && due <= limit) {
                payments.push({ customerId: c.id, customer: c.name || '', id: i.id, amount: parseFloat(i.amount) || 0, description: i.description || '', due, overdue: due < today })
            }
        }
    }
    const byDue = (a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0)
    return { todos: todos.sort(byDue), payments: payments.sort(byDue) }
}

// Testo breve per la notifica: "2 attività (1 scaduta) · 1 rata in scadenza"
export function digestSummary(digest) {
    const parts = []
    const { todos, payments } = digest
    if (todos.length) {
        const late = todos.filter(t => t.overdue).length
        parts.push(`${todos.length} attività${late ? ` (${late} ${late === 1 ? 'scaduta' : 'scadute'})` : ''}`)
    }
    if (payments.length) {
        const late = payments.filter(p => p.overdue).length
        parts.push(`${payments.length} ${payments.length === 1 ? 'rata' : 'rate'}${late ? ` (${late} ${late === 1 ? 'scaduta' : 'scadute'})` : ' in scadenza'}`)
    }
    return parts.join(' · ')
}
