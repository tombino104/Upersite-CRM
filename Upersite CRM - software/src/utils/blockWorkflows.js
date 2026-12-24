// La 2.15 aveva trasformato le automazioni in "workflow a blocchi". Qui si torna indietro, una volta sola, al caricamento:
// quelle fatte di sole azioni ridiventano automazioni a nodi, quelle con delle email diventano sequenze (Email → Sequenze).
// Le altre restano nei dati così come sono, senza girare: non si cancella niente.
import { generateId } from './ids.js';
import { DEFAULT_TEMPLATES } from './mailTemplates.js';
import { EventLabels } from './workflowEvents.js';

const FIELDS = { 'nome-completo': 'cliente.nome', nome: 'cliente.nome', attivita: 'cliente.azienda', azienda: 'cliente.azienda', mail: 'cliente.email', telefono: 'cliente.telefono', sito: 'cliente.website', oggi: 'data_corrente' };
const words = (text) => String(text || '').replace(/\[([a-z-]+)\]/g, (all, id) => (FIELDS[id] ? `{{${FIELDS[id]}}}` : all));

function triggerOf(start = {}) {
    if (start.type === 'created') return { eventType: 'customer.created', eventConfig: {} };
    if (start.type === 'payment') return { eventType: 'payment.registered', eventConfig: {} };
    if (start.type !== 'time') return null;
    const eventType = { day: 'schedule.daily', week: 'schedule.weekly', month: 'schedule.monthly' }[start.every];
    if (!eventType) return null;
    return { eventType, eventConfig: { time: start.time || '', ...(start.every === 'week' ? { day: start.day || '' } : {}), ...(start.every === 'month' ? { dayOfMonth: String(start.dayOfMonth || '') } : {}) } };
}

function actionOf(block) {
    switch (block.type) {
        case 'status': return { actionType: 'move_customer_status', config: { targetStatus: block.value } };
        case 'tag': return { actionType: block.mode === 'remove' ? 'remove_tag' : 'add_tag', config: { tag: block.value } };
        case 'note': return { actionType: 'create_note', config: { text: words(block.text) } };
        case 'backup': return { actionType: 'backup', config: {} };
        case 'task': return {
            actionType: 'create_task',
            config: { title: words(block.title), description: words(block.details), priority: block.priority || 'Media', ...(Number(block.days) > 0 ? { dueDateType: 'giorni', dueDateValue: String(block.days) } : { dueDateType: 'nessuna' }) },
        };
        default: return null;
    }
}

function toAutomation({ start, blocks, ...workflow }) {
    const trigger = triggerOf(start);
    const list = blocks.filter((b, i) => !(b.type === 'stop' && i === blocks.length - 1));
    const actions = list.map(actionOf);
    if (!trigger || !actions.length || actions.some(a => !a)) return null;
    const customer = start.customerId ? { customerId: start.customerId } : {};
    const nodes = [{ id: generateId(), type: 'triggerNode', data: { label: 'Trigger Evento', conditions: [], config: {}, ...trigger, eventLabel: EventLabels[trigger.eventType] } },
        ...actions.map(a => ({ id: generateId(), type: 'actionNode', data: { label: 'Azione CRM', conditions: [], ...a, config: { ...a.config, ...customer } } }))]
        .map((node, i) => ({ ...node, position: { x: 200, y: 80 + i * 150 } }));
    const edges = nodes.slice(1).map((node, i) => ({
        id: `e-${nodes[i].id}-${node.id}`, source: nodes[i].id, target: node.id, type: 'smoothstep', animated: true,
        markerEnd: { type: 'arrowclosed', width: 14, height: 14, color: '#98A09A' }, style: { stroke: '#98A09A', strokeWidth: 1.8 },
    }));
    return { executionConditions: { requireLogin: false, background: false }, ...workflow, nodes, edges };
}

const DAYS = { hours: 0, days: 1, weeks: 7 };

function toSequence(workflow, templates) {
    const steps = [];
    let days = 0;
    let stopOnReply = false;
    for (const block of workflow.blocks) {
        if (block.type === 'wait') days += Math.round((DAYS[block.unit] ?? 1) * (Number(block.amount) || 0));
        else if (block.type === 'reply') { days += Number(block.days) || 0; if (block.then !== 'go') stopOnReply = true; }
        else if (block.type === 'email') {
            const id = block.template === 'brief' ? 'brief-base' : block.template;
            const template = templates.find(t => t.id === id) || DEFAULT_TEMPLATES.find(t => t.id === id);
            steps.push({ id: generateId(), days, subject: template?.subject || '', body: template?.body || '', attachments: template?.attachments || [] });
            days = 0;
        }
    }
    return steps.length ? { id: workflow.id, name: workflow.name || 'Senza nome', time: '09:00', stopOnReply, steps } : null;
}

// → { workflows, sequences }: le automazioni e le sequenze da aggiungere (vuoto se non c'era niente da riportare indietro)
export function undoBlocks(workflows, templates = []) {
    const sequences = [];
    if (!(workflows || []).some(w => w.blocks && !w.nodes)) return { workflows, sequences };
    const result = [];
    for (const workflow of workflows) {
        if (!Array.isArray(workflow.blocks) || workflow.nodes) { result.push(workflow); continue; }
        const automation = toAutomation(workflow);
        const sequence = automation ? null : toSequence(workflow, templates);
        if (sequence) sequences.push(sequence);
        else result.push(automation || workflow);
    }
    return { workflows: result, sequences };
}
