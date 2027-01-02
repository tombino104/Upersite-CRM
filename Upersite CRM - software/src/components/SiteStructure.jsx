import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { applyNodeChanges, Background, Controls, Handle, MarkerType, Position, ReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Check, Copy, LayoutGrid, Maximize2, Plus, Redo2, Sparkles, StickyNote, Trash2, Undo2, X } from 'lucide-react';
import {
    PAGE_STATES, PAGE_WIDTH, changeItem, cleanMap, defaultMap, isEmptyMap, itemHeight, layoutMap, mapProgress, mapToJson, mapToMarkdown, mapToMermaid, mapTree,
    newMemo, newPage, newSection, placeNew, readMap, removeItems, setPageState, setSections, tickSection, turnPage,
} from '../utils/siteMap';
import { generateId } from '../utils/ids';
import { askMap } from '../utils/siteAI';
import { download, downloadImage } from '../utils/siteFiles';
import { useUndo } from '../utils/useUndo';
import { SiteAsk, SiteImport, SiteMenu } from './SiteParts';

const Actions = createContext(null);
const pagesText = n => (n === 1 ? '1 pagina' : `${n} pagine`);

const toNodes = (map, old = []) => {
    const before = new Map(old.map(n => [n.id, n]));
    return placeNew(map).items.map(item => ({ ...(before.get(item.id) || {}), id: item.id, type: item.type, position: { x: item.x, y: item.y }, data: { item } }));
};

