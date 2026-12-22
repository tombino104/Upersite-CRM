// Stili del Calcolatore ROI (RoiModal.jsx)
const ROI_CSS = `
.roi-overlay { position: fixed; inset: 0; z-index: 1500; display: flex; align-items: center; justify-content: center; background: var(--bg-modal-overlay); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
.roi-card { width: 94vw; max-width: 1120px; max-height: 92vh; display: flex; flex-direction: column; overflow: hidden; background: var(--bg-card); border-radius: var(--radius-xl); box-shadow: var(--shadow-xl); color: var(--text-primary); }
.roi-head { display: flex; align-items: center; gap: 16px; padding: 14px 20px; border-bottom: 1px solid var(--border-light); flex-shrink: 0; }
.roi-head h2 { margin: 0; font-size: 1.2rem; flex: 1; }
.roi-close { width: 36px; height: 36px; flex-shrink: 0; border: none; border-radius: 50%; background: var(--bg-input); color: inherit; display: grid; place-items: center; cursor: pointer; }
.roi-close:hover { background: var(--bg-hover); }
.roi-seg { display: inline-flex; gap: 3px; padding: 3px; border-radius: 11px; background: var(--bg-input); }
.roi-seg button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 12px; border: none; border-radius: 8px; background: none; color: var(--text-secondary); font: inherit; font-size: .82rem; font-weight: 600; white-space: nowrap; cursor: pointer; }
.roi-seg button.on { background: var(--bg-card); color: var(--text-primary); box-shadow: var(--shadow-xs); }
.roi-body { flex: 1; min-height: 0; overflow-y: auto; padding: 20px; }
.roi-client { display: grid; grid-template-columns: 330px minmax(0, 1fr); gap: 28px; align-items: start; }
.roi-form h4, .roi-chart h4 { margin: 18px 0 8px; font-size: .85rem; }
.roi-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; align-items: end; }
.roi-prefs { max-width: 400px; margin-bottom: 16px; }
.roi-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.roi-field > span { font-size: .75rem; font-weight: 600; color: var(--text-secondary); }
.roi-input { display: flex; align-items: center; height: 38px; padding: 0 10px; border: 1px solid transparent; border-radius: 10px; background: var(--bg-input); }
.roi-input:focus-within { border-color: var(--primary); }
.roi-input input { flex: 1; min-width: 0; width: 100%; border: none; outline: none; background: none; color: inherit; font: inherit; font-size: .95rem; font-variant-numeric: tabular-nums; }
.roi-input em { font-style: normal; color: var(--text-tertiary); font-size: .85rem; }
.roi-select { height: 38px; width: 100%; padding: 0 10px; border: 1px solid transparent; border-radius: 10px; background: var(--bg-input); color: inherit; font: inherit; font-size: .9rem; }
.roi-note { margin: 12px 0; font-size: .78rem; line-height: 1.5; color: var(--text-secondary); }
.roi-results { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.roi-results > .roi-seg { align-self: flex-start; }
.roi-empty { padding: 40px 24px; border-radius: 14px; background: var(--bg-input); color: var(--text-secondary); text-align: center; font-size: .9rem; line-height: 1.5; }
.roi-hero { padding: 18px 20px; border-radius: 14px; background: var(--primary); color: #fff; }
.roi-hero b { display: block; font-size: 1.5rem; line-height: 1.2; margin-bottom: 4px; }
.roi-hero span { font-size: .88rem; }
.roi-scenarios { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.roi-scenario { padding: 12px 14px; border-radius: 12px; background: var(--bg-input); display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.roi-scenario.mid { background: var(--primary-ghost); }
.roi-scenario span { font-size: .76rem; font-weight: 600; color: var(--text-secondary); }
.roi-scenario b { font-size: 1.25rem; font-variant-numeric: tabular-nums; }
.roi-scenario small { font-size: .74rem; color: var(--text-secondary); }
.roi-card .neg { color: var(--danger); }
.roi-card .pos { color: var(--primary); }
.roi-chart h4 { margin-top: 0; }
.roi-actions { display: flex; justify-content: flex-end; gap: 8px; }
.roi-actions .btn { display: inline-flex; align-items: center; gap: 7px; }
.roi-message { padding: 10px 14px; border-radius: 10px; font-size: .85rem; }
.roi-message.ok { background: var(--success-bg); }
.roi-message.bad { background: var(--danger-bg); color: var(--danger); }
.roi-table-wrap { overflow-x: auto; margin-top: 14px; }
.roi-table { width: 100%; border-collapse: collapse; font-size: .85rem; font-variant-numeric: tabular-nums; }
.roi-table th { padding: 8px; text-align: right; font-size: .72rem; font-weight: 600; color: var(--text-secondary); border-bottom: 1px solid var(--border); white-space: nowrap; }
.roi-table td { padding: 8px; text-align: right; border-bottom: 1px solid var(--border-light); white-space: nowrap; }
.roi-table th:first-child, .roi-table td:first-child { text-align: left; }
.roi-link { display: inline-flex; align-items: center; gap: 5px; padding: 0; border: none; background: none; color: inherit; font: inherit; font-weight: 600; text-align: left; cursor: pointer; }
.roi-link:hover { color: var(--primary); }
.roi-cell { width: 76px; height: 30px; padding: 0 8px; border: 1px solid transparent; border-radius: 8px; background: var(--bg-input); color: inherit; font: inherit; text-align: right; outline: none; }
.roi-cell:focus { border-color: var(--primary); }
@media (max-width: 860px) { .roi-client { grid-template-columns: 1fr; gap: 18px; } }
@media (max-width: 600px) {
  .roi-card { width: 100%; height: 100%; max-height: none; border-radius: 0; }
  .roi-head { flex-wrap: wrap; gap: 8px; padding: calc(10px + env(safe-area-inset-top)) 14px 10px; }
  .roi-head h2 { font-size: 1.1rem; }
  .roi-head .roi-seg { order: 3; width: 100%; }
  .roi-head .roi-seg button { flex: 1; }
  .roi-body { padding: 14px 14px calc(18px + env(safe-area-inset-bottom)); }
  .roi-input input, .roi-select, .roi-cell { font-size: 16px; }
  .roi-form h4 { margin: 14px 0 6px; }
  .roi-hero { padding: 14px; }
  .roi-hero b { font-size: 1.2rem; }
  .roi-scenarios { gap: 6px; }
  .roi-scenario { padding: 9px; }
  .roi-scenario b { font-size: 1rem; }
  .roi-scenario small { font-size: .68rem; }
  .roi-actions .btn { flex: 1; justify-content: center; }
  .roi-table thead { display: none; }
  .roi-table tr { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px 10px; padding: 12px 0; border-bottom: 1px solid var(--border-light); }
  .roi-table td, .roi-table td:first-child { padding: 0; border: none; text-align: left; }
  .roi-table td:first-child { grid-column: 1 / -1; font-size: .95rem; }
  .roi-table td:not(:first-child)::before { content: attr(data-label); display: block; font-size: .66rem; color: var(--text-secondary); }
}
`;

export default ROI_CSS;
