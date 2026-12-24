import { Fragment, useEffect, useRef, useState } from 'react';
import {
    ArrowDown, ArrowUp, BellRing, Check, CircleDot, CircleStop, Copy, DatabaseBackup, GripVertical, Hourglass, ListChecks, Mail, MessageCircleReply,
    NotebookPen, Plus, Split, Tag, Trash2, TrendingUp, X,
} from 'lucide-react';
import FieldText from '../FieldText';
import {
    AUTO_BRIEF, BLOCKS, BLOCK_BY_TYPE, PRIORITIES, STAGE_OPTIONS, STARTS, STATUS_OPTIONS, TESTS, WAIT_UNITS, WEEK_DAYS,
    blockProblem, blockText, copyBlocks, findBlock, insertBlock, moveBlock, newBlock, removeBlock, updateBlock,
} from '../../utils/flows';

// Costruzione di un workflow: i blocchi stanno in fila, dall'alto in basso, e si leggono come frasi.
// Con il "+" se ne aggiunge uno in quel punto; si spostano con le frecce o trascinandoli.

const ICONS = {
    email: Mail, reply: MessageCircleReply, wait: Hourglass, if: Split, task: ListChecks, notify: BellRing, note: NotebookPen,
    status: CircleDot, stage: TrendingUp, tag: Tag, backup: DatabaseBackup, stop: CircleStop,
};
export function BlockIcon({ type, size = 16 }) {
    const Icon = ICONS[type] || CircleStop;
    return <Icon size={size} aria-hidden="true" />;
}

const GROUPS = [...new Set(BLOCKS.map(b => b.group))];
const placeKey = at => `${at.parent || ''}:${at.branch || ''}:${at.index}`;