export default function SiteStructure({ map, onChange, name, model = false, narrow = false, tools = [], starts = [] }) {
    const { change, undo, redo, canUndo, canRedo } = useUndo(map, onChange);
    const [nodes, setNodes] = useState(() => toNodes(map));
    const [seen, setSeen] = useState(map);
    const [edgeId, setEdgeId] = useState(null);
    const [renaming, setRenaming] = useState(null);
    const [asking, setAsking] = useState(false);
    const [importing, setImporting] = useState(false);
    const [asList, setAsList] = useState(false);
    const [error, setError] = useState('');
    const flow = useRef(null);
    const box = useRef(null);
    const latest = useRef({ change, map });
    useEffect(() => { latest.current = { change, map, undo, redo }; });
    useEffect(() => {
        const key = e => {
            if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
            if (e.target !== document.body && !box.current?.contains(e.target)) return;
            if (e.target.closest('input, textarea, select')) return;
            e.preventDefault();
            if (e.shiftKey) latest.current.redo(); else latest.current.undo();
        };
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    }, []);

    if (seen !== map) {
        setSeen(map);
        setNodes(toNodes(map, nodes));
    }

    const empty = isEmptyMap(map);
    const progress = mapProgress(map);
    const picked = nodes.filter(n => n.selected);
    const selected = picked.length === 1 ? map.items.find(i => i.id === picked[0].id) : null;
    const edge = map.links.find(l => l.id === edgeId);
    const extra = new Set(mapTree(map).extra.map(l => l.id));
    const edges = map.links.map(l => ({
        id: l.id, source: l.from, target: l.to, label: l.label || undefined, type: 'smoothstep', selected: l.id === edgeId,
        markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 }, className: extra.has(l.id) ? 'st-extra' : '',
    }));

    const fit = () => setTimeout(() => flow.current?.fitView({ padding: 0.15, duration: 300, maxZoom: 1 }), 80);
    const select = id => { setEdgeId(null); setNodes(list => list.map(n => ({ ...n, selected: n.id === id }))); };
    const reveal = item => {
        const frame = box.current?.querySelector('.react-flow')?.getBoundingClientRect();
        if (!frame || !flow.current) return;
        const a = flow.current.flowToScreenPosition({ x: item.x, y: item.y });
        const b = flow.current.flowToScreenPosition({ x: item.x + PAGE_WIDTH, y: item.y + itemHeight(item) });
        if (a.x > frame.left && a.y > frame.top && b.x < frame.right && b.y < frame.bottom - 30) return;
        flow.current.setCenter(item.x + PAGE_WIDTH / 2, item.y + itemHeight(item) / 2, { zoom: flow.current.getZoom(), duration: 300 });
    };
    const addItem = (item, links = []) => {
        const next = placeNew({ items: [...map.items, item], links: [...map.links, ...links] });
        change(next);
        setTimeout(() => { select(item.id); reveal(next.items.find(i => i.id === item.id)); }, 60);
        setRenaming(item.id);
    };
    const centre = () => {
        const r = box.current?.querySelector('.react-flow')?.getBoundingClientRect();
        const at = r && flow.current ? flow.current.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 3 }) : { x: 0, y: 0 };
        while (map.items.some(i => Math.abs(i.x - at.x) < 30 && Math.abs(i.y - at.y) < 30)) { at.x += 40; at.y += 40; }
        return { x: Math.round(at.x), y: Math.round(at.y) };
    };
    const addChild = id => { const page = newPage(); addItem(page, [{ id: generateId(), from: id, to: page.id, label: '' }]); };
    const remove = ids => { change(removeItems(map, ids)); };
    const duplicate = item => addItem({ ...item, id: generateId(), title: item.type === 'page' ? `${item.title} (copia)` : item.title, x: item.x + 40, y: item.y + 40, sections: item.sections.map(s => ({ ...s, id: generateId() })) });
    const actions = {
        model, renaming, setRenaming, addChild,
        rename: (id, title) => { setRenaming(null); if (title.trim() && title.trim() !== map.items.find(i => i.id === id)?.title) change(changeItem(map, id, i => ({ ...i, title: title.trim() }))); },
        turn: id => change(turnPage(map, id)),
        tick: (id, section) => change(tickSection(map, id, section)),
    };

    const onConnect = ({ source, target }) => {
        if (source === target || map.links.some(l => l.from === source && l.to === target)) return;
        change({ ...map, links: [...map.links, { id: generateId(), from: source, to: target, label: '' }] });
    };
    const onConnectEnd = (event, state) => {
        if (state.isValid || !state.fromNode || state.toNode || !event.target.classList?.contains('react-flow__pane')) return;
        const point = event.changedTouches ? event.changedTouches[0] : event;
        const at = flow.current.screenToFlowPosition({ x: point.clientX, y: point.clientY });
        const page = newPage('Nuova pagina', { x: Math.round(at.x - PAGE_WIDTH / 2), y: Math.round(at.y) });
        const up = state.fromHandle?.type === 'target';
        addItem(page, [{ id: generateId(), from: up ? page.id : state.fromNode.id, to: up ? state.fromNode.id : page.id, label: '' }]);
    };
    const onPaneDouble = e => {
        if (!e.target.classList?.contains('react-flow__pane')) return;
        const at = flow.current.screenToFlowPosition({ x: e.clientX, y: e.clientY });
        addItem(newPage('Nuova pagina', { x: Math.round(at.x - PAGE_WIDTH / 2), y: Math.round(at.y) }));
    };
    const onDragStop = (_, __, moved) => {
        const at = new Map(moved.map(n => [n.id, n.position]));
        const same = map.items.every(i => !at.has(i.id) || (Math.round(at.get(i.id).x) === i.x && Math.round(at.get(i.id).y) === i.y));
        if (!same) change({ ...map, items: map.items.map(i => (at.has(i.id) ? { ...i, x: Math.round(at.get(i.id).x), y: Math.round(at.get(i.id).y) } : i)) });
    };
    const onDelete = ({ nodes: gone, edges: cut }) => {
        const rest = removeItems(map, gone.map(n => n.id));
        setEdgeId(null);
        change({ ...rest, links: rest.links.filter(l => !cut.some(c => c.id === l.id)) });
    };
    const onKeyDown = e => {
        if (e.target.closest('input, textarea, select')) return;
        if (e.key === 'Escape' && (picked.length || edgeId)) { e.stopPropagation(); select(null); }
    };
    const save = (kind) => {
        setError('');
        const file = `struttura - ${name}`;
        if (kind === 'json') download(mapToJson(map, name), `${file}.json`, 'application/json');
        if (kind === 'md') download(mapToMarkdown(map, name), `${file}.md`, 'text/markdown');
        if (kind === 'mermaid') download(mapToMermaid(map), `${file}.mmd`);
        if (kind === 'png') downloadImage(placeNew(map), file).catch(e => setError(e.message));
    };
    const replace = next => { change(next); fit(); };

    const bar = (
        <div className="st-bar">
            {!narrow && <button type="button" className="st-btn main" onClick={() => addItem(newPage('Nuova pagina', empty ? {} : asList ? {} : centre()))}><Plus size={14} aria-hidden="true" /> Pagina</button>}
            {!narrow && !asList && <button type="button" className="st-btn" onClick={() => addItem(newMemo(empty ? {} : centre()))}><StickyNote size={14} aria-hidden="true" /> Appunto</button>}
            {!narrow && <button type="button" className="st-btn" aria-pressed={asking} onClick={() => setAsking(!asking)}><Sparkles size={14} aria-hidden="true" /> AI</button>}
            {!narrow && !asList && <button type="button" className="st-btn" disabled={empty} onClick={() => replace(layoutMap(map))}><LayoutGrid size={14} aria-hidden="true" /> Riordina</button>}
            <button type="button" className="st-icon" title="Annulla" aria-label="Annulla" disabled={!canUndo} onClick={undo}><Undo2 size={16} /></button>
            <button type="button" className="st-icon" title="Ripeti" aria-label="Ripeti" disabled={!canRedo} onClick={redo}><Redo2 size={16} /></button>
            <span className="st-grow" />
            {error && <span className="st-hint bad">{error}</span>}
            {!model && !empty && <span className="st-hint">{progress.done} di {pagesText(progress.total)}</span>}
            {!narrow && <button type="button" className="st-btn" disabled={empty} onClick={() => setAsList(!asList)}>{asList ? 'Mappa' : 'Elenco'}</button>}
            <SiteMenu label="Altro" right items={[
                !narrow && { label: 'Importa (JSON o Markdown)', onPick: () => setImporting(true) },
                { heading: 'Esporta' },
                { label: 'JSON, per riaprirla qui', disabled: empty, onPick: () => save('json') },
                { label: 'Markdown, per Obsidian', disabled: empty, onPick: () => save('md') },
                { label: 'Mermaid, per draw.io ed Excalidraw', disabled: empty, onPick: () => save('mermaid') },
                { label: 'Immagine PNG', disabled: empty, onPick: () => save('png') },
                ...tools,
            ]} />
            {!narrow && !asList && <button type="button" className="st-icon" title="Schermo intero" aria-label="Schermo intero" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current.requestFullscreen?.())}><Maximize2 size={16} /></button>}
        </div>
    );

    return (
        <div className="st-map" ref={box} onKeyDown={onKeyDown}>
            {bar}
            {asking && <SiteAsk placeholder={empty ? 'Es. sito per un ristorante con menu e prenotazioni' : 'Es. aggiungi un blog e dividi i servizi in tre pagine'} onClose={() => setAsking(false)}
                onAsk={async (text, signal) => { const next = await askMap(() => latest.current.map, text, signal); latest.current.change(next); fit(); }} />}
            {importing && (
                <SiteImport title="Importa una struttura" accept=".json,.md,.txt,application/json,text/markdown,text/plain" onClose={() => setImporting(false)}
                    hint="Incolla il JSON esportato da qui, oppure un elenco con i trattini: una pagina per riga, le sottopagine rientrate."
                    count={text => pagesText(readMap(text).items.filter(i => i.type === 'page').length)}
                    actions={[{ label: empty ? 'Importa' : 'Sostituisci', onPick: text => replace(readMap(text)) }]} />
            )}
            {empty ? (
                <div className="st-empty">
                    <strong>Nessuna struttura</strong>
                    <span>{narrow ? 'Creala dal computer: qui segni a che punto sei.' : 'Parti da un esempio, da un tuo modello o chiedila all\'AI.'}</span>
                    {!narrow && (
                        <div className="st-row">
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => replace(defaultMap())}>Sito d'esempio</button>
                            {starts.map(s => <button key={s.id} type="button" className="btn btn-secondary btn-sm" onClick={() => replace(s.make())}>{s.name}</button>)}
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => addItem(newPage('Home'))}>Da zero</button>
                        </div>
                    )}
                </div>
            ) : narrow || asList ? <Outline map={map} actions={actions} readOnly={narrow} /> : (
                <div className="st-board">
                <div className="st-canvas" onDoubleClick={onPaneDouble}>
                    <Actions.Provider value={actions}>
                        <ReactFlow
                            nodes={nodes} edges={edges} nodeTypes={NODE_TYPES}
                            onInit={f => { flow.current = f; }}
                            onNodesChange={changes => setNodes(list => applyNodeChanges(changes.filter(c => c.type !== 'remove'), list))}
                            onNodeDragStop={onDragStop} onSelectionDragStop={(e, moved) => onDragStop(e, null, moved)}
                            onConnect={onConnect} onConnectEnd={onConnectEnd} onDelete={onDelete}
                            onEdgeClick={(_, e) => { select(null); setEdgeId(e.id); }} onNodeClick={(_, n) => { setEdgeId(null); setTimeout(() => { const item = latest.current.map.items.find(i => i.id === n.id); if (item) reveal(item); }, 300); }} onPaneClick={() => setEdgeId(null)}
                            deleteKeyCode={['Delete', 'Backspace']} zoomOnDoubleClick={false} minZoom={0.15} maxZoom={1.6}
                            fitView fitViewOptions={{ padding: 0.15, maxZoom: 1 }} proOptions={{ hideAttribution: true }}
                        >
                            <Background color="#D0D3D9" gap={24} size={1.2} variant="dots" />
                            <Controls showInteractive={false} />
                        </ReactFlow>
                    </Actions.Provider>
                    <span className="st-tip">Doppio clic: nuova pagina · trascina il pallino sotto una pagina per collegarla</span>
                </div>
                    {selected && <Panel key={selected.id} item={selected} model={model} onChange={fn => change(changeItem(map, selected.id, fn))} onState={state => change(setPageState(map, selected.id, state))}
                        onChild={() => addChild(selected.id)} onDuplicate={() => duplicate(selected)} onRemove={() => remove([selected.id])} onClose={() => select(null)} />}
                    {edge && (
                        <aside className="st-panel" aria-label="Collegamento">
                            <PanelHead title="Collegamento" onClose={() => setEdgeId(null)} />
                            <Field key={edge.id} label="Scritta sulla freccia" value={edge.label} onSave={label => change({ ...map, links: map.links.map(l => (l.id === edge.id ? { ...l, label } : l)) })} />
                            <button type="button" className="st-btn danger" onClick={() => { setEdgeId(null); change({ ...map, links: map.links.filter(l => l.id !== edge.id) }); }}><Trash2 size={13} aria-hidden="true" /> Elimina</button>
                        </aside>
                    )}
                </div>
            )}
        </div>
    );
}

