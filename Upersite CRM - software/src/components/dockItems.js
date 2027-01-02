import {
  IconAutomations, IconMonitor, IconAnalytics, IconCalculator, IconLeads, IconArchive, IconToolbox, IconMap, IconRoi, IconMail, IconStats, IconTemplate, IconSites,
} from './dockIcons';

// Barra degli strumenti in basso: elenco, icone e disposizione scelta nelle Impostazioni (settings.dock).

// L'ordine di questo elenco è la disposizione predefinita (da sinistra a destra)
export const DOCK_ITEMS = [
  {
    id: 'automations', title: 'Automazioni', colors: ['#7C3AED', '#6D28D9'], glow: '124, 58, 237', tilt: -5,
    Icon: IconAutomations,
  },
  {
    id: 'monitor', title: 'Monitoraggio', colors: ['#10B981', '#059669'], glow: '16, 185, 129', tilt: 5,
    Icon: IconMonitor,
  },
  {
    id: 'analytics', title: 'Panoramica Business', colors: ['#2F6FA8', '#0652DD'], glow: '9, 132, 227', tilt: -4,
    Icon: IconAnalytics,
  },
  {
    id: 'calculator', title: 'Calcolatore preventivi', colors: ['#F59E0B', '#D97706'], glow: '245, 158, 11', tilt: 5,
    Icon: IconCalculator,
  },
  {
    id: 'template', title: 'Modello preventivo', colors: ['#3F3F46', '#18181B'], glow: '24, 24, 27', tilt: 4,
    Icon: IconTemplate,
  },
  {
    id: 'sites', title: 'Modelli dei siti', colors: ['#5B6CB8', '#3F4E96'], glow: '63, 78, 150', tilt: -5,
    Icon: IconSites,
  },
  {
    id: 'roi', title: 'Calcolatore ROI', colors: ['#5B8DB8', '#2F6FA8'], glow: '47, 111, 168', tilt: -4,
    Icon: IconRoi,
  },
  {
    id: 'stats', title: 'Statistiche', colors: ['#3E8E7E', '#1F6B4F'], glow: '31, 107, 79', tilt: 5,
    Icon: IconStats,
  },
  {
    id: 'leads', title: 'Pipeline prospect', colors: ['#2F8F8A', '#0F766E'], glow: '20, 184, 166', tilt: 5,
    Icon: IconLeads,
  },
  {
    id: 'mail', title: 'Email', colors: ['#3A9A6B', '#1F6B4F'], glow: '31, 107, 79', tilt: -4,
    Icon: IconMail,
  },
  {
    id: 'map', title: 'Mappa attività', colors: ['#2FAE76', '#1F6B4F'], glow: '31, 138, 91', tilt: -4,
    Icon: IconMap,
  },
  {
    id: 'archive', title: 'Archivio clienti', colors: ['#94A3B8', '#5E665F'], glow: '100, 116, 139', tilt: 5,
    Icon: IconArchive,
  },
  {
    id: 'toolbox', title: 'Cassetta degli attrezzi', colors: ['#F97316', '#C2410C'], glow: '249, 115, 22', tilt: 5,
    Icon: IconToolbox,
  },
];

export const DOCK_ITEM_BY_ID = Object.fromEntries(DOCK_ITEMS.map(item => [item.id, item]));

export const DEFAULT_DOCK = { main: DOCK_ITEMS.map(i => i.id), more: [] };

// Disposizione valida a partire da quella salvata: ignora id sconosciuti e doppioni,
// e mette in barra i pulsanti che non compaiono da nessuna parte (es. aggiunti da una versione nuova).
export function resolveDock(saved) {
  const seen = new Set();
  const clean = list => (Array.isArray(list) ? list : []).filter(id => DOCK_ITEM_BY_ID[id] && !seen.has(id) && seen.add(id));
  const main = clean(saved?.main);
  const more = clean(saved?.more);
  const missing = DOCK_ITEMS.map(i => i.id).filter(id => !seen.has(id));
  return { main: [...main, ...missing], more };
}