// ask: ancora da scegliere · any: anche "nessuno" è una scelta
function Select({ value, onChange, options, label, ask = false, any = '' }) {
    return (
        <select className="fe-in" value={value} aria-label={label} onChange={e => onChange(e.target.value)}>
            {(ask || any) && <option value="" disabled={ask}>{any || 'Scegli…'}</option>}
            {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
    );
}

function Amount({ value, onChange, label, placeholder }) {
    return <input className="fe-in num" type="number" inputMode="numeric" min="1" max="365" value={value} aria-label={label} placeholder={placeholder} onChange={e => onChange(e.target.value === '' ? '' : Number(e.target.value))} />;
}

function TagInput({ value, onChange, tags }) {
    return (
        <>
            <input className="fe-in" list="fe-tags" value={value} aria-label="Etichetta" placeholder="Etichetta" onChange={e => onChange(e.target.value)} />
            <datalist id="fe-tags">{tags.map(t => <option key={t} value={t} />)}</datalist>
        </>
    );
}

// ── Quando parte ──

export function StartEditor({ start, onChange, tags, customers }) {
    const what = STARTS.find(s => s.id === start.type) || STARTS[0];
    const set = changes => onChange({ ...start, ...changes });
    return (
        <div className="fe-start">
            <b>Quando parte</b>
            <div className="fe-line">
                <Select label="Quando parte" value={what.id} options={STARTS} onChange={type => onChange(type === 'time' ? { type, every: 'day', time: '09:00' } : { type, value: '' })} />
                {what.options && <Select label={what.field} value={start.value || ''} options={what.options} any={what.any} ask={!what.any} onChange={value => set({ value })} />}
                {what.id === 'tag' && <TagInput value={start.value || ''} tags={tags} onChange={value => set({ value })} />}
                {what.id === 'time' && (
                    <>
                        <Select label="Ogni quanto" value={start.every || 'day'} options={[{ id: 'day', label: 'Ogni giorno' }, { id: 'week', label: 'Ogni settimana' }, { id: 'month', label: 'Ogni mese' }]} onChange={every => set({ every, day: every === 'week' ? 'Lunedi' : '', dayOfMonth: every === 'month' ? 1 : '' })} />
                        {start.every === 'week' && <Select label="Giorno" value={start.day || ''} options={WEEK_DAYS.map(d => ({ id: d, label: d.replace(/di$/, 'dì') }))} onChange={day => set({ day })} />}
                        {start.every === 'month' && <span>il giorno <input className="fe-in num" type="number" inputMode="numeric" min="1" max="28" aria-label="Giorno del mese" value={start.dayOfMonth} onChange={e => set({ dayOfMonth: e.target.value === '' ? '' : Number(e.target.value) })} /></span>}
                        <span>alle <input className="fe-in" type="time" aria-label="Ora" value={start.time || ''} onChange={e => set({ time: e.target.value })} /></span>
                    </>
                )}
            </div>
            {what.id === 'time' && (
                <div className="fe-line">
                    <span>Lavora su</span>
                    <Select label="Su quale cliente" value={start.customerId || ''} options={customers.map(c => ({ id: c.id, label: c.name || c.company || 'Senza nome' }))} any="nessun cliente (backup, notifiche)" onChange={customerId => set({ customerId })} />
                </div>
            )}
            {what.id !== 'manual' && what.id !== 'time' && <small>Parte da solo. Puoi comunque applicarlo a mano a chi vuoi.</small>}
        </div>
    );
}

// ── Contenuto di un blocco ──

function BlockFields({ block, set, ed }) {
    const [more, setMore] = useState(!!block.details);
    switch (block.type) {
        case 'email': return (
            <>
                <div className="fe-line">
                    Prepara l&apos;email
                    <Select label="Modello" value={block.template} ask onChange={template => set({ template })}
                        options={[{ id: AUTO_BRIEF, label: 'Brief del suo pacchetto' }, ...ed.templates.map(t => ({ id: t.id, label: t.name }))]} />
                </div>
                <small>La trovi già scritta: parte solo quando premi Invia, poi il workflow va avanti.</small>
            </>
        );
        case 'reply': return (
            <>
                <div className="fe-line">Aspetta una risposta per <Amount label="Giorni" value={block.days} onChange={days => set({ days })} /> giorni</div>
                <div className="fe-line">
                    Se risponde
                    <Select label="Se risponde" value={block.then} options={[{ id: 'stop', label: 'il workflow finisce' }, { id: 'go', label: 'va avanti subito' }]} onChange={then => set({ then })} />
                </div>
                <small>Se non risponde, passa al blocco dopo.</small>
            </>
        );
        case 'wait': return (
            <>
                <div className="fe-line">
                    Aspetta <Amount label="Quanto" value={block.amount} onChange={amount => set({ amount })} />
                    <Select label="Unità" value={block.unit} options={WAIT_UNITS.map(u => ({ id: u.id, label: Number(block.amount) === 1 ? u.one : u.many }))} onChange={unit => set({ unit })} />
                </div>
                {block.unit !== 'hours' && <small>Riprende alle 9 di mattina.</small>}
            </>
        );
        case 'if': {
            const test = TESTS.find(t => t.id === block.test);
            return (
                <div className="fe-line">
                    Se il cliente
                    <Select label="Condizione" value={block.test} options={TESTS} onChange={id => set({ test: id, value: '' })} />
                    {test.options && <Select label="Valore" value={block.value} options={test.options} ask onChange={value => set({ value })} />}
                    {test.id === 'tag' && <TagInput value={block.value} tags={ed.tags} onChange={value => set({ value })} />}
                </div>
            );
        }
        case 'task': return (
            <>
                <FieldText single value={block.title} aria-label="Cosa c'è da fare" placeholder="Cosa c'è da fare? ( [ per inserire un dato )" onChange={title => set({ title })} />
                <div className="fe-line">
                    Priorità <Select label="Priorità" value={block.priority} options={PRIORITIES.map(p => ({ id: p, label: p }))} onChange={priority => set({ priority })} />
                    <span>scade dopo <Amount label="Giorni per la scadenza" placeholder="–" value={block.days} onChange={days => set({ days })} /> giorni</span>
                </div>
                <label className="fe-check"><input type="checkbox" checked={block.hold} onChange={e => set({ hold: e.target.checked })} /> Vai avanti solo quando l&apos;ho spuntato</label>
                {more ? <FieldText className="fe-text" value={block.details} aria-label="Dettagli" placeholder="Dettagli" onChange={details => set({ details })} />
                    : <button type="button" className="fe-link" onClick={() => setMore(true)}>Aggiungi dettagli</button>}
            </>
        );
        case 'notify': return <FieldText single value={block.text} aria-label="Testo della notifica" placeholder="Testo della notifica ( [ per inserire un dato )" onChange={text => set({ text })} />;
        case 'note': return <FieldText className="fe-text" value={block.text} aria-label="Testo della nota" placeholder="Testo della nota ( [ per inserire un dato )" onChange={text => set({ text })} />;
        case 'status': return <div className="fe-line">Cambia lo stato in <Select label="Stato" value={block.value} options={STATUS_OPTIONS} ask onChange={value => set({ value })} /></div>;
        case 'stage': return <div className="fe-line">Porta il prospect alla fase <Select label="Fase" value={block.value} options={STAGE_OPTIONS} ask onChange={value => set({ value })} /></div>;
        case 'tag': return (
            <div className="fe-line">
                <Select label="Metti o togli" value={block.mode} options={[{ id: 'add', label: 'Metti' }, { id: 'remove', label: 'Togli' }]} onChange={mode => set({ mode })} /> l&apos;etichetta
                <TagInput value={block.value} tags={ed.tags} onChange={value => set({ value })} />
            </div>
        );
        case 'backup': return <div className="fe-line">Copia tutti i dati nella cartella dei backup</div>;
        default: return <div className="fe-line">Il workflow finisce qui</div>;
    }
}

// ── "+" tra un blocco e l'altro ──

// L'elenco appena aperto si vede tutto, anche in fondo alla pagina
const showWhole = el => { el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };

function Place({ at, ed, big }) {
    const [over, setOver] = useState(false);
    const open = ed.adding === placeKey(at);
    const drop = e => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        ed.change(moveBlock(ed.blocks, ed.dragging, at));
        ed.setDragging('');
    };
    return (
        <div className={`fe-place${open ? ' open' : ''}${over ? ' over' : ''}${big ? ' big' : ''}`}
            onDragOver={e => { if (ed.dragging) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={ed.dragging ? drop : undefined}>
            <button type="button" className="fe-plus" title="Aggiungi un blocco qui" aria-label="Aggiungi un blocco qui" aria-expanded={open} onClick={() => ed.setAdding(open ? '' : placeKey(at))}>
                {open ? <X size={15} /> : <Plus size={15} />}{big && !open && <span>Aggiungi un blocco</span>}
            </button>
            {open && (
                <div className="fe-picker" ref={showWhole}>
                    {GROUPS.map(g => {
                        const list = BLOCKS.filter(b => b.group === g && !(ed.noCustomer && b.needs));
                        return list.length > 0 && (
                            <Fragment key={g}>
                                <h5>{g}</h5>
                                {list.map(b => (
                                    <button key={b.type} type="button" onClick={() => ed.add(at, b.type)}>
                                        <i className={`fe-icon ${b.type}`}><BlockIcon type={b.type} /></i><b>{b.label}</b>{b.hint && <span>{b.hint}</span>}
                                    </button>
                                ))}
                            </Fragment>
                        );
                    })}
                    {ed.noCustomer && <p>Per email, to-do e note scegli prima su quale cliente lavora, in «Quando parte».</p>}
                </div>
            )}
        </div>
    );
}

function Branches({ block, ed }) {
    const taken = ed.done[block.id]?.branch;
    return (
        <div className={`fe-branches${taken ? ' one' : ''}`}>
            {['yes', 'no'].filter(b => !taken || b === taken).map(branch => (
                <div key={branch}>
                    <h6>{branch === 'yes' ? 'Se sì' : 'Se no'}</h6>
                    <BlockList list={block[branch]} parent={block.id} branch={branch} ed={ed} />
                </div>
            ))}
        </div>
    );
}

function BlockCard({ block, at, last, ed }) {
    if (ed.done[block.id]) {
        return (
            <div className="fe-block done" id={`fe-${block.id}`}>
                <div className="fe-head"><i className="fe-icon"><Check size={16} /></i><div className="fe-body">{blockText(block, ed.templates)}</div></div>
                {block.type === 'if' && <Branches block={block} ed={ed} />}
            </div>
        );
    }
    const problem = blockProblem(block, ed.templates) || (ed.noCustomer && BLOCK_BY_TYPE[block.type].needs ? 'Scegli su quale cliente lavora, in «Quando parte»' : '');
    // In cima o in fondo a un ramo la freccia lo porta fuori dal "Se"
    const outer = ed.placeOf(at.parent);
    const up = at.index > at.first ? { ...at, index: at.index - 1 } : at.first || ed.done[at.parent] ? null : outer;
    const down = !last ? { ...at, index: at.index + 2 } : outer && { ...outer, index: outer.index + 1 };
    const tool = (label, Icon, onClick, off) => <button type="button" title={label} aria-label={label} disabled={off} onClick={onClick}><Icon size={15} /></button>;
    return (
        <div className={`fe-block${ed.dragging === block.id ? ' dragging' : ''}`} id={`fe-${block.id}`}>
            <div className="fe-head">
                <i className={`fe-icon ${block.type}`}><BlockIcon type={block.type} /></i>
                <div className="fe-body">
                    <BlockFields block={block} ed={ed} set={changes => ed.change(updateBlock(ed.blocks, block.id, changes))} />
                    {problem && ed.showProblems && <em role="alert">{problem}</em>}
                </div>
                <div className="fe-tools">
                    {tool('Sposta su', ArrowUp, () => ed.move(block.id, up), !up)}
                    {tool('Sposta giù', ArrowDown, () => ed.move(block.id, down), !down)}
                    {tool('Duplica', Copy, () => ed.change(insertBlock(ed.blocks, { ...at, index: at.index + 1 }, copyBlocks([block])[0])))}
                    {tool('Togli', Trash2, () => ed.change(removeBlock(ed.blocks, block.id)))}
                    <span className="fe-grip" draggable title="Trascina" aria-hidden="true"
                        onDragStart={e => {
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', '');
                            e.dataTransfer.setDragImage(e.currentTarget.closest('.fe-block'), 20, 20);
                            ed.setAdding('');
                            setTimeout(() => ed.setDragging(block.id));
                        }}
                        onDragEnd={() => ed.setDragging('')}><GripVertical size={15} /></span>
                </div>
            </div>
            {block.type === 'if' && <Branches block={block} ed={ed} />}
        </div>
    );
}

function BlockList({ list, parent = null, branch = '', ed }) {
    // Quello che è già successo non si tocca: si aggiunge solo dopo
    const first = list.reduce((n, b, i) => (ed.done[b.id] ? i + 1 : n), 0);
    const place = index => ({ parent, branch, index, first });
    return (
        <div className="fe-list">
            {list.map((block, i) => (
                <Fragment key={block.id}>
                    {i >= first && <Place at={place(i)} ed={ed} />}
                    <BlockCard block={block} at={place(i)} last={i === list.length - 1} ed={ed} />
                </Fragment>
            ))}
            <Place at={place(list.length)} ed={ed} big={!parent || !list.length} />
        </div>
    );
}

// Dove sta un blocco: { parent, branch, index }
function whereIs(blocks, id, parent = null, branch = '') {
    for (const [index, block] of blocks.entries()) {
        if (block.id === id) return { parent, branch, index };
        const inside = block.type === 'if' && (whereIs(block.yes, id, block.id, 'yes') || whereIs(block.no, id, block.id, 'no'));
        if (inside) return inside;
    }
    return null;
}

// done: blocchi già fatti ({ id: esito }), quando si personalizza un workflow in corso · noCustomer: parte a orario senza un cliente
export default function FlowEditor({ blocks, onChange, templates, tags, done = {}, noCustomer = false, showProblems = false }) {
    const [adding, setAdding] = useState(blocks.length ? '' : '::0');
    const [dragging, setDragging] = useState('');
    const added = useRef('');

    // Il blocco appena aggiunto (o spostato) resta sotto gli occhi, pronto da scrivere
    useEffect(() => {
        if (!added.current) return;
        const box = document.getElementById(`fe-${added.current.id}`);
        box?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        if (added.current.focus && window.matchMedia('(pointer: fine)').matches) box?.querySelector('select, textarea, input')?.focus({ preventScroll: true });
        added.current = '';
    });

    const ed = {
        blocks, change: onChange, templates, tags, done, noCustomer, showProblems, adding, setAdding, dragging, setDragging,
        placeOf: id => (id ? whereIs(blocks, id) : null),
        move: (id, at) => { added.current = { id }; onChange(moveBlock(blocks, id, at)); },
        add: (at, type) => {
            const block = newBlock(type);
            added.current = { id: block.id, focus: true };
            setAdding('');
            onChange(insertBlock(blocks, at, block));
        },
    };
    return <div className={`fe${dragging && findBlock(blocks, dragging) ? ' moving' : ''}`}><BlockList list={blocks} ed={ed} /></div>;
}
