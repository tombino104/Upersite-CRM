// Stili delle email: linea del tempo nella scheda cliente (cm-) e finestra Email (ml-)
const MAIL_CSS = `
.cm { display: flex; flex-direction: column; max-width: 760px; }
.cm-banner { display: flex; align-items: center; gap: 12px; padding: 12px 14px; margin-bottom: 18px; border-radius: 12px; background: var(--warning-bg); font-size: .85rem; line-height: 1.45; }
.cm-banner span { flex: 1; }
.cm-step { display: grid; grid-template-columns: 38px minmax(0, 1fr); gap: 14px; }
.cm-rail { display: flex; flex-direction: column; align-items: center; }
.cm-rail::after { content: ''; flex: 1; width: 2px; min-height: 14px; background: var(--border); }
.cm-step.last .cm-rail::after { display: none; }
.cm-dot { width: 38px; height: 38px; flex-shrink: 0; display: grid; place-items: center; border: 2px solid var(--border); border-radius: 50%; background: var(--bg-card); color: var(--text-secondary); }
.cm-dot.done { border-color: var(--primary); background: var(--primary); color: #fff; }
.cm-dot.wait { border-color: var(--primary); color: var(--primary); }
.cm-dot.bad { border-color: var(--danger); color: var(--danger); }
.cm-content { min-width: 0; padding: 7px 0 22px; }
.cm-title { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 8px; font-size: .92rem; font-weight: 600; }
.cm-title small { font-size: .78rem; font-weight: 500; color: var(--text-secondary); }
.cm-sub { margin-top: 2px; font-size: .82rem; line-height: 1.45; color: var(--text-secondary); overflow-wrap: anywhere; }
.cm-sub.bad { color: var(--danger); }
.cm-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
.cm-row .btn, .ml-actions .btn { display: inline-flex; align-items: center; gap: 7px; }
.cm-link { padding: 0; border: none; background: none; color: var(--primary); font: inherit; font-size: .82rem; font-weight: 600; cursor: pointer; }
.cm-link:hover { text-decoration: underline; }
.cm-link.muted { color: var(--text-secondary); font-weight: 500; }
.cm-read { margin-top: 10px; padding: 12px 14px; border-radius: 12px; background: var(--bg-input); font-size: .85rem; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.cm-read b { display: block; margin-bottom: 6px; }
.cm-compose { padding: 14px; border: 1px solid var(--border); border-radius: 14px; background: var(--bg-card); }
.cm-track { display: flex; align-items: center; margin-bottom: 14px; }
.cm-track div { display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: .7rem; font-weight: 600; color: var(--text-secondary); }
.cm-track i { width: 30px; height: 30px; display: grid; place-items: center; border: 2px solid var(--border); border-radius: 50%; font-style: normal; }
.cm-track div.on { color: var(--primary); }
.cm-track div.on i { border-color: var(--primary); background: var(--primary-ghost); }
.cm-track hr { flex: 0 1 70px; height: 4px; margin: 0 6px 18px; border: none; border-radius: 2px; background: var(--border); }
.cm-track hr.on { background: var(--primary); }
.cm-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.cm-chip { height: 32px; padding: 0 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--bg-card); color: var(--text-primary); font: inherit; font-size: .82rem; font-weight: 600; cursor: pointer; }
.cm-chip:hover { background: var(--bg-hover); }
.cm-chip.on { border-color: var(--primary); background: var(--primary-ghost); color: var(--primary); }
.cm-label { display: block; margin: 12px 0 5px; font-size: .75rem; font-weight: 600; color: var(--text-secondary); }
.cm-field { width: 100%; box-sizing: border-box; height: 38px; padding: 0 12px; border: 1px solid transparent; border-radius: 10px; background: var(--bg-input); color: inherit; font: inherit; font-size: .9rem; outline: none; }
.cm-field:focus { border-color: var(--primary); }
textarea.cm-field { height: auto; padding: 10px 12px; line-height: 1.55; resize: vertical; field-sizing: content; min-height: 190px; max-height: 60vh; }
textarea.cm-field.short { min-height: 84px; }
.cm-missing { margin-top: 8px; padding: 9px 12px; border-radius: 10px; background: var(--warning-bg); font-size: .82rem; line-height: 1.5; }
.cm-missing b { font-weight: 700; }
.cm-files { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 10px; }
.cm-file { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; height: 30px; padding: 0 4px 0 10px; border-radius: 9px; background: var(--bg-input); font-size: .8rem; }
.cm-file span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cm-file button { width: 24px; height: 24px; display: grid; place-items: center; border: none; border-radius: 6px; background: none; color: inherit; cursor: pointer; }
.cm-file button:hover { background: var(--bg-hover); }
.cm-files select { width: auto; max-width: 210px; height: 30px; padding: 0 8px; font-size: .8rem; }
.cm-check { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: .84rem; cursor: pointer; }
.cm-check input { width: 16px; height: 16px; flex-shrink: 0; accent-color: var(--primary); }
.cm-error { margin-top: 10px; font-size: .84rem; font-weight: 600; color: var(--danger); }
.cm-compose .cm-send { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin-top: 14px; }
.cm-send .btn { display: inline-flex; align-items: center; gap: 7px; }
.cm-saved { margin-left: auto; font-size: .76rem; color: var(--text-tertiary); }
.ml-section { margin: 0 0 22px; }
.ml-section h4 { margin: 0 0 8px; font-size: .85rem; }
.ml-row { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 14px; padding: 10px 12px; border: none; border-bottom: 1px solid var(--border-light); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.ml-row:hover { background: var(--bg-hover); }
.ml-row b { font-size: .88rem; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ml-row span { font-size: .8rem; color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ml-row time { font-size: .8rem; color: var(--text-secondary); text-align: right; white-space: nowrap; }
.ml-row .bad { grid-column: 1 / -1; color: var(--danger); white-space: normal; }
.ml-templates { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 24px; align-items: start; }
.ml-list { display: flex; flex-direction: column; gap: 3px; }
.ml-list button { padding: 9px 12px; border: none; border-radius: 10px; background: none; color: inherit; font: inherit; font-size: .87rem; text-align: left; cursor: pointer; }
.ml-list button:hover { background: var(--bg-hover); }
.ml-list button.on { background: var(--primary-ghost); color: var(--primary); font-weight: 600; }
.ml-list .btn { margin-top: 8px; text-align: center; justify-content: center; font-size: .8125rem; }
.ml-two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
.ml-account { max-width: 560px; }
.ml-hint { margin: 6px 0 0; font-size: .79rem; line-height: 1.5; color: var(--text-secondary); }
.ml-hint a { color: var(--primary); font-weight: 600; }
.ml-steps { margin: 0; padding: 0; list-style: none; counter-reset: passo; }
.ml-steps > li { position: relative; padding: 0 0 20px 40px; counter-increment: passo; }
.ml-steps > li::before { content: counter(passo); position: absolute; left: 0; top: -2px; width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; background: var(--primary-ghost); color: var(--primary); font-size: .82rem; font-weight: 700; }
.ml-steps > li.done::before { content: '✓'; background: var(--primary); color: #fff; }
.ml-steps p, .ml-box p { margin: 4px 0 0; font-size: .84rem; line-height: 1.5; color: var(--text-secondary); }
.ml-steps b, .ml-box b { font-size: .92rem; font-weight: 600; }
.ml-steps p b { font-size: inherit; color: var(--text-primary); }
.ml-steps .btn, .ml-box .btn, .ml-copy .btn { display: inline-flex; align-items: center; gap: 7px; text-decoration: none; }
.ml-copy { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
.ml-copy input { flex: 1; min-width: 0; font-size: .82rem; }
.ml-ok { display: inline-flex; align-items: center; gap: 5px; font-size: .84rem; font-weight: 600; color: var(--primary); }
.ml-box { padding: 14px 16px; border-radius: 14px; background: var(--bg-input); overflow-wrap: anywhere; }
.ml-box .btn-secondary { background: var(--bg-card); }
.cm-compose .btn:disabled, .ml-account .btn:disabled { opacity: .45; cursor: not-allowed; }
.ml-box > b { display: flex; align-items: center; gap: 7px; }
.ml-box.ok { background: var(--success-bg); }
.ml-box.warn { background: var(--warning-bg); }
.ml-sender { margin-top: 24px; padding-top: 18px; border-top: 1px solid var(--border-light); }
.ml-sender h4 { margin: 0; font-size: .92rem; }
.ml-message a { color: inherit; font-weight: 600; }
.ml-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 18px; }
.ml-message { margin-top: 12px; padding: 10px 14px; border-radius: 10px; font-size: .85rem; line-height: 1.45; }
.ml-message.ok { background: var(--success-bg); }
.ml-message.bad { background: var(--danger-bg); color: var(--danger); }
@media (max-width: 760px) {
  .ml-templates { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  .ml-list { flex-direction: row; overflow-x: auto; padding-bottom: 4px; }
  .ml-list button { flex-shrink: 0; white-space: nowrap; padding: 7px 11px; }
  .ml-list .btn { margin-top: 0; }
}
@media (max-width: 600px) {
  .cm-step { grid-template-columns: 30px minmax(0, 1fr); gap: 10px; }
  .cm-dot { width: 30px; height: 30px; }
  .cm-content { padding: 4px 0 16px; }
  .cm-step.composing { display: block; }
  .cm-step.composing > .cm-rail { display: none; }
  .cm-compose { padding: 12px; }
  .cm-field, textarea.cm-field, .cm-files select { font-size: 16px; }
  .cm-banner { padding: 10px 12px; margin-bottom: 12px; }
  .cm-send .btn-primary { flex: 1; justify-content: center; }
}
`;

export default MAIL_CSS;