function Title({ item, actions, area = false }) {
    const [draft, setDraft] = useState(item.title);
    const gone = useRef(false);
    const input = useRef(null);
    useEffect(() => {
        let tries = 0;
        const focus = () => { input.current?.focus({ preventScroll: true }); if (document.activeElement !== input.current && tries++ < 20) timer = setTimeout(focus, 25); };
        let timer = setTimeout(focus, 0);
        return () => clearTimeout(timer);
    }, []);
    const end = save => { if (gone.current) return; gone.current = true; if (save) actions.rename(item.id, draft); else actions.setRenaming(null); };
    const Tag = area ? 'textarea' : 'input';
    return (
        <Tag className="st-title-edit nodrag nowheel" ref={input} aria-label="Nome" value={draft} rows={area ? 3 : undefined} maxLength={area ? 1000 : 120} onFocus={e => e.target.select()} onChange={e => setDraft(e.target.value)} onBlur={() => end(true)}
            onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') end(false); if (e.key === 'Enter' && !area && !e.nativeEvent.isComposing) end(true); }} />
    );
}

function State({ item, actions }) {
    return <button type="button" className={`st-state nodrag ${item.state}`} title="Cambia stato" aria-label={`${item.title}: ${PAGE_STATES[item.state].label}. Cambia stato`} onClick={e => { e.stopPropagation(); actions.turn(item.id); }}>{PAGE_STATES[item.state].label}</button>;
}

