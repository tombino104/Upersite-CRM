import { useState, useEffect, useCallback, useRef } from 'react';

import { undoBlocks } from '../utils/blockWorkflows';
import { templatesOf } from '../utils/mailTemplates';
import { sequencesOf } from '../utils/sequences';
import { saveData, syncWithFileSystem, pullServerChanges, SERVER_CHANGES_EVENT, defaultData, generateId } from '../utils/storage';
import { applyOpsToCustomers, applyOpsToLogs } from '../utils/engineMerge';

import { emit, WorkflowEventTypes } from '../utils/workflowEvents';

import { runWorkflow } from '../utils/workflowRunner';

import { customerToLead } from '../utils/leads';



// enabled: i dati si caricano dal server solo dopo il login (prima il server li rifiuta)
export function useCustomers(enabled = true) {

    const [customers, setCustomers] = useState([]);

    const [tags, setTags] = useState(defaultData.tags || []);

    const [events, setEvents] = useState(defaultData.events || []);

    const [chatHistory, setChatHistory] = useState(defaultData.chatHistory || []);

    const [aiUsageStats, setAiUsageStats] = useState(defaultData.aiUsageStats || { date: '', count: 0 });

    const [workflows, setWorkflows] = useState(defaultData.workflows || []);

    const [workflowLogs, setWorkflowLogs] = useState(defaultData.workflowLogs || []);

    const [userProfile, setUserProfile] = useState(defaultData.userProfile || {

        name: '',

        email: '',

        phone: '',

        company: '',

        role: '',

        photo: '',

        bio: '',

        preferences: {

            theme: 'light',

            language: 'it'

        }

    });

    const [settings, setSettings] = useState(defaultData.settings);

    const [hasSynced, setHasSynced] = useState(false);



    // Ref per accesso diretto nel runner (evita stale closures)

    const customersRef = useRef(customers);

    useEffect(() => { customersRef.current = customers; }, [customers]);

    const workflowsRef = useRef(workflows);

    useEffect(() => { workflowsRef.current = workflows; }, [workflows]);

    const isLoggedInRef = useRef(false);

    // Valori già nel file (salvati da qui o arrivati dal server): non vanno risalvati
    const savedRef = useRef([]);
    const fromServerRef = useRef(new WeakMap()); // valore con le modifiche del server → valore di prima



    const initStarted = useRef(false);

    useEffect(() => {

        if (!enabled || initStarted.current) return;

        initStarted.current = true;

        async function init() {

            const data = await syncWithFileSystem();

            setCustomers(data.customers || []);

            setTags(data.tags || defaultData.tags || []);

            setEvents(data.events || defaultData.events || []);

            setChatHistory(data.chatHistory || defaultData.chatHistory || []);

            // I "workflow a blocchi" della 2.15 tornano automazioni (o sequenze di email)
            const { workflows: automations, sequences } = undoBlocks(data.workflows || defaultData.workflows || [], templatesOf(data.settings));

            setWorkflows(automations);

            setWorkflowLogs(data.workflowLogs || defaultData.workflowLogs || []);

            // Reset AI usage count if date changed (midnight reset)

            const savedStats = data.aiUsageStats || defaultData.aiUsageStats;

            const today = new Date().toISOString().slice(0, 10);

            setAiUsageStats(savedStats.date === today ? savedStats : { date: today, count: 0 });

            const loaded = data.settings || defaultData.settings;

            setSettings(sequences.length ? { ...loaded, mailSequences: [...sequencesOf(loaded), ...sequences] } : loaded);

            setUserProfile(data.userProfile || defaultData.userProfile);

            setHasSynced(true);

        }

        init();

    }, [enabled]);





    // Debounced auto-save
    useEffect(() => {
        if (!hasSynced) return;
        const data = { customers, settings, tags, events, chatHistory, aiUsageStats, userProfile, workflows, workflowLogs };
        const values = Object.values(data);
        // Se sono cambiate solo cose arrivate dal server (già nel file) non si risalva
        const inFile = (value, i) => {
            let v = value;
            while (v !== savedRef.current[i] && fromServerRef.current.has(v)) v = fromServerRef.current.get(v);
            return v === savedRef.current[i];
        };
        const forget = () => values.forEach(v => fromServerRef.current.delete(v));
        if (values.every(inFile)) {
            forget();
            savedRef.current = values;
            return;
        }
        const timer = setTimeout(() => {
            forget();
            savedRef.current = values;
            saveData(data);
        }, 1000); // Save after 1 second of inactivity
        return () => clearTimeout(timer);
    }, [customers, settings, tags, events, chatHistory, aiUsageStats, userProfile, workflows, workflowLogs, hasSynced]);

    // ─── Automazioni a orario: girano sul server, qui si ricevono le loro modifiche ───
    useEffect(() => {
        if (!hasSynced) return;
        const onServerChanges = (event) => {
            const { ops } = event.detail;
            const merge = (apply) => (prev) => {
                const next = apply(prev, ops);
                if (next !== prev) fromServerRef.current.set(next, prev);
                return next;
            };
            customersRef.current = applyOpsToCustomers(customersRef.current, ops);
            setCustomers(merge(applyOpsToCustomers));
            setWorkflowLogs(merge(applyOpsToLogs));
        };
        const onVisible = () => { if (!document.hidden) pullServerChanges(); };
        window.addEventListener(SERVER_CHANGES_EVENT, onServerChanges);
        document.addEventListener('visibilitychange', onVisible);
        const timer = setInterval(pullServerChanges, 15000);
        return () => {
            clearInterval(timer);
            window.removeEventListener(SERVER_CHANGES_EVENT, onServerChanges);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [hasSynced]);



    // ─── Workflow Engine ───

    const triggerWorkflows = useCallback(async (eventType, eventPayload, onlyWorkflowId) => {

        console.log(`[WorkflowEngine] Evento ricevuto: ${eventType}`, eventPayload);

        // Parte dopo l'aggiornamento di stato che ha generato l'evento, non al suo interno
        await Promise.resolve();

        

        const activeWorkflows = workflowsRef.current.filter(wf =>

            wf.enabled !== false && wf.status !== 'broken' && (!onlyWorkflowId || wf.id === onlyWorkflowId)

        );

        

        console.log(`[WorkflowEngine] Workflow attivi: ${activeWorkflows.length}`);



        const matchingWorkflows = activeWorkflows.filter(wf => {

            const triggerNode = (wf.nodes || []).find(n => n.type === 'triggerNode');

            const matches = triggerNode && triggerNode.data?.eventType === eventType;

            if (triggerNode) {

                console.log(`[WorkflowEngine] Workflow "${wf.name}": trigger=${triggerNode.data?.eventType}, match=${matches}`);

            }

            return matches;

        });



        console.log(`[WorkflowEngine] Workflow matching: ${matchingWorkflows.length}`);



        if (matchingWorkflows.length === 0) {

            console.log(`[WorkflowEngine] Nessun workflow trovato per evento: ${eventType}`);

            return;

        }



        const appState = { isLoggedIn: isLoggedInRef.current, isUnlocked: isLoggedInRef.current };



        const crmActions = {

            updateCustomer: (id, updates) => {

                // Il ref si aggiorna subito: l'azione successiva deve vedere questa modifica
                customersRef.current = customersRef.current.map(c => c.id === id ? { ...c, ...updates } : c);

                setCustomers(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));

            },

            getCustomer: (id) => customersRef.current.find(c => c.id === id),

            getWorkflow: (id) => workflowsRef.current.find(w => w.id === id),

            triggerBackup: async () => {

                const mod = await import('../utils/storage');

                return mod.triggerAutoBackup();

            },

            exportBackup: async () => {

                const mod = await import('../utils/storage');

                mod.exportData();

            },

        };



        for (const wf of matchingWorkflows) {

            console.log(`[WorkflowEngine] Esecuzione workflow: ${wf.name}`);

            try {

                const log = await runWorkflow(wf, { type: eventType, ...eventPayload }, crmActions, appState);

                console.log(`[WorkflowEngine] Workflow "${wf.name}" completato: ${log.status}`, log);

                setWorkflowLogs(prev => [...prev.slice(-199), log]);

            } catch (err) {

                console.error(`[WorkflowEngine] Errore nel workflow ${wf.name}:`, err);

            }

        }

    }, []);



    // --- AUTOMATION RULES (LOGIC-BASED) ---

    const runAutomations = (customer, updates) => {

        let finalUpdates = { ...updates };

        const merged = { ...customer, ...updates };



        // RULE 1: Auto-Move Prospect -> In Lavorazione

        // Solo se non stiamo impostando esplicitamente lo stato a 'prospect' in questo aggiornamento

        if (merged.status === 'prospect' && updates.status !== 'prospect') {

            const hasNotes = (merged.notes && merged.notes.length > 0);

            // Preventivi (e i PDF di stima ROI allegati fino alla 2.13) non contano: il cliente deve ancora accettare

            const hasFiles = (merged.files || []).some(f => !f.isRoi && !f.isQuote);

            if (hasNotes || hasFiles) {

                finalUpdates.status = 'working';

            }

        }



        // RULE 2: Tag-Based Templates

        const TAG_TEMPLATES = {

            '#SitoWeb': ["Richiesta Loghi", "Setup Hosting", "Bozza Home Page", "Integrazione Google Search Console"],

            '#Social': ["Piano Editoriale", "Accessi Meta Business Suite", "Analisi Competitor"],

            '#Consulenza': ["Brief Iniziale", "Preparazione Report", "Fatturazione"]

        };



        const currentTags = merged.tags || [];

        const currentTodos = merged.todo || [];



        Object.entries(TAG_TEMPLATES).forEach(([triggerTag, templateTasks]) => {

            if (currentTags.includes(triggerTag) && currentTodos.length === 0) {

                const newTasks = templateTasks.map(text => ({

                    id: generateId(),

                    text,

                    priority: 'Media',

                    dueDate: '',

                    completed: false,

                    createdAt: new Date().toISOString(),

                    readAt: null,

                    subtasks: [],

                    description: '',

                    linkedFiles: [],

                    linkedNotes: [],

                    recurrence: 'none'

                }));

                finalUpdates.todo = [...(finalUpdates.todo || currentTodos), ...newTasks];

            }

        });



        // RULE 3: Payment-Task Sync

        if (updates.installments) {

            const previousInstallments = customer.installments || [];

            const newInstallments = updates.installments;



            // Check if any installment was just marked as paid

            newInstallments.forEach((inst, idx) => {

                const prev = previousInstallments[idx];

                if (inst.paid && (!prev || !prev.paid)) {

                    // Auto-complete tasks matching this amount

                    const amount = inst.amount || '';

                    if (amount) {

                        const completeRecursive = (tasks) => tasks.map(t => {

                            const match = t.text.includes(amount.toString());

                            if (match) return { ...t, completed: true, readAt: new Date().toISOString() };

                            if (t.subtasks) return { ...t, subtasks: completeRecursive(t.subtasks) };

                            return t;

                        });

                        finalUpdates.todo = completeRecursive(finalUpdates.todo || currentTodos);

                    }

                }

            });

        }



        return finalUpdates;

    };



    const addCustomer = useCallback((customer) => {

        const automated = runAutomations({ status: 'prospect', todo: [], notes: [], files: [], tags: [] }, customer);

        const finalCustomer = { ...customer, ...automated };

        customersRef.current = [...customersRef.current, finalCustomer];

        setCustomers(prev => [...prev, finalCustomer]);

        // Emetti evento per il workflow engine

        triggerWorkflows(WorkflowEventTypes.CUSTOMER_CREATED, { customer: finalCustomer, cliente: finalCustomer });

        if (finalCustomer.status === 'prospect' && finalCustomer.leadStage) {

            triggerWorkflows(WorkflowEventTypes.LEAD_CREATED, { customer: finalCustomer, cliente: finalCustomer, lead: customerToLead(finalCustomer) });

        }

    }, [triggerWorkflows]);



    const updateCustomer = useCallback((id, updates) => {

        setCustomers(prev => prev.map(c => {

            if (c.id === id) {

                const automatedUpdates = runAutomations(c, updates);

                const updated = { ...c, ...updates, ...automatedUpdates };

                customersRef.current = customersRef.current.map(x => x.id === id ? updated : x);



                // Emetti eventi specifici

                if (updates.status && updates.status !== c.status) {

                    triggerWorkflows(WorkflowEventTypes.CUSTOMER_STATUS_CHANGED, {

                        customer: updated, cliente: updated,

                        previousStatus: c.status, newStatus: updates.status,

                    });

                }

                // Pipeline commerciale: cambio di fase, vinto, perso

                if (updates.leadStage && updates.leadStage !== c.leadStage) {

                    const payload = { customer: updated, cliente: updated, lead: customerToLead(updated), previousStage: c.leadStage, newStage: updates.leadStage };

                    triggerWorkflows(WorkflowEventTypes.LEAD_STAGE_CHANGED, payload);

                    if (updates.leadStage === 'won') triggerWorkflows(WorkflowEventTypes.LEAD_WON, payload);

                }

                if (updates.archiveKind === 'lost' && c.archiveKind !== 'lost') {

                    triggerWorkflows(WorkflowEventTypes.LEAD_LOST, { customer: updated, cliente: updated, lead: customerToLead(updated) });

                }

                // Tag aggiunto

                if (updates.tags) {

                    const oldTags = c.tags || [];

                    const newTags = updates.tags || [];

                    newTags.filter(t => !oldTags.includes(t)).forEach(tag => {

                        triggerWorkflows(WorkflowEventTypes.TAG_ADDED, { customer: updated, cliente: updated, tag });

                    });

                    oldTags.filter(t => !newTags.includes(t)).forEach(tag => {

                        triggerWorkflows(WorkflowEventTypes.TAG_REMOVED, { customer: updated, cliente: updated, tag });

                    });

                }

                // Nota creata (rilevazione per ID, più robusta della lunghezza)

                if (updates.notes) {

                    const oldNoteIds = new Set((c.notes || []).map(n => n.id));

                    const newNotes = updates.notes.filter(n => n.id && !oldNoteIds.has(n.id));

                    newNotes.forEach(newNote => {

                        console.log(`[WorkflowEngine] Nuova nota rilevata: ${newNote.id}`);

                        triggerWorkflows(WorkflowEventTypes.NOTE_CREATED_ON_CUSTOMER, {

                            customer: updated, cliente: updated, note: newNote, nota: newNote,

                        });

                    });

                }

                // Task creato (rilevazione per ID, più robusta della lunghezza)

                if (updates.todo) {

                    const extractAllIds = (tasks) => {

                        const ids = [];

                        (tasks || []).forEach(t => {

                            ids.push(t.id);

                            if (t.subtasks) ids.push(...extractAllIds(t.subtasks));

                        });

                        return ids;

                    };

                    const oldTaskIds = new Set(extractAllIds(c.todo));

                    const findNewTasks = (tasks) => {

                        const newTasks = [];

                        (tasks || []).forEach(t => {

                            if (t.id && !oldTaskIds.has(t.id)) {

                                newTasks.push(t);

                            }

                            if (t.subtasks) newTasks.push(...findNewTasks(t.subtasks));

                        });

                        return newTasks;

                    };

                    const newTasks = findNewTasks(updates.todo);

                    console.log(`[WorkflowEngine] Nuovi task rilevati: ${newTasks.length}`);

                    newTasks.forEach(newTask => {

                        triggerWorkflows(WorkflowEventTypes.TASK_CREATED, {

                            customer: updated, cliente: updated, task: newTask,

                        });

                    });

                }

                // Task completato

                if (updates.todo) {

                    const findCompletedTasks = (oldTasks, newTasks) => {

                        const completed = [];

                        const oldMap = new Map();

                        const buildMap = (tasks) => {

                            (tasks || []).forEach(t => {

                                oldMap.set(t.id, t);

                                if (t.subtasks) buildMap(t.subtasks);

                            });

                        };

                        buildMap(oldTasks);

                        const checkCompleted = (tasks) => {

                            (tasks || []).forEach(t => {

                                const old = oldMap.get(t.id);

                                if (old && !old.completed && t.completed) {

                                    completed.push(t);

                                }

                                if (t.subtasks) checkCompleted(t.subtasks);

                            });

                        };

                        checkCompleted(newTasks);

                        return completed;

                    };

                    const completedTasks = findCompletedTasks(c.todo, updates.todo);

                    completedTasks.forEach(task => {

                        console.log(`[WorkflowEngine] Task completato: ${task.id}`);

                        triggerWorkflows(WorkflowEventTypes.TASK_COMPLETED, {

                            customer: updated, cliente: updated, task: task,

                        });

                    });

                }

                // Pagamento registrato

                if (updates.installments) {

                    const prevInst = c.installments || [];

                    const newInst = updates.installments || [];

                    newInst.forEach((inst, idx) => {

                        const prev = prevInst[idx];

                        if (inst.paid && (!prev || !prev.paid)) {

                            triggerWorkflows(WorkflowEventTypes.PAYMENT_REGISTERED, {

                                customer: updated, cliente: updated, payment: inst, pagamento: inst,

                            });

                        }

                    });

                }



                triggerWorkflows(WorkflowEventTypes.CUSTOMER_UPDATED, { customer: updated, cliente: updated });

                return updated;

            }

            return c;

        }));

    }, [triggerWorkflows]);



    const deleteCustomer = useCallback((id) => {

        const customer = customersRef.current.find(c => c.id === id);

        setCustomers(prev => prev.filter(c => c.id !== id));

        if (customer) {

            triggerWorkflows(WorkflowEventTypes.CUSTOMER_DELETED, { customer, cliente: customer });

        }

    }, [triggerWorkflows]);



    // Accetta un oggetto da unire o una funzione (impostazioni attuali) => oggetto da unire
    const updateSettings = useCallback((newSettings) => {

        setSettings(prev => ({ ...prev, ...(typeof newSettings === 'function' ? newSettings(prev) : newSettings) }));

    }, []);



    const updateTags = useCallback((newTags) => {

        setTags(newTags);

    }, []);



    const updateEvents = useCallback((newEvents) => {

        setEvents(newEvents);

    }, []);



    const updateChatHistory = useCallback((newHistory) => {

        setChatHistory(newHistory);

    }, []);



    const updateAiUsageStats = useCallback((newStats) => {

        setAiUsageStats(newStats);

    }, []);



    const updateUserProfile = useCallback((newProfile) => {

        setUserProfile(newProfile);

    }, []);



    // ─── Workflow CRUD ───

    const saveWorkflow = useCallback((workflow) => {

        setWorkflows(prev => {

            const idx = prev.findIndex(w => w.id === workflow.id);

            if (idx >= 0) {

                const updated = [...prev];

                updated[idx] = workflow;

                return updated;

            }

            return [...prev, workflow];

        });

    }, []);



    const deleteWorkflow = useCallback((workflowId) => {

        setWorkflows(prev => prev.filter(w => w.id !== workflowId));

        setWorkflowLogs(prev => prev.filter(l => l.workflowId !== workflowId));

    }, []);



    const notifyLogin = useCallback(() => {

        isLoggedInRef.current = true;

        triggerWorkflows(WorkflowEventTypes.USER_LOGIN, { app: { isLoggedIn: true } });

        triggerWorkflows(WorkflowEventTypes.APP_STARTED, { app: { isLoggedIn: true } });

    }, [triggerWorkflows]);



    const notifyLogout = useCallback(() => {

        isLoggedInRef.current = false;

    }, []);



    return {

        customers, tags, settings, events, chatHistory, aiUsageStats, userProfile, hasSynced,

        workflows, workflowLogs,

        setCustomers,

        addCustomer, updateCustomer, deleteCustomer,

        updateSettings, updateTags, updateEvents,

        updateChatHistory, updateAiUsageStats, updateUserProfile,

        saveWorkflow, deleteWorkflow, setWorkflows, setWorkflowLogs,

        triggerWorkflows, notifyLogin, notifyLogout,

    };

}



export function useInactivityTimeout(timeoutMs, onTimeout) {

    const timerRef = useRef(null);



    const resetTimer = useCallback(() => {

        if (timerRef.current) clearTimeout(timerRef.current);

        timerRef.current = setTimeout(onTimeout, timeoutMs);

    }, [timeoutMs, onTimeout]);



    useEffect(() => {

        const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart'];

        events.forEach(e => window.addEventListener(e, resetTimer));

        resetTimer();

        return () => {

            events.forEach(e => window.removeEventListener(e, resetTimer));

            if (timerRef.current) clearTimeout(timerRef.current);

        };

    }, [resetTimer]);

}



export function useSearch(customers, query) {

    return customers.filter(c => {

        if (!query) return true;

        const rawTerms = query.toLowerCase().split(/\s+/).filter(t => t);



        const tagTerms = rawTerms

            .filter(t => t.startsWith('#') && t.length > 1)

            .map(t => t.slice(1));



        const textTerms = rawTerms.filter(t => !(t.startsWith('#') && t.length > 1));



        const tags = (c.tags || []).map(t => (t || '').toLowerCase());



        const allText = [

            c.name,

            c.company,

            c.email,

            ...(c.extraEmails || []),

            c.phone,

            c.status,

            c.packageType,

            ...(c.notes || []).map(n => n.text),

            ...(c.todo || []).map(t => t.text)

        ].filter(Boolean).join(' ').toLowerCase();



        const matchTagTerm = (term) => tags.some(t => t.toLowerCase().includes(term.toLowerCase()));



        // Explicit tag filters (#tag)

        const tagsOk = tagTerms.every(matchTagTerm);



        // General terms (match text OR tags)

        const textOk = textTerms.every(term =>

            allText.includes(term.toLowerCase()) ||

            matchTagTerm(term)

        );



        return tagsOk && textOk;

    });

}

