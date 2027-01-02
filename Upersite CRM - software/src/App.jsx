import logoUrl from './assets/logo.svg';
import React, { useState, useCallback, useEffect, useRef, useMemo, memo, lazy, Suspense } from 'react';
import Login from './components/Login';
import StatsHeader from './components/StatsHeader';
import KanbanView from './components/KanbanView';
import ListView from './components/ListView';
import CalendarView from './components/CalendarView';
import CustomerDetail from './components/CustomerDetail';
import EarningsChartModal from './components/EarningsChartModal';
import OverdueModal from './components/OverdueModal';
import ClientListModal from './components/ClientListModal';
import SettingsModal from './components/SettingsModal';
import DataGridView from './components/DataGridView';
import GeminiChat from './components/GeminiChat';
import UserProfileModal from './components/UserProfileModal';
import TaskFilterModal from './components/TaskFilterModal';
import TicketDashboardModal from './components/TicketDashboardModal';
import AutomationEditor from './components/AutomationEditor/AutomationEditor';
import RecentTransactionsModal from './components/RecentTransactionsModal';
import CRMAnalyticsModal from './components/CRMAnalyticsModal';
import MonitorModal from './components/MonitorModal';
import FileViewer from './components/FileViewer';
import { quoteClient } from './utils/quickQuote';
import { calcQuoteId, quoteOfFile } from './utils/calcQuotes';
import CalculatorModal, { CUSTOMER_EXTERNAL_UPDATE } from './components/CalculatorModal';
import LeadsModal from './components/LeadsModal';
import ArchiveModal from './components/ArchiveModal';
import ToolboxModal from './components/ToolboxModal';
import MailToast from './components/MailToast';
import { useMailAlerts } from './utils/mailAlerts';
import { startSequence } from './utils/mailClient';
// La mappa (Leaflet) si carica solo quando la si apre
const MapModal = lazy(() => import('./components/MapModal'));
const RoiModal = lazy(() => import('./components/RoiModal'));
const QuickQuoteModal = lazy(() => import('./components/QuickQuoteModal'));
const WorkStatsModal = lazy(() => import('./components/WorkStatsModal'));
const MailModal = lazy(() => import('./components/MailModal'));
const SiteModels = lazy(() => import('./components/SiteModels'));
// Valori vuoti stabili: evitano di ridisegnare la mappa a ogni salvataggio
const EMPTY_OBJECT = {};
const EMPTY_LIST = [];
import FloatingDock from './components/FloatingDock';
import { setCalcNames } from './utils/calcListino';
import { setWorkedHours } from './utils/calcCosts';
import { resolveDock } from './components/dockItems.js';
import { TimerPill } from './components/WorkTimer';
import { LONG_TIMER_HOURS, runningTimers, serverNow, stoppedTimer, timerHours, timerStart } from './utils/workTimer';
import { formatHours } from './utils/timesheet';
import { useCustomers, useInactivityTimeout, useSearch } from './hooks/useCustomers';
import { exportData, importData, saveData, hasMasterPassword, triggerAutoBackup, SAVE_STATUS_EVENT, migrateQuotesToFolder, serverLogout } from './utils/storage';
import { migrateCustomersToMarkdown, NOTES_FORMAT } from './utils/noteMarkdown';
import { encryptPlainCredentials, clearCredentialKeys } from './utils/credentialVault';
import { APP_VERSION, formatVersionDisplay, copyVersionToClipboard } from './utils/version';
import { syncAISettings, setAIUsageListener, normalizeAISettings } from './utils/aiClient';
import { recordUsage } from './utils/aiUsage';
import { User, SquareCheck, Euro, TriangleAlert, CalendarDays, ListChecks, Ticket, Tag, List, LayoutGrid } from 'lucide-react';
import MobileView from './components/MobileView';

const PHONE_QUERY = '(max-width: 600px)';
const PHONE_FULL_KEY = 'upersite_phone_full';