function Sections({ item, actions }) {
    if (!item.sections.length) return null;
    return (
        <ul>
            {item.sections.map(s => (
                <li key={s.id} className={s.done && !actions.model ? 'done' : ''}>
                    {actions.model ? <span>{s.text}</span>
                        : <button type="button" role="checkbox" aria-checked={s.done} className="nodrag" onClick={e => { e.stopPropagation(); actions.tick(item.id, s.id); }}><i className={s.done ? 'on' : ''}>{s.done && <Check size={10} strokeWidth={4} aria-hidden="true" />}</i><span>{s.text}</span></button>}
                </li>
            ))}
        </ul>
    );
}

function PageNode({ data, selected }) {
    const actions = useContext(Actions);
    const { item } = data;
    return (
        <div className={`st-page ${actions.model ? '' : item.state}${selected ? ' on' : ''}`} style={{ width: PAGE_WIDTH, minHeight: itemHeight(item) }}>
            <Handle type="target" position={Position.Top} />
            <div className="st-page-title" onDoubleClick={() => actions.setRenaming(item.id)}>
                {actions.renaming === item.id ? <Title item={item} actions={actions} /> : <strong title={item.title}>{item.title}</strong>}
            </div>
            {!actions.model && <State item={item} actions={actions} />}
            <Sections item={item} actions={actions} />
            {item.note && <p title={item.note}>{item.note}</p>}
            <button type="button" className="st-plus nodrag" title="Aggiungi una sottopagina" aria-label={`Aggiungi una sottopagina a ${item.title}`} onClick={e => { e.stopPropagation(); actions.addChild(item.id); }}><Plus size={14} /></button>
            <Handle type="source" position={Position.Bottom} />
        </div>
    );
}