/* ── Notification Component (Hoisted/Top-level) ── */
const NotificationBell = memo(({ count, isOpen, setIsOpen, notifications, toggleRead, customers, setSelectedCustomer }) => {
  return (
    <div className="app-menu-wrapper" style={{ overflow: 'visible', position: 'relative' }}>
      <button
        className="btn btn-secondary btn-sm"
        style={{ marginRight: '16px', position: 'relative', overflow: 'visible', zIndex: 101 }}
        onClick={() => setIsOpen(!isOpen)}
        title="Notifiche"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
          <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
        </svg>
        {count > 0 && (
          <span style={{
            position: 'absolute',
            top: '-8px',
            right: '8px',
            background: 'var(--danger)',
            color: '#fff',
            fontSize: '0.65rem',
            fontWeight: 'bold',
            minWidth: '18px',
            height: '18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 4px',
            borderRadius: '10px',
            zIndex: 110,
            border: '2px solid #fff',
            boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
          }}>
            {count}
          </span>
        )}
      </button>
      {isOpen && (
        <div className="app-dropdown notif-dropdown animate-scale-in" style={{ top: '44px', left: '-280px', width: '350px', padding: '0' }}>
          <div style={{ padding: '12px 16px', background: 'var(--bg-input)', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h4 style={{ margin: 0, fontSize: '0.85rem' }}>Notifiche aggiornate</h4>
            {count > 0 && (
              <span style={{ fontSize: '0.7rem', color: 'var(--primary)', cursor: 'pointer', fontWeight: 600 }} onClick={() => {
                notifications.forEach(n => {
                  if (!n.readAt) toggleRead(n.clientId, n.id, n.type);
                });
              }}>
                Segna tutti
              </span>
            )}
          </div>
          <div style={{ maxHeight: '380px', overflowY: 'auto' }}>
            {notifications.length === 0 && (
              <div style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '0.8rem' }}>
                Nessuna notifica presente.
              </div>
            )}
            {notifications.map(n => (
              <div key={`${n.type}-${n.id}`}
                className="notification-item"
                onClick={() => {
                  const client = customers.find(c => c.id === n.clientId);
                  if (client) setSelectedCustomer(client);
                  setIsOpen(false);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  padding: '12px 16px',
                  borderBottom: '1px solid var(--border-light)',
                  borderLeft: !n.readAt ? '4px solid var(--primary)' : '4px solid transparent',
                  gap: '12px',
                  cursor: 'pointer',
                  background: !n.readAt ? 'rgba(31, 107, 79, 0.04)' : 'transparent',
                  transition: 'all 0.2s'
                }}>
                <div style={{ fontSize: '1.2rem', marginTop: '2px' }}>
                  {n.type === 'todo' ? <SquareCheck size={16} strokeWidth={1.75} aria-hidden="true" /> : <Euro size={16} strokeWidth={1.75} aria-hidden="true" />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', fontWeight: 600, textTransform: 'uppercase' }}>{n.clientName}</span>
                    {n.isOverdue && <span style={{ fontSize: '0.6rem', color: 'var(--danger)', fontWeight: 700 }}>SCADUTO</span>}
                    {n.isNear && <span style={{ fontSize: '0.6rem', color: 'var(--warning)', fontWeight: 700 }}>IN SCADENZA</span>}
                  </div>
                  <div style={{ fontSize: '0.8125rem', color: 'var(--text-primary)', fontWeight: !n.readAt ? 600 : 400, wordBreak: 'break-word', lineHeight: 1.4 }}>
                    {n.text}
                    {n.recurrence && <span style={{ marginLeft: '6px', fontSize: '0.65rem', background: 'var(--primary-light)', color: '#fff', padding: '1px 6px', borderRadius: '4px' }}>{n.recurrence}</span>}
                  </div>
                </div>
                <button className="btn btn-ghost btn-icon-sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleRead(n.clientId, n.id, n.type);
                  }}
                  title={n.readAt ? "Segna come da leggere" : "Segna come letto"}
                  style={{ fontSize: '0.8rem', flexShrink: 0, opacity: 0.6 }}>
                  {n.readAt ? <span className="material-symbols-outlined" style={{ fontSize: '1rem' }}>visibility</span> : <span className="material-symbols-outlined" style={{ fontSize: '1rem' }}>visibility_off</span>}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

/* ── Tag Manager Modal ── */
function TagManagerModal({ allTags, customers, updateTags, updateCustomer, onClose }) {
  const [confirmTag, setConfirmTag] = useState(null); // tag pending deletion

  const executeDelete = (tag) => {
    const inUseBy = customers.filter(c => (c.tags || []).includes(tag));
    inUseBy.forEach(c => {
      updateCustomer(c.id, { ...c, tags: c.tags.filter(t => t !== tag) });
    });
    updateTags(allTags.filter(t => t !== tag));
    setConfirmTag(null);
  };

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 1200 }}>
      <div className="modal-content animate-scale-in" style={{ maxWidth: '500px', padding: '24px' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path>
              <line x1="7" y1="7" x2="7.01" y2="7"></line>
            </svg>
            Gestione Tag
          </h3>
          <button className="btn btn-ghost btn-icon" onClick={onClose}>✕</button>
        </div>

        <form
          onSubmit={e => {
            e.preventDefault();
            const v = e.target.elements.newTag.value.trim();
            if (v && !allTags.includes(v)) {
              updateTags([...allTags, v]);
              e.target.reset();
            }
          }}
          style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}
        >
          <input name="newTag" className="input" placeholder="Nuovo tag..." style={{ flex: 1 }} />
          <button type="submit" className="btn btn-primary">Aggiungi</button>
        </form>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', maxHeight: '300px', overflowY: 'auto' }}>
          {allTags.length === 0 && <span style={{ color: 'var(--text-tertiary)' }}>Nessun tag presente.</span>}
          {allTags.map(tag => {
            const inUseBy = customers.filter(c => (c.tags || []).includes(tag));
            return (
              <div key={tag} className="tag-badge" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.9rem', padding: '6px 10px' }}>
                {tag}
                {inUseBy.length > 0 && (
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', background: 'rgba(0,0,0,0.06)', padding: '1px 5px', borderRadius: '8px' }}>
                    {inUseBy.length}
                  </span>
                )}
                <button
                  className="btn btn-ghost btn-icon-sm"
                  style={{ fontSize: '0.8rem', opacity: 0.7 }}
                  onClick={() => {
                    if (inUseBy.length > 0) {
                      setConfirmTag(tag);
                    } else {
                      updateTags(allTags.filter(t => t !== tag));
                    }
                  }}
                >
                  ✕
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Delete confirmation overlay */}
      {confirmTag && (() => {
        const inUseBy = customers.filter(c => (c.tags || []).includes(confirmTag));
        return (
          <div className="modal-overlay animate-fade-in" style={{ zIndex: 1300 }} onClick={() => setConfirmTag(null)}>
            <div className="modal-content animate-scale-in" style={{ maxWidth: '420px', padding: '28px', borderTop: '4px solid var(--warning)' }} onClick={e => e.stopPropagation()}>
              <div style={{ fontSize: '2.5rem', textAlign: 'center', marginBottom: '8px' }}>
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--warning)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path>
                  <line x1="7" y1="7" x2="7.01" y2="7"></line>
                </svg>
              </div>
              <h3 style={{ textAlign: 'center', color: 'var(--warning)', margin: '0 0 12px 0', fontSize: '1.05rem' }}>
                Eliminare il tag "{confirmTag}"?
              </h3>
              <p style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: 1.5, margin: '0 0 12px 0' }}>
                Questo tag è utilizzato da <strong style={{ color: 'var(--danger)' }}>{inUseBy.length} {inUseBy.length === 1 ? 'cliente' : 'clienti'}</strong>:
              </p>
              <div style={{ maxHeight: '120px', overflowY: 'auto', marginBottom: '20px', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', padding: '8px 12px' }}>
                {inUseBy.map(c => (
                  <div key={c.id} style={{ fontSize: '0.8rem', color: 'var(--text-primary)', padding: '3px 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ width: '22px', height: '22px', borderRadius: '50%', background: 'var(--primary-ghost)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.65rem', fontWeight: 700, color: 'var(--primary)', flexShrink: 0 }}>
                      {(c.name || '?').charAt(0).toUpperCase()}
                    </span>
                    {c.name}
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                <button className="btn btn-danger" onClick={() => executeDelete(confirmTag)}>Elimina Tag</button>
                <button className="btn btn-secondary" onClick={() => setConfirmTag(null)}>Annulla</button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

// Utils
const isSameDay = (d1, d2) =>
  d1.getFullYear() === d2.getFullYear() &&
  d1.getMonth() === d2.getMonth() &&
  d1.getDate() === d2.getDate();

export default function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [newCardId, setNewCardId] = useState(null); // cliente appena aggiunto: la sua scheda resta quella che è aperta
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showClientMenu, setShowClientMenu] = useState(false);
  const [showCharts, setShowCharts] = useState(false);
  const [showOverdue, setShowOverdue] = useState(false);
  const [showClientList, setShowClientList] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState(null); // scheda da aprire (null = l'ultima usata)
  const [showDataGridView, setShowDataGridView] = useState(false);
  const [showTagMenu, setShowTagMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [showUserProfile, setShowUserProfile] = useState(false);
  const [showTaskFilter, setShowTaskFilter] = useState(false);
  const [showTicketDashboard, setShowTicketDashboard] = useState(false);
  const [showAutomationEditor, setShowAutomationEditor] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [showMonitor, setShowMonitor] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);
  const [showLeads, setShowLeads] = useState(false);
  const [showArchive, setShowArchive] = useState(false);
  const [showToolbox, setShowToolbox] = useState(false);
  const [showSites, setShowSites] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [showRoi, setShowRoi] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [mailTab, setMailTab] = useState(null); // finestra Email: scheda aperta, null = chiusa
  const [mailCustomer, setMailCustomer] = useState(null); // conversazione da aprire per prima
  const [detailTab, setDetailTab] = useState(null); // scheda del cliente da aprire per prima
  const [mailKey, setMailKey] = useState(0); // aprendo da un avviso la finestra Email riparte da quel cliente
  const [mailAction, setMailAction] = useState('');
  const openMailOf = (customerId, action = '') => { setMailCustomer(customerId); setMailAction(action); setMailTab('inbox'); setMailKey(k => k + 1); };
  const mailAlerts = useMailAlerts(isLoggedIn, openMailOf);
  const closeMail = useCallback(() => { setMailTab(null); setMailCustomer(null); setMailAction(''); }, []);
  const closeRoi = useCallback(() => setShowRoi(false), []);
  const closeStats = useCallback(() => setShowStats(false), []);
  const [mapFocusId, setMapFocusId] = useState(null);
  // Configurazione da aprire nel calcolatore ("Apri nel calcolatore" dalla scheda cliente)
  const [calcRequest, setCalcRequest] = useState(null);
  const [quickQuote, setQuickQuote] = useState(null);
  const calcWork = useRef(() => false);
  const [showRecentTransactions, setShowRecentTransactions] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);

  // Telefono: vista semplice in sola lettura; "versione completa" è una scelta che si ricorda
  const [isPhone, setIsPhone] = useState(() => window.matchMedia?.(PHONE_QUERY).matches ?? false);
  const [phoneFull, setPhoneFull] = useState(() => { try { return localStorage.getItem(PHONE_FULL_KEY) === '1'; } catch { return false; } });
  useEffect(() => {
    const mq = window.matchMedia?.(PHONE_QUERY);
    if (!mq) return undefined;
    const onChange = (e) => setIsPhone(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const choosePhoneFull = (full) => {
    try { localStorage.setItem(PHONE_FULL_KEY, full ? '1' : '0'); } catch { /* browser senza archivio: vale solo per questa sessione */ }
    setPhoneFull(full);
  };

  const searchInputRef = useRef(null);
  const notifiedIdsRef = useRef(new Set());

  // Request Desktop Notification permissions
  useEffect(() => {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }
  }, []);

  const {
    customers: allCustomers, tags, settings, events, hasSynced,
    chatHistory, aiUsageStats, userProfile,
    workflows, workflowLogs,
    addCustomer, updateCustomer, deleteCustomer, setCustomers,
    updateSettings, updateTags, updateEvents,
    updateChatHistory, updateAiUsageStats, updateUserProfile,
    saveWorkflow, deleteWorkflow,
    notifyLogin, notifyLogout,
  } = useCustomers(isLoggedIn);
  setCalcNames(settings?.calcNames);
  setWorkedHours(allCustomers);

  // I clienti archiviati restano nei dati ma spariscono da viste, todo e statistiche attive
  const customers = useMemo(() => allCustomers.filter(c => !c.archivedAt), [allCustomers]);
  const saveOutside = (id, updates) => {
    updateCustomer(id, updates);
    window.dispatchEvent(new CustomEvent(CUSTOMER_EXTERNAL_UPDATE, { detail: { id, updates } }));
  };
  const stopTimer = async (id, description) => {
    const customer = allCustomers.find(c => c.id === id);
    if (!timerStart(customer)) return true;
    const now = await serverNow();
    const hours = timerHours(timerStart(customer), now);
    if (hours >= LONG_TIMER_HOURS && !window.confirm(`Il timer di ${customer.name} va da ${formatHours(hours)}. Segno tutte queste ore? Puoi correggerle dopo.`)) return false;
    saveOutside(id, stoppedTimer(description === undefined ? customer : { ...customer, workTimer: { ...customer.workTimer, description } }, now));
    return true;
  };
  const workTimer = {
    start: async id => {
      for (const other of runningTimers(allCustomers)) if (!await stopTimer(other.id)) return;
      saveOutside(id, { workTimer: { startedAt: new Date(await serverNow()).toISOString() } });
    },
    stop: stopTimer,
    describe: (id, description) => {
      const customer = allCustomers.find(c => c.id === id);
      if (timerStart(customer) && (customer.workTimer.description || '') !== description) saveOutside(id, { workTimer: { ...customer.workTimer, description } });
    },
    discard: id => saveOutside(id, { workTimer: null }),
    busyWith: id => runningTimers(allCustomers).find(c => c.id !== id)?.name || '',
  };

  // Un monitor UptimeRobot appartiene a un solo cliente (customerId null = scollega).
  // Aggiornamento funzionale: più collegamenti di fila ("Collega tutti") si sommano.
  const linkMonitorToCustomer = useCallback((monitorId, customerId) => {
    const id = String(monitorId);
    const target = customerId === null ? null : String(customerId);
    setCustomers(prev => prev.map(c => {
      const ids = (c.uptimeMonitorIds || []).map(String);
      const has = ids.includes(id);
      const isTarget = String(c.id) === target;
      if (isTarget && !has) return { ...c, uptimeMonitorIds: [...ids, id] };
      if (!isTarget && has) return { ...c, uptimeMonitorIds: ids.filter(x => x !== id) };
      return c;
    }));
  }, [setCustomers]);

  // Quale IA usare per ogni funzione: le Impostazioni (crm_data.json, settings.ai) sono la fonte di verità
  useEffect(() => {
    syncAISettings(settings);
  }, [settings?.ai, settings?.aiWritingModel, settings?.aiSummaryModel]);

  // Prima apertura dopo l'aggiornamento: le vecchie scelte (solo Gemini) diventano settings.ai
  useEffect(() => {
    if (hasSynced && settings && !settings.ai) {
      updateSettings({ ai: normalizeAISettings(settings) });
    }
  }, [hasSynced, settings, updateSettings]);

  // Ogni risposta AI riuscita: token nel registro dei consumi (tutti i servizi) e,
  // solo per Gemini, nel contatore delle richieste del giorno (i limiti giornalieri esistono solo lì)
  useEffect(() => {
    setAIUsageListener(({ provider, model, purpose, usage }) => {
      updateSettings(prev => ({
        aiUsageLog: recordUsage(prev.aiUsageLog, { provider, model, purpose, ...usage })
      }));
      if (provider !== 'gemini') return;
      const today = new Date().toISOString().slice(0, 10);
      updateAiUsageStats(prev => ({
        date: today,
        count: (prev?.date === today ? prev.count : 0) + 1
      }));
    });
    return () => setAIUsageListener(null);
  }, [updateAiUsageStats, updateSettings]);

  // Toggle custom cursor class on body based on settings
  useEffect(() => {
    if (settings && settings.customCursor) {
      document.body.classList.add('custom-cursor-enabled');
    } else {
      document.body.classList.remove('custom-cursor-enabled');
    }
  }, [settings?.customCursor]);

  useEffect(() => {
    const timer = setTimeout(() => document.body.classList.add('app-ready'), 2500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      // Focus search on Spacebar press if not typing in an input
      if (e.key === ' ' &&
        document.activeElement.tagName !== 'INPUT' &&
        document.activeElement.tagName !== 'TEXTAREA' &&
        !document.activeElement.isContentEditable) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }

      // Close modals on Escape key
      if (e.key === 'Escape') {
        if (showCharts) setShowCharts(false);
        else if (showOverdue) setShowOverdue(false);
        else if (showClientList) setShowClientList(false);
        else if (showSettings) setShowSettings(false);
        else if (showDataGridView) setShowDataGridView(false);
        else if (showTagMenu) setShowTagMenu(false);
        else if (showNotifications) setShowNotifications(false);
        else if (showCalendar) setShowCalendar(false);
        else if (showUserProfile) setShowUserProfile(false);
        else if (showTaskFilter) setShowTaskFilter(false);
        else if (showTicketDashboard) setShowTicketDashboard(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showCharts, showOverdue, showClientList, showSettings, showDataGridView, showTagMenu, showNotifications, showTaskFilter, showTicketDashboard]);

  // ── Calcolatore ──
  const closeCalculator = useCallback(() => setShowCalculator(false), []);
  const openSettingsFromCalculator = useCallback(() => { setSettingsTab('calculator'); setShowSettings(true); }, []);
  const clearCalcRequest = useCallback(() => setCalcRequest(null), []);
  const openCustomerFromCalculator = useCallback((c) => {
    setSelectedCustomer(c);
    setTimeout(() => window.dispatchEvent(new CustomEvent('setActiveTab', { detail: 'config' })), 100);
  }, []);
  const quoteStartsQuick = settings.quoteStart !== 'full';
  const openInCalculator = useCallback((customer, full = false, three = false) => {
    const cc = customer?.calcConfig;
    if (!full && !cc?.config && quoteStartsQuick && customers.some(c => c.id === customer?.id)) { setQuickQuote({ customer }); return; }
    if (cc?.config) setCalcRequest({ config: cc.config, configName: cc.configName || null, label: customer.name, link: cc.id || cc.attachedAt ? { customerId: customer.id, quoteId: calcQuoteId(cc) } : null, offer: customer.openOffer, edit: customer.editDocument, three });
    else if (customer || three) setCalcRequest({ client: customer ? quoteClient(customer) : { client: '', contact: '' }, three });
    setShowCalculator(true);
  }, [customers, quoteStartsQuick]);

  // Unified preferences sync
  const viewMode = settings.viewMode || 'kanban';
  const setViewMode = (mode) => updateSettings({ viewMode: mode });

  const filteredCustomers = useSearch(customers, searchQuery);

  const allTags = useMemo(() =>
    [...new Set([...tags, ...customers.flatMap(c => c.tags || [])])].filter(Boolean),
    [tags, customers]
  );

  const notifications = useMemo(() => {
    const list = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const nearDeadline = new Date(today);
    nearDeadline.setDate(today.getDate() + 3);

    customers.forEach(client => {
      // 1. Recurring Todos
      const traverse = (tasks) => {
        (tasks || []).forEach(t => {
          if (t.dueDate) {
            const dDate = new Date(t.dueDate);
            const isToday = isSameDay(dDate, today);
            const isOverdue = dDate < today && !t.completed;

            if (isToday || isOverdue) {
              list.push({
                id: t.id,
                clientId: client.id,
                clientName: client.name,
                text: `${t.text} (${isToday ? 'OGGI' : 'SCADUTO'})`,
                type: 'todo',
                isUrgent: true,
                readAt: t.readAt,
                createdAt: t.dueDate
              });
            }
          }
          if (t.subtasks && t.subtasks.length > 0) traverse(t.subtasks);
        });
      };
      traverse(client.todo);

      // 2. Overdue or Near-Deadline Installments
      (client.installments || []).forEach(inst => {
        if (!inst.paid && inst.dueDate) {
          const dDate = new Date(inst.dueDate);
          const isOverdue = dDate < today;
          const isNear = dDate >= today && dDate <= nearDeadline;

          if (isOverdue || isNear) {
            list.push({
              id: inst.id,
              clientId: client.id,
              clientName: client.name,
              text: `Rata ${inst.amount ? '€' + inst.amount : ''} ${isOverdue ? 'SCADUTA' : 'in scadenza'} (${new Date(inst.dueDate).toLocaleDateString()})`,
              type: 'payment',
              isOverdue,
              isNear,
              readAt: inst.readAt,
              createdAt: inst.dueDate
            });
          }
        }
      });
    });
    return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [customers]);

  // Trigger Desktop Notifications for new urgent items
  useEffect(() => {
    if (!("Notification" in window) || Notification.permission !== "granted") return;

    notifications.forEach(n => {
      // Notify only for unread, urgent items we haven't notified for in this session
      const isUrgent = n.isOverdue || n.isNear;
      if (!n.readAt && isUrgent && !notifiedIdsRef.current.has(n.id)) {
        new Notification(`Upersite CRM: ${n.clientName}`, {
          body: n.text,
          icon: '/favicon.ico' // Or any app icon
        });
        notifiedIdsRef.current.add(n.id);
      }
    });
  }, [notifications]);

  const unreadNotificationsCount = notifications.filter(n => !n.readAt).length;

  const toggleNotificationRead = (clientId, itemId, type) => {
    const client = customers.find(c => c.id === clientId);
    if (!client) return;

    if (type === 'todo') {
      const toggleRecursive = (items) => items.map(t => {
        if (t.id === itemId) return { ...t, readAt: t.readAt ? null : new Date().toISOString() };
        if (t.subtasks && t.subtasks.length > 0) return { ...t, subtasks: toggleRecursive(t.subtasks) };
        return t;
      });
      updateCustomer(clientId, { ...client, todo: toggleRecursive(client.todo || []) });
    } else if (type === 'payment') {
      const updatedInst = (client.installments || []).map(inst =>
        inst.id === itemId ? { ...inst, readAt: inst.readAt ? null : new Date().toISOString() } : inst
      );
      updateCustomer(clientId, { ...client, installments: updatedInst });
    }
  };

  useEffect(() => {
    if (hasSynced && tags.length === 0) {
      const derived = [...new Set(customers.flatMap(c => c.tags || []))];
      if (derived.length > 0) updateTags(derived);
    }
  }, [hasSynced, tags.length, customers, updateTags]);

  // Password master tenuta in memoria solo finché le credenziali in chiaro non sono state cifrate
  const pendingVaultPassword = useRef(null);

  useEffect(() => {
    const password = pendingVaultPassword.current;
    if (!isLoggedIn || !hasSynced || !password) return;
    pendingVaultPassword.current = null;
    encryptPlainCredentials(allCustomers, password).then(changes => {
      const ids = Object.keys(changes);
      if (ids.length === 0) return;
      // Sostituisce solo le credenziali non modificate nel frattempo
      const original = Object.fromEntries(allCustomers.map(c => [c.id, c.credentials]));
      setCustomers(prev => prev.map(c =>
        changes[c.id] && c.credentials === original[c.id] ? { ...c, credentials: changes[c.id] } : c
      ));
      console.log(`[Sicurezza] Credenziali cifrate per ${ids.length} clienti`);
    }).catch(err => console.error('Cifratura credenziali non riuscita:', err));
  }, [isLoggedIn, hasSynced, allCustomers, setCustomers]);

  // Sposta una volta per sessione i preventivi ancora dentro crm_data.json nella cartella Preventivi
  const quotesMigrationStarted = useRef(false);

  useEffect(() => {
    if (!isLoggedIn || !hasSynced || !settings.backupPath || quotesMigrationStarted.current) return;
    if (!allCustomers.some(c => (c.files || []).some(f => f.isQuote && f.data && !f.storedPath))) return;
    quotesMigrationStarted.current = true;
    const original = Object.fromEntries(allCustomers.map(c => [c.id, c.files]));
    migrateQuotesToFolder(allCustomers).then(changes => {
      const ids = Object.keys(changes);
      if (ids.length === 0) return;
      // Sostituisce solo i file non modificati nel frattempo
      setCustomers(prev => prev.map(c =>
        changes[c.id] && c.files === original[c.id] ? { ...c, files: changes[c.id] } : c
      ));
      console.log(`[Preventivi] Spostati nella cartella i preventivi di ${ids.length} clienti`);
    }).catch(err => console.error('Spostamento preventivi non riuscito (riprovo al prossimo accesso):', err));
  }, [isLoggedIn, hasSynced, settings.backupPath, allCustomers, setCustomers]);

  // Una volta sola: le note e le descrizioni dei task passano da HTML a Markdown.
  // Prima si fa un backup completo (colori e allineamenti non esistono in Markdown); senza backup riuscito non si tocca nulla.
  // Le note restano comunque leggibili: l'editor converte al volo quelle ancora in HTML.
  const notesMigrationStarted = useRef(false);

  useEffect(() => {
    if (!isLoggedIn || !hasSynced || !settings.backupPath || settings.notesFormat === NOTES_FORMAT || notesMigrationStarted.current) return;
    notesMigrationStarted.current = true;
    const changes = migrateCustomersToMarkdown(allCustomers);
    const ids = Object.keys(changes);
    const finish = () => updateSettings({ notesFormat: NOTES_FORMAT });
    if (ids.length === 0) { finish(); return; }
    const original = Object.fromEntries(allCustomers.map(c => [c.id, c]));
    triggerAutoBackup().then(result => {
      if (!result || result.success === false) throw new Error(result?.error || 'backup non riuscito');
      setCustomers(prev => prev.map(c => {
        const ch = changes[c.id];
        const old = original[c.id];
        if (!ch) return c;
        // Sostituisce solo ciò che non è stato modificato nel frattempo
        return {
          ...c,
          ...(ch.notes && c.notes === old.notes && { notes: ch.notes }),
          ...(ch.todo && c.todo === old.todo && { todo: ch.todo }),
        };
      }));
      finish();
      console.log(`[Note] Convertite in Markdown le note di ${ids.length} clienti (backup eseguito prima)`);
    }).catch(err => {
      console.error('Conversione note in Markdown non eseguita (riprovo al prossimo accesso):', err);
    });
  }, [isLoggedIn, hasSynced, settings.backupPath, settings.notesFormat, allCustomers, setCustomers, updateSettings]);

  // Avviso visibile se un salvataggio non va a buon fine
  const [saveIssue, setSaveIssue] = useState(null);

  useEffect(() => {
    const onSaveStatus = (e) => setSaveIssue(e.detail.status === 'ok' ? null : e.detail);
    window.addEventListener(SAVE_STATUS_EVENT, onSaveStatus);
    return () => window.removeEventListener(SAVE_STATUS_EVENT, onSaveStatus);
  }, []);

  const handleLogout = useCallback(() => {
    pendingVaultPassword.current = null;
    clearCredentialKeys();
    notifyLogout();
    setIsLoggedIn(false);
  }, [notifyLogout]);

  const handleEndSession = () => {
    // Il backup usa la sessione: si chiude la sessione sul server solo quando ha finito
    const backup = settings.backupPath
      ? triggerAutoBackup().catch(err => console.error('Background backup failed:', err))
      : Promise.resolve();
    backup.finally(serverLogout);
    pendingVaultPassword.current = null;
    clearCredentialKeys();
    notifyLogout();
    setIsLoggedIn(false);
    setShowExportMenu(false);
  };

  // Il login avvia i workflow "all'accesso" quando i dati sono stati caricati (dopo il login)
  const notifyLoginRef = useRef(notifyLogin);
  useEffect(() => { notifyLoginRef.current = notifyLogin; }, [notifyLogin]);
  useEffect(() => {
    if (isLoggedIn && hasSynced) notifyLoginRef.current();
  }, [isLoggedIn, hasSynced]);

  useInactivityTimeout(settings.inactivityTimeout || 5 * 60 * 1000, handleLogout);

  // sequence: sequenza di email scelta per un cliente nuovo, da avviare appena è salvato
  // stay: la scheda resta aperta ("Salva"); archiviando o ripristinando si chiude
  const handleSave = (customer, { sequence, stay } = {}) => {
    const customerTags = customer.tags || [];
    const newTags = customerTags.filter(t => !allTags.includes(t));
    if (newTags.length > 0) {
      updateTags([...allTags, ...newTags]);
    }

    const exists = allCustomers.find(c => c.id === customer.id);
    if (exists) {
      updateCustomer(customer.id, customer);
    } else {
      addCustomer(customer);
      if (sequence) {
        startSequence(sequence, [customer])
          .then(({ skipped }) => { if (skipped.length) throw new Error(skipped[0].reason); })
          .catch(e => window.alert(`Il cliente è stato aggiunto, ma la sequenza «${sequence.name}» non è partita: ${e.message}`));
      }
    }
    if (stay && !exists) { setNewCardId(customer.id); setSelectedCustomer(customer); }
    if (!stay) setSelectedCustomer(null);
    setShowNew(false);
  };

  const restoreArchived = (c) => {
    const now = new Date().toISOString();
    updateCustomer(c.id, {
      archivedAt: null, archiveKind: null, archiveReason: '',
      // un prospect perso torna in pipeline dall'inizio
      ...(c.archiveKind === 'lost' ? { leadStage: 'new', leadProbability: 10, lostReason: '', leadUpdatedAt: now } : {}),
    });
  };

  const handleDelete = (id) => {
    deleteCustomer(id);
    setSelectedCustomer(null);
  };

  const handleImport = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const ok = await importData(ev.target.result);
        if (ok) {
          // Ricarica l'app: tutti i dati (e la password del backup) vengono letti dal file importato
          alert('Dati importati. Il CRM verrà ricaricato: accedi con la password del backup importato.');
          window.location.reload();
        } else {
          alert('File non valido');
        }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  if (!isLoggedIn) {
    return <Login onLogin={(password) => { pendingVaultPassword.current = password; setIsLoggedIn(true); }} />;
  }

  if (!hasSynced) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-app)', color: 'var(--primary)' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="spinner" style={{ marginBottom: '16px' }}></div>
          <div style={{ fontWeight: 600 }}>Sincronizzazione dati locali...</div>
        </div>
      </div>
    );
  }

  const openTicketsTotal = customers.reduce((count, customer) => count + (customer.tickets || []).filter(ticket => ticket.isOpen).length, 0);

  const mailWindow = (
    <>
      {mailTab && (
        <Suspense fallback={null}>
          <MailModal
            key={mailKey}
            initialTab={mailTab}
            initialCustomer={mailCustomer}
            initialAction={mailAction}
            onCustomizeQuote={c => {
              closeMail();
              if (isPhone && !phoneFull) choosePhoneFull(true);
              openInCalculator(c);
            }}
            customers={allCustomers}
            settings={settings}
            onChangeTemplates={mailTemplates => updateSettings({ mailTemplates })}
            onChangeSequences={mailSequences => updateSettings({ mailSequences })}
            onChangeDocs={updateSettings}
            onOpenCustomer={c => {
              closeMail();
              if (isPhone && !phoneFull) choosePhoneFull(true);
              setDetailTab('mail');
              setSelectedCustomer(c);
              window.dispatchEvent(new CustomEvent('setActiveTab', { detail: 'mail' }));
            }}
            onAddCustomer={addCustomer}
            onUpdateCustomer={(id, updates) => {
              updateCustomer(id, updates);
              // Se la scheda è aperta sotto, si aggiorna anche lì
              window.dispatchEvent(new CustomEvent(CUSTOMER_EXTERNAL_UPDATE, { detail: { id, updates } }));
            }}
            onClose={closeMail}
          />
        </Suspense>
      )}
      {mailAlerts.toast && <MailToast mail={mailAlerts.toast} unread={mailAlerts.unread} onClose={mailAlerts.closeToast} onOpen={id => { mailAlerts.closeToast(); openMailOf(id); }} />}
    </>
  );

  if (isPhone && !phoneFull) {
    return (
      <>
        <MobileView customers={customers} unreadMail={mailAlerts.unread} onOpenMail={() => openMailOf(null)} onOpenFull={() => choosePhoneFull(true)} />
        {mailWindow}
        <TimerPill customers={allCustomers} onStop={stopTimer} onOpen={c => { choosePhoneFull(true); setSelectedCustomer(c); }} />
        <FileViewer />
      </>
    );
  }

  return (
    <div className="app-layout">
      <TimerPill customers={allCustomers} onStop={stopTimer} onOpen={setSelectedCustomer} />
      {isPhone && (
        <button onClick={() => choosePhoneFull(false)} style={{
          display: 'block', width: '100%', padding: '6px 12px', border: 'none', borderBottom: '1px solid var(--border-light)',
          background: 'var(--bg-input)', color: 'var(--primary)', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer',
        }}>
          ‹ Torna alla vista semplice (sola lettura)
        </button>
      )}
      {saveIssue && (
        <div role="alert" style={{
          position: 'fixed', top: '12px', left: '50%', transform: 'translateX(-50%)', zIndex: 10000,
          width: 'max-content', maxWidth: 'calc(100vw - 32px)', display: 'flex', alignItems: 'center', gap: '12px',
          background: 'var(--danger)', color: '#fff', padding: '12px 16px', borderRadius: 'var(--radius-md)',
          boxShadow: '0 8px 24px rgba(0,0,0,0.2)', fontSize: '0.875rem', fontWeight: 600
        }}>
          <span style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8 }}><TriangleAlert size={18} strokeWidth={1.75} aria-hidden="true" /> {saveIssue.message}</span>
          {saveIssue.status === 'conflict' && (
            <button className="btn btn-sm" style={{ background: '#fff', color: 'var(--danger)', flexShrink: 0 }}
              onClick={() => window.location.reload()}>
              Ricarica dati
            </button>
          )}
        </div>
      )}
      <header className="app-header">
        <div className="app-header-left">
          <div className="app-logo">
            <img className="app-logo-icon" src={logoUrl} alt="" />
            <div className="app-logo-text">
              <span className="app-logo-title">Upersite CRM</span>
              <div className="app-subtitle-dropdown-wrapper">
                <span className="app-logo-subtitle-tag">
                  {customers.length} clienti
                </span>
              </div>
            </div>
            <button
              className="btn btn-ghost btn-icon-sm phone-hide"
              style={{ marginLeft: '12px', fontSize: '1.1rem', opacity: 0.8 }}
              onClick={() => setShowUserProfile(true)}
              title="Profilo Utente"
            >
              <User size={20} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              className="btn btn-ghost btn-icon-sm phone-hide"
              style={{ marginLeft: '12px', fontSize: '1.1rem', opacity: 0.8 }}
              onClick={() => setShowCalendar(true)}
              title="Vista Calendario"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
            </button>
          </div>
        </div>

        <div className="app-header-center">
          <div className="app-search-wrapper app-search" style={{ position: 'relative' }}>
            <span className="app-search-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="11" cy="11" r="8"></circle>
                <path d="m21 21-4.35-4.35"></path>
              </svg>
            </span>
            <input
              ref={searchInputRef}
              type="text"
              className="app-search-input"
              placeholder={window.matchMedia?.('(hover: none)').matches ? 'Cerca cliente, email o tag' : 'Cerca per nome, email o tag... (Premi Spazio)'}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onFocus={() => setIsSearchFocused(true)}
              onBlur={() => setTimeout(() => setIsSearchFocused(false), 200)}
            />
            {searchQuery && (
              <button className="app-search-clear" onClick={() => setSearchQuery('')}>✕</button>
            )}

            {isSearchFocused && allTags.length > 0 && (
              <div className="app-dropdown animate-scale-in" style={{ top: '100%', left: 0, marginTop: '8px', minWidth: '100%', width: 'auto', maxHeight: '200px', overflowY: 'auto', padding: '12px', zIndex: 100 }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginBottom: '8px', fontWeight: 600 }}>FILTRA PER TAG:</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {allTags.map(tag => (
                    <span
                      key={tag}
                      className="tag-badge"
                      style={{ cursor: 'pointer', background: 'var(--primary-ghost)' }}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSearchQuery(prev => {
                          const currentQuery = prev.trim();
                          const tagWithHash = `#${tag}`;
                          if (!currentQuery) return tagWithHash;
                          if (currentQuery.toLowerCase().includes(tagWithHash.toLowerCase())) return currentQuery;
                          return `${currentQuery} ${tagWithHash}`;
                        });
                        searchInputRef.current?.focus();
                      }}
                    >
                      + {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="app-header-right">
          <div className="app-menu-wrapper phone-hide" style={{ overflow: 'visible', marginRight: '16px' }}>
            <button
              className="btn btn-secondary btn-sm"
              style={{ position: 'relative', overflow: 'visible', zIndex: 101 }}
              onClick={() => setShowTaskFilter(true)}
              title="Filtra Task"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 6h18"></path>
                <path d="M7 12h10"></path>
                <path d="M10 18h4"></path>
              </svg>
            </button>
          </div>

          <div className="app-menu-wrapper phone-hide" style={{ overflow: 'visible', marginRight: '16px' }}>
            <button
              className="btn btn-secondary btn-sm"
              style={{ position: 'relative', overflow: 'visible', zIndex: 101 }}
              onClick={() => setShowTicketDashboard(true)}
              title="Ticket Dashboard"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14,2 14,8 20,8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
                <polyline points="10,9 9,9 8,9"></polyline>
              </svg>
              {customers.reduce((count, customer) =>
                count + (customer.tickets || []).filter(ticket => ticket.isOpen).length, 0
              ) > 0 && (
                  <span style={{
                    position: 'absolute',
                    top: '-8px',
                    right: '8px',
                    background: 'var(--danger)',
                    color: '#fff',
                    fontSize: '0.65rem',
                    fontWeight: 'bold',
                    minWidth: '18px',
                    height: '18px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '0 4px',
                    borderRadius: '10px',
                    border: '2px solid var(--bg-primary)'
                  }}>
                    {customers.reduce((count, customer) =>
                      count + (customer.tickets || []).filter(ticket => ticket.isOpen).length, 0
                    )}
                  </span>
                )}
            </button>
          </div>

          <div className="app-menu-wrapper" style={{ overflow: 'visible' }}>
            <NotificationBell
              count={unreadNotificationsCount}
              isOpen={showNotifications}
              setIsOpen={setShowNotifications}
              notifications={notifications}
              toggleRead={toggleNotificationRead}
              customers={customers}
              setSelectedCustomer={setSelectedCustomer}
            />
          </div>

          <button
            className="btn btn-secondary btn-sm phone-hide"
            style={{ marginRight: '16px' }}
            onClick={() => setShowTagMenu(true)}
            title="Gestisci Tag"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path>
              <line x1="7" y1="7" x2="7.01" y2="7"></line>
            </svg> Tag
          </button>

          <div className="app-view-toggle phone-hide">
            <button
              className={`app-view-btn ${viewMode === 'kanban' ? 'active' : ''}`}
              onClick={() => setViewMode('kanban')}
              title="Vista Kanban"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style={{ marginTop: '3px' }}>
                <rect x="3" y="3" width="7" height="7"></rect>
                <rect x="14" y="3" width="7" height="7"></rect>
                <rect x="14" y="14" width="7" height="7"></rect>
                <rect x="3" y="14" width="7" height="7"></rect>
              </svg>
            </button>
            <button
              className={`app-view-btn ${viewMode === 'list' ? 'active' : ''}`}
              onClick={() => setViewMode('list')}
              title="Vista Lista"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style={{ marginTop: '3px' }}>
                <line x1="8" y1="6" x2="21" y2="6"></line>
                <line x1="8" y1="12" x2="21" y2="12"></line>
                <line x1="8" y1="18" x2="21" y2="18"></line>
                <line x1="3" y1="6" x2="3.01" y2="6"></line>
                <line x1="3" y1="12" x2="3.01" y2="12"></line>
                <line x1="3" y1="18" x2="3.01" y2="18"></line>
              </svg>
            </button>
          </div>

          <button className="btn btn-primary" onClick={() => setShowNew(true)}>
            <span>+</span> <span className="app-new-label">Nuovo Cliente</span>
          </button>

          <div className="app-menu-wrapper">
            <button className="btn btn-ghost btn-icon" onClick={() => setShowExportMenu(!showExportMenu)}>
              ⋯
            </button>
            {showExportMenu && (
              <div className="app-dropdown animate-scale-in">
                <button className="app-dropdown-item phone-only" onClick={() => { setShowUserProfile(true); setShowExportMenu(false); }}>
                  <User size={18} strokeWidth={1.75} aria-hidden="true" /> Profilo
                </button>
                <button className="app-dropdown-item phone-only" onClick={() => { setShowCalendar(true); setShowExportMenu(false); }}>
                  <CalendarDays size={18} strokeWidth={1.75} aria-hidden="true" /> Calendario
                </button>
                <button className="app-dropdown-item phone-only" onClick={() => { setShowTaskFilter(true); setShowExportMenu(false); }}>
                  <ListChecks size={18} strokeWidth={1.75} aria-hidden="true" /> Tutti i task
                </button>
                <button className="app-dropdown-item phone-only" onClick={() => { setShowTicketDashboard(true); setShowExportMenu(false); }}>
                  <Ticket size={18} strokeWidth={1.75} aria-hidden="true" /> Ticket aperti{openTicketsTotal > 0 ? ` (${openTicketsTotal})` : ''}
                </button>
                <button className="app-dropdown-item phone-only" onClick={() => { setShowTagMenu(true); setShowExportMenu(false); }}>
                  <Tag size={18} strokeWidth={1.75} aria-hidden="true" /> Tag
                </button>
                <button className="app-dropdown-item phone-only" onClick={() => { setViewMode(viewMode === 'kanban' ? 'list' : 'kanban'); setShowExportMenu(false); }}>
                  {viewMode === 'kanban' ? <List size={18} strokeWidth={1.75} aria-hidden="true" /> : <LayoutGrid size={18} strokeWidth={1.75} aria-hidden="true" />}
                  {viewMode === 'kanban' ? 'Vista elenco' : 'Vista per stato'}
                </button>
                <div className="app-dropdown-divider phone-only" />
                <button className="app-dropdown-item" onClick={() => { setSettingsTab(null); setShowSettings(true); setShowExportMenu(false); }}>
                  <span className="material-symbols-outlined" style={{ marginRight: '8px', fontSize: '20px' }}>
                    settings
                  </span>
                  Impostazioni
                </button>
                <div className="app-dropdown-divider" />
                <button className="app-dropdown-item" onClick={handleEndSession} style={{ fontWeight: 600, color: 'var(--primary)' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style={{ marginRight: '8px' }}>
                    <rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect>
                    <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path>
                  </svg>
                  Termina sessione di lavoro
                </button>
                <div className="app-dropdown-divider" />
                <button className="app-dropdown-item app-dropdown-danger" onClick={() => { clearCredentialKeys(); serverLogout(); setIsLoggedIn(false); setShowExportMenu(false); }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style={{ marginRight: '8px' }}>
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                    <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                  </svg>
                  Blocca CRM
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="app-main">
        <StatsHeader
          customers={customers}
          onOpenCharts={(type) => setShowCharts({ show: true, chartType: type })}
          onOpenClients={() => setShowDataGridView(true)}
          onOpenOverdue={() => setShowOverdue(true)}
          onSelectCustomer={setSelectedCustomer}
          onOpenTransactions={() => setShowRecentTransactions(true)}
        />

        {viewMode === 'kanban' ? (
          <KanbanView
            customers={filteredCustomers}
            onSelectCustomer={setSelectedCustomer}
            onUpdateCustomerStatus={(id, status) => {
              const c = customers.find(x => x.id === id);
              if (c) updateCustomer(id, { ...c, status });
            }}
          />
        ) : (
          <ListView customers={filteredCustomers} onSelectCustomer={setSelectedCustomer} />
        )}
      </main>

      {/* Calendar Modal */}
      {showCalendar && (
        <CalendarView
          customers={customers}
          onClose={() => setShowCalendar(false)}
          onSelectCustomer={(customerId) => {
            setSelectedCustomer(customerId);
            window.dispatchEvent(new CustomEvent('setActiveTab', { detail: 'tickets' }));
          }}
          initialView={settings.calendarView}
          initialFilter={settings.calendarFilter}
          onSettingsChange={updateSettings}
          globalEvents={events}
          onUpdateEvents={updateEvents}
        />
      )}

      {/* Tag Manager Modal */}
      {showTagMenu && (
        <TagManagerModal
          allTags={allTags}
          customers={customers}
          updateTags={updateTags}
          updateCustomer={updateCustomer}
          onClose={() => setShowTagMenu(false)}
        />
      )}

      {/* Detail Modal */}
      {(selectedCustomer || showNew) && (
        <CustomerDetail
          key={selectedCustomer && selectedCustomer.id !== newCardId ? selectedCustomer.id : 'new'}
          customer={selectedCustomer}
          live={selectedCustomer ? allCustomers.find(c => c.id === selectedCustomer.id) : null}
          allTags={allTags}
          settings={settings}
          onSave={handleSave}
          onDelete={handleDelete}
          updateCustomer={updateCustomer}
          onClose={() => { setSelectedCustomer(null); setShowNew(false); setNewCardId(null); setDetailTab(null); }}
          initialTab={detailTab}
          onOpenMail={(tab, customerId = null) => { setMailCustomer(customerId); setMailTab(tab || 'inbox'); }}
          onSendQuote={(id, fileId) => openMailOf(id, `quote:${fileId}`)}
          onOpenSiteModels={() => setShowSites(true)}
          onWriteMail={(id, templateId) => openMailOf(id, `template:${templateId}`)}
          updateSettings={updateSettings}
          timer={workTimer}
          onOpenInCalculator={openInCalculator}
          onOpenMap={placeId => { setMapFocusId(placeId); setShowMap(true); }}
        />
      )}

      {showCharts && (
        <EarningsChartModal
          customers={customers}
          chartType={showCharts.chartType || 'all'}
          onClose={() => setShowCharts(false)}
        />
      )}

      {showOverdue && (
        <OverdueModal customers={allCustomers} onSelectCustomer={setSelectedCustomer} onClose={() => setShowOverdue(false)} />
      )}

      {showRecentTransactions && (
        <RecentTransactionsModal
          customers={customers}
          onSelectCustomer={setSelectedCustomer}
          onClose={() => setShowRecentTransactions(false)}
        />
      )}


      {showClientList && (
        <ClientListModal
          customers={customers.filter(c => c.id !== userProfile?.id)}
          onSelectCustomer={setSelectedCustomer}
          userProfile={userProfile}
          onClose={() => setShowClientList(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          isOpen={showSettings}
          initialTab={settingsTab}
          onClose={() => setShowSettings(false)}
          settings={settings}
          updateSettings={updateSettings}
          setCustomers={setCustomers}
          customers={customers}
        />
      )}

      {showTaskFilter && (
        <TaskFilterModal
          customers={customers}
          onClose={() => setShowTaskFilter(false)}
          onSelectCustomer={setSelectedCustomer}
        />
      )}

      {showTicketDashboard && (
        <TicketDashboardModal
          customers={customers}
          onClose={() => setShowTicketDashboard(false)}
          onSelectCustomer={(customerId) => {
            setSelectedCustomer(customerId);
            // Set active tab to 'tickets' when opening from dashboard
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('setActiveTab', { detail: 'tickets' }));
            }, 100);
          }}
        />
      )}

      {showDataGridView && (
        <DataGridView
          customers={customers}
          onClose={() => setShowDataGridView(false)}
        />
      )}

      {/* User Profile Modal */}
      {showUserProfile && (
        <UserProfileModal
          isOpen={showUserProfile}
          userProfile={userProfile}
          onClose={() => setShowUserProfile(false)}
          onUpdate={updateUserProfile}
        />
      )}

      {/* Gemini AI Assistant */}
      <GeminiChat
        customers={customers}
        events={events}
        userProfile={userProfile}
        chatHistory={chatHistory}
        aiUsageStats={aiUsageStats}
        onUpdateChatHistory={updateChatHistory}
        onUpdateAiUsageStats={updateAiUsageStats}
        settings={settings}
        updateSettings={updateSettings}
      />

      {/* Click outside to close menu */}
      {(showExportMenu || showClientMenu || showNotifications || showUserProfile) && (
        <div className="app-backdrop" onClick={() => { setShowExportMenu(false); setShowClientMenu(false); setShowNotifications(false); setShowUserProfile(false); }} />
      )}

      {/* Automation Editor */}
      {showAutomationEditor && (
        <AutomationEditor
          isOpen={showAutomationEditor}
          onClose={() => setShowAutomationEditor(false)}
          workflows={workflows.filter(w => !w.blocks)}
          workflowLogs={workflowLogs}
          onSaveWorkflow={saveWorkflow}
          onDeleteWorkflow={deleteWorkflow}
          crmData={{ customers, tags: allTags, settings }}
        />
      )}

      {/* CRM Analytics Modal */}
      {showLeads && (
        <LeadsModal
          customers={customers}
          allCustomers={allCustomers}
          settings={settings}
          updateSettings={updateSettings}
          onAddCustomer={addCustomer}
          onUpdateCustomer={updateCustomer}
          onOpenCustomer={c => { setShowLeads(false); setSelectedCustomer(c); }}
          onOpenArchive={() => { setShowLeads(false); setShowArchive(true); }}
          onClose={() => setShowLeads(false)}
        />
      )}

      {showArchive && (
        <ArchiveModal
          customers={allCustomers}
          onRestore={restoreArchived}
          onOpenCustomer={c => { setShowArchive(false); setSelectedCustomer(c); }}
          onClose={() => setShowArchive(false)}
        />
      )}

      {showSites && (
        <Suspense fallback={null}>
          <SiteModels
            settings={settings}
            updateSettings={updateSettings}
            customers={customers}
            onAssign={saveOutside}
            onOpenCustomer={c => { setShowSites(false); setDetailTab('site'); setSelectedCustomer(customers.find(x => x.id === c.id) || c); }}
            onClose={() => setShowSites(false)}
          />
        </Suspense>
      )}

      {showToolbox && (
        <ToolboxModal
          tools={settings.toolbox || []}
          docs={settings.toolboxDocs || []}
          onChangeTools={toolbox => updateSettings({ toolbox })}
          onChangeDocs={toolboxDocs => updateSettings({ toolboxDocs })}
          onClose={() => setShowToolbox(false)}
        />
      )}

      <FileViewer />

      {mailWindow}

      {showStats && (
        <Suspense fallback={null}>
          <WorkStatsModal
            customers={allCustomers}
            prefs={settings.roi || EMPTY_OBJECT}
            ownId={userProfile?.id ?? null}
            onOpenCustomer={c => { setShowStats(false); setSelectedCustomer(c); }}
            onClose={closeStats}
          />
        </Suspense>
      )}

      {showRoi && (
        <Suspense fallback={null}>
          <RoiModal
            customers={allCustomers}
            prefs={settings.roi || EMPTY_OBJECT}
            onChangePrefs={changes => updateSettings(prev => ({ roi: { ...(prev.roi || {}), ...changes } }))}
            onUpdateCustomer={updateCustomer}
            onOpenCustomer={c => { setShowRoi(false); setSelectedCustomer(c); }}
            onClose={closeRoi}
          />
        </Suspense>
      )}

      {showMap && (
        <Suspense fallback={null}>
          <MapModal
            places={settings.map?.places || []}
            view={settings.map?.view}
            layers={settings.map?.layers || (settings.map?.showZones === false ? { zones: false } : undefined)}
            comuniMeta={settings.map?.comuni || EMPTY_OBJECT}
            searched={settings.map?.searched || EMPTY_LIST}
            focusId={mapFocusId}
            customers={allCustomers}
            onChangeMap={fn => updateSettings(prev => ({ map: fn(prev.map || {}) }))}
            onAddCustomer={addCustomer}
            onUpdateCustomer={updateCustomer}
            onOpenCustomer={c => { setShowMap(false); setMapFocusId(null); setSelectedCustomer(c); }}
            onClose={() => { setShowMap(false); setMapFocusId(null); }}
          />
        </Suspense>
      )}

      {showAnalytics && (
        <CRMAnalyticsModal
          customers={customers}
          allCustomers={allCustomers}
          onClose={() => setShowAnalytics(false)}
        />
      )}

      {/* Monitor Modal (UptimeRobot dentro il CRM) */}
      {showMonitor && (
        <MonitorModal
          apiKey={settings.uptimeRobotApiKey || ''}
          onSaveApiKey={key => updateSettings({ uptimeRobotApiKey: key })}
          customers={customers}
          onLinkMonitor={linkMonitorToCustomer}
          onOpenCustomer={c => { setShowMonitor(false); setSelectedCustomer(c); }}
          onClose={() => setShowMonitor(false)}
        />
      )}

      {/* Calcolatore preventivi (copia integrata del calcolatore, resta aperto in background) */}
      <CalculatorModal
        open={showCalculator}
        onClose={closeCalculator}
        customers={customers}
        settings={settings}
        updateSettings={updateSettings}
        updateCustomer={updateCustomer}
        onOpenSettings={openSettingsFromCalculator}
        onOpenCustomer={openCustomerFromCalculator}
        onSendQuote={c => { closeCalculator(); openMailOf(c.id, 'quote'); }}
        request={calcRequest}
        onRequestDone={clearCalcRequest}
        settingsOpen={showSettings}
        onQuick={() => { closeCalculator(); setQuickQuote({}); }}
        workRef={calcWork}
      />
      {quickQuote && (
        <Suspense fallback={null}>
          <QuickQuoteModal
            customers={customers}
            initialCustomer={quickQuote.customer}
            settings={settings}
            hasOpenWork={() => calcWork.current()}
            startsHere={quoteStartsQuick}
            onStartsHere={on => updateSettings({ quoteStart: on ? 'quick' : 'full' })}
            onAddCustomer={addCustomer}
            onUpdateCustomer={updateCustomer}
            onCustomize={(c, three) => { setQuickQuote(null); openInCalculator(c.id || c.name || c.calcConfig ? c : null, true, three); }}
            onEditDocument={(c, fileId) => { setQuickQuote(null); openCustomerFromCalculator(c); openInCalculator({ ...c, calcConfig: quoteOfFile(c, fileId), editDocument: true }, true); }}
            onResume={() => { setQuickQuote(null); setShowCalculator(true); }}
            onSendQuote={c => { setQuickQuote(null); openMailOf(c.id, 'quote'); }}
            onOpenCustomer={c => { setQuickQuote(null); openCustomerFromCalculator(c); }}
            onClose={() => setQuickQuote(null)}
          />
        </Suspense>
      )}

      {/* Barra degli strumenti in basso: ordine e menu ⋯ si scelgono in Impostazioni → Pulsanti */}
      <FloatingDock
        layout={Object.fromEntries(Object.entries(resolveDock(settings.dock)).map(([k, ids]) => [k, ids.filter(id => !(isPhone && ['template', 'sites'].includes(id)))]))}
        badges={{ mail: mailAlerts.count }}
        actions={{
          automations: () => setShowAutomationEditor(true),
          monitor: () => setShowMonitor(true),
          analytics: () => setShowAnalytics(true),
          calculator: () => (quoteStartsQuick ? setQuickQuote({}) : setShowCalculator(true)),
          template: () => { setCalcRequest({ template: true }); setShowCalculator(true); },
          leads: () => setShowLeads(true),
          archive: () => setShowArchive(true),
          toolbox: () => setShowToolbox(true),
          sites: () => setShowSites(true),
          roi: () => setShowRoi(true),
          stats: () => setShowStats(true),
          mail: () => setMailTab('inbox'),
          map: () => { setMapFocusId(null); setShowMap(true); },
        }}
      />

      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap" />
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&icon_names=settings,visibility,visibility_off" />
      <style>{`
        .material-symbols-outlined {
          font-variation-settings:
            'FILL' 0,
            'wght' 400,
            'GRAD' 0,
            'opsz' 24
        }
      `}</style>

      <style>{`
        .app-layout {
          min-height: 100vh;
          display: flex;
          flex-direction: column;
        }

        /* ── Header ── */
        .app-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          padding: 14px 24px;
          background: rgba(255,255,255,0.85);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          border-bottom: 1px solid var(--border-light);
          position: sticky;
          top: 0;
          z-index: 100;
          animation: slideInDown 0.4s var(--ease-out);
          -webkit-app-region: drag;
        }

        .app-header button, .app-header input, .app-header .app-dropdown {
          -webkit-app-region: no-drag;
        }

        .app-header-left {
          display: flex;
          align-items: center;
          flex-shrink: 0;
        }

        .app-logo {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .app-logo-icon {
          width: 36px; height: 36px;
          display: block;
          border-radius: 9px;
          box-shadow: 0 4px 12px rgba(10, 10, 10, 0.25);
        }

        .app-logo-text {
          display: flex;
          flex-direction: column;
        }

        .app-logo-title {
          font-size: 0.9375rem;
          font-weight: 700;
          color: var(--text-primary);
          line-height: 1.2;
        }

        .app-logo-subtitle-tag {
          font-size: 0.6875rem;
          background: var(--primary-ghost);
          color: var(--primary);
          padding: 2px 8px;
          border-radius: 12px;
          font-weight: 600;
        }

        /* ── Search ── */
        .app-header-center {
          position: absolute;
          left: 50%;
          top: 50%;
          transform: translate(-50%, -50%);
          width: 90%;
          max-width: 640px;
          z-index: 10;
          pointer-events: none;
        }

        .app-search-wrapper {
          width: 100%;
          pointer-events: auto;
        }

        .app-search-input {
          width: 100%;
          padding: 12px 16px 12px 44px;
          background: var(--bg-input);
          border: 2px solid transparent;
          border-radius: var(--radius-lg);
          font-size: 0.9375rem;
          transition: all 0.2s;
        }

        .app-search-input:focus {
          background: #fff;
          border-color: var(--primary-light);
          box-shadow: 0 4px 20px rgba(31, 107, 79, 0.1);
          outline: none;
        }

        .app-search-icon {
          position: absolute;
          left: 14px;
          top: 50%;
          transform: translateY(-50%);
          color: var(--text-tertiary);
          font-size: 1rem;
        }

        .app-search-clear {
          position: absolute;
          right: 12px;
          top: 50%;
          transform: translateY(-50%);
          border: none;
          background: none;
          color: var(--text-tertiary);
          cursor: pointer;
          font-size: 0.8rem;
          padding: 4px;
        }

        /* ── Right Section ── */
        .app-header-right {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-shrink: 0;
        }

        .app-view-toggle {
          display: flex;
          background: var(--bg-input);
          padding: 4px;
          border-radius: var(--radius-md);
        }

        .app-view-btn {
          border: none;
          background: none;
          padding: 6px 12px;
          border-radius: var(--radius-sm);
          cursor: pointer;
          color: var(--text-tertiary);
          font-size: 1rem;
          transition: all 0.2s;
        }

        .app-view-btn.active {
          background: #fff;
          color: var(--primary);
          box-shadow: 0 2px 8px rgba(0,0,0,0.05);
        }

        .app-backdrop {
          position: fixed;
          inset: 0;
          z-index: 99;
        }

        /* ── Main Content ── */
        .app-main {
          flex: 1;
          padding: 24px 24px 88px;
          max-width: 1440px;
          margin: 0 auto;
          width: 100%;
        }

        /* ── Responsive ── */
        @media (max-width: 768px) {
          .app-header {
            flex-wrap: wrap;
            padding: 12px 16px;
            gap: 10px;
            /* Sul telefono l'intestazione scorre via con la pagina: occuperebbe un quarto dello schermo */
            position: static;
          }

          /* Le notifiche occupano la larghezza dello schermo invece di uscire a sinistra */
          .notif-dropdown {
            position: fixed !important;
            left: 8px !important;
            right: 8px !important;
            top: 112px !important;
            width: auto !important;
            max-height: 70vh;
            overflow-y: auto;
          }

          .app-header-center {
            position: static;
            transform: none;
            order: 3;
            max-width: 100%;
            width: 100%;
          }

          .app-logo-text {
            display: none;
          }

          /* Il blocco dei pulsanti va a capo invece di allargare la pagina oltre lo schermo */
          .app-header-right {
            flex: 1 1 auto;
            flex-shrink: 1;
            min-width: 0;
            flex-wrap: wrap;
            justify-content: flex-end;
            gap: 8px;
          }

          .app-header-right .app-menu-wrapper,
          .app-header-right > .btn {
            margin-right: 0 !important;
          }

          .app-header-left .btn-icon-sm {
            margin-left: 4px !important;
          }

          .app-new-label {
            display: none;
          }


          .app-main {
            padding: 16px 16px 96px;
          }
        }

        /* ── Telefono: intestazione su una riga (logo, ricerca, notifiche, +, menu) ── */
        @media (max-width: 600px) {
          .app-header {
            flex-wrap: nowrap;
            align-items: center;
            padding: 8px 10px;
            gap: 8px;
          }
          .app-header-left { flex: none; }
          .app-logo { gap: 0; }
          .app-logo-icon { width: 34px; height: 34px; }
          .app-header-center {
            order: 0;
            flex: 1 1 auto;
            width: auto;
            min-width: 0;
          }
          .app-search-input {
            height: 38px;
            padding-top: 0;
            padding-bottom: 0;
            font-size: 16px;
          }
          .app-header-right {
            flex: none;
            flex-wrap: nowrap;
            gap: 6px;
          }
          .app-header-right .btn-primary {
            width: 38px;
            height: 38px;
            min-height: 38px;
            padding: 0;
            justify-content: center;
          }
          .app-header-right .btn-icon { width: 34px; height: 38px; }
          .app-header-right .btn-secondary { min-height: 38px; height: 38px; padding: 0 10px; }
          .notif-dropdown { top: 58px !important; }
          .app-dropdown-item { padding: 12px 16px; font-size: 0.95rem; }
          .app-main {
            padding: 10px 10px 92px;
          }
        }
        .notification-item:hover {
          background: var(--bg-hover) !important;
        }

        /* ── Dropdown ── */
        .app-dropdown {
          position: absolute;
          top: 100%;
          right: 0;
          margin-top: 8px;
          background: #fff;
          border: 1px solid var(--border-light);
          border-radius: var(--radius-md);
          box-shadow: 0 10px 25px rgba(0,0,0,0.15);
          min-width: 180px;
          z-index: 1000;
          overflow: hidden;
          animation: fadeInScale 0.2s var(--ease-spring);
        }

        .app-dropdown-item {
          width: 100%;
          padding: 10px 16px;
          display: flex;
          align-items: center;
          gap: 10px;
          border: none;
          background: none;
          font-family: var(--font);
          font-size: 0.8125rem;
          font-weight: 500;
          color: var(--text-primary);
          cursor: pointer;
          text-align: left;
          transition: all 0.2s;
        }

        .app-dropdown-item:hover {
          background: var(--bg-hover);
          color: var(--primary);
        }

        .app-dropdown-danger {
          color: var(--danger);
        }

        .app-dropdown-danger:hover {
          background: var(--danger-bg);
          color: var(--danger);
        }

        .app-dropdown-divider {
          height: 1px;
          background: var(--border-light);
          margin: 4px 0;
        }
      `}</style>
    </div>
  );
}