function MemoNode({ data, selected }) {
    const actions = useContext(Actions);
    const { item } = data;
    return (
        <div className={`st-memo${selected ? ' on' : ''}`} style={{ width: PAGE_WIDTH }} onDoubleClick={() => actions.setRenaming(item.id)}>
            <Handle type="target" position={Position.Top} />
            {actions.renaming === item.id ? <Title item={item} actions={actions} area /> : item.title}
            <Handle type="source" position={Position.Bottom} />
        </div>
    );
}

const NODE_TYPES = { page: PageNode, memo: MemoNode };

function PanelHead({ title, onClose }) {
    return <div className="st-panel-head"><strong>{title}</strong><button type="button" className="st-icon" aria-label="Chiudi" onClick={onClose}><X size={16} /></button></div>;
}

function Field({ label, value, onSave, area = false, max = 120 }) {
    const [draft, setDraft] = useState(null);
    const Tag = area ? 'textarea' : 'input';
    const end = () => { if (draft !== null && draft !== value) onSave(draft); setDraft(null); };
    return (
        <label>{label}
            <Tag className="input" rows={area ? 3 : undefined} maxLength={max} value={draft ?? value} onChange={e => setDraft(e.target.value)} onBlur={end}
                onKeyDown={e => { if (e.key === 'Enter' && !area) e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } }} />
        </label>
    );
}

function Panel({ item, model, onChange, onState, onChild, onDuplicate, onRemove, onClose }) {
    const page = item.type === 'page';
    const [text, setText] = useState('');
    const edit = (id, patch) => onChange(i => setSections(i, i.sections.map(s => (s.id === id ? { ...s, ...patch } : s))));
    const move = (index, by) => onChange(i => {
        const sections = [...i.sections];
        const to = index + by;
        if (to < 0 || to >= sections.length) return i;
        sections.splice(to, 0, sections.splice(index, 1)[0]);
        return { ...i, sections };
    });
    const add = e => {
        e.preventDefault();
        const found = text.split('\n').map(t => t.trim()).filter(Boolean);
        if (!found.length) return;
        onChange(i => setSections(i, [...i.sections, ...found.map(newSection)]));
        setText('');
    };
    return (
        <aside className="st-panel" aria-label={page ? 'Pagina' : 'Appunto'}>
            <PanelHead title={page ? 'Pagina' : 'Appunto'} onClose={onClose} />
            <Field label={page ? 'Nome' : 'Testo'} value={item.title} area={!page} max={page ? 120 : 1000} onSave={title => title.trim() && onChange(i => ({ ...i, title: title.trim() }))} />
            {page && !model && (
                <div className="st-states" role="group" aria-label="Stato">
                    {Object.entries(PAGE_STATES).map(([id, s]) => <button key={id} type="button" className={`${id}${item.state === id ? ' on' : ''}`} aria-pressed={item.state === id} onClick={() => onState(id)}>{s.label}</button>)}
                </div>
            )}
            {page && (
                <div className="st-sections">
                    <span>Sezioni, dall'alto in basso</span>
                    {item.sections.map((s, n) => (
                        <div key={s.id}>
                            {!model && <input type="checkbox" checked={s.done} aria-label={`${s.text} fatta`} onChange={() => edit(s.id, { done: !s.done })} />}
                            <SectionName value={s.text} onSave={value => edit(s.id, { text: value })} />
                            <button type="button" className="st-icon" title="Sposta su" aria-label={`Sposta su ${s.text}`} disabled={n === 0} onClick={() => move(n, -1)}>↑</button>
                            <button type="button" className="st-icon" title="Elimina" aria-label={`Elimina ${s.text}`} onClick={() => onChange(i => setSections(i, i.sections.filter(x => x.id !== s.id)))}><X size={13} /></button>
                        </div>
                    ))}
                    <form onSubmit={add}><input className="input" placeholder="+ Sezione, poi Invio" aria-label="Nuova sezione" maxLength={160} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } }} /></form>
                </div>
            )}
            {page && <Field label="Nota" value={item.note} area max={2000} onSave={note => onChange(i => ({ ...i, note }))} />}
            <div className="st-row">
                {page && <button type="button" className="st-btn" onClick={onChild}><Plus size={13} aria-hidden="true" /> Sottopagina</button>}
                <button type="button" className="st-btn" onClick={onDuplicate}><Copy size={13} aria-hidden="true" /> Duplica</button>
                <button type="button" className="st-btn danger" onClick={onRemove}><Trash2 size={13} aria-hidden="true" /> Elimina</button>
            </div>
        </aside>
    );
}

function SectionName({ value, onSave }) {
    const [draft, setDraft] = useState(null);
    const end = () => { if (draft !== null && draft.trim() && draft !== value) onSave(draft.trim()); setDraft(null); };
    return <input className="input" aria-label="Nome della sezione" maxLength={160} value={draft ?? value} onChange={e => setDraft(e.target.value)} onBlur={end} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } }} />;
}

function Outline({ map, actions, readOnly }) {
    const view = cleanMap(map);
    const { roots } = mapTree(view);
    const memos = view.items.filter(i => i.type === 'memo');
    const write = node => (
        <li key={node.page.id}>
            <div className="st-out">
                {!readOnly && actions.renaming === node.page.id ? <Title item={node.page} actions={actions} />
                    : readOnly ? <strong>{node.page.title}</strong> : <button type="button" className="st-text" title="Modifica" onClick={() => actions.setRenaming(node.page.id)}><strong>{node.page.title}</strong></button>}
                {!actions.model && <State item={node.page} actions={actions} />}
                {!readOnly && <button type="button" className="st-icon" title="Aggiungi una sottopagina" aria-label={`Aggiungi una sottopagina a ${node.page.title}`} onClick={() => actions.addChild(node.page.id)}><Plus size={14} /></button>}
            </div>
            <Sections item={node.page} actions={actions} />
            {node.page.note && <p className="st-hint">{node.page.note}</p>}
            {node.children.length > 0 && <ul className="st-tree">{node.children.map(write)}</ul>}
        </li>
    );
    return <div className="st-outline"><ul className="st-tree">{roots.map(write)}</ul>{memos.map(m => <p key={m.id} className="st-memo">{m.title}</p>)}</div>;
}
