// Stili delle email: linea del tempo nella scheda cliente (cm-), finestra Email (ml-), casella (mb-) e testo di un'email (mt-)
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
.cm-read { margin-top: 10px; padding: 12px 14px; border-radius: 12px; background: var(--bg-input); font-size: .85rem; line-height: 1.55; overflow-wrap: anywhere; }
.cm-read > b { display: block; margin-bottom: 6px; }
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
textarea.cm-field.short { min-height: 84px; max-height: 32vh; }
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
.cm-tool { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; font-size: .8rem; }
.cm-tool:disabled { opacity: .5; cursor: default; }
textarea.cm-field.over { border-color: var(--primary); background: var(--primary-ghost); }
.cm-preview { height: auto; min-height: 84px; max-height: 60vh; padding: 10px 12px; overflow-y: auto; line-height: 1.55; }
.cm-photos { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.cm-photo { position: relative; width: 92px; display: flex; flex-direction: column; gap: 4px; align-items: center; font-size: .74rem; color: var(--text-secondary); }
.cm-photo img { width: 92px; height: 64px; object-fit: cover; border-radius: 9px; border: 1px solid var(--border); background: var(--bg-input); }
.cm-photo .cm-link { font-size: .72rem; }
.cm-photo-x { position: absolute; top: 4px; right: 4px; width: 22px; height: 22px; display: grid; place-items: center; border: none; border-radius: 50%; background: rgba(23, 32, 28, .7); color: #fff; cursor: pointer; }
.cm-pick { width: auto; max-width: 180px; height: 36px; padding: 0 8px; font-size: .84rem; }
.cm-later { width: 36px; height: 36px; padding: 0; justify-content: center; }
.cm-compose.compact { padding: 0; border: none; border-radius: 0; background: none; }
.cm-compose.compact .cm-send { margin-top: 10px; }
.cm-summary { display: flex; align-items: baseline; gap: 10px; margin-bottom: 8px; font-size: .82rem; color: var(--text-secondary); }
.cm-summary span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cm-summary b { font-weight: 600; color: var(--text-primary); }
.compact .cm-label:first-child { margin-top: 0; }
.compact .cm-label + .cm-field + .cm-field, .compact .cm-field + textarea, .compact .cm-field + .cm-preview { margin-top: 10px; }
.mt-text { white-space: pre-wrap; overflow-wrap: anywhere; }
.mt-text a, .mb-stranger .cm-link { color: var(--primary); }
.mt-photo { display: inline-block; max-width: 100%; vertical-align: top; }
.mt-photo img { display: block; max-width: min(100%, 460px); max-height: 420px; border-radius: 10px; }
.mt-more { display: block; margin-top: 8px; }
.mt-quoted { margin-top: 8px; padding-left: 12px; border-left: 2px solid var(--border); color: var(--text-secondary); font-size: .95em; }
.mt-files { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.mt-file { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; height: 34px; padding: 0 11px; border: 1px solid var(--border); border-radius: 9px; background: var(--bg-card); color: var(--text-primary); font-size: .8rem; font-weight: 600; text-decoration: none; }
.mt-file:hover { background: var(--bg-hover); }
.mt-file span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mt-file small { font-weight: 500; color: var(--text-secondary); white-space: nowrap; }
.mt-thumb img { display: block; width: 120px; height: 90px; object-fit: cover; border-radius: 10px; border: 1px solid var(--border); }
.mb { height: 100%; display: grid; grid-template-columns: minmax(270px, 340px) minmax(0, 1fr); }
.mb-side { min-height: 0; display: flex; flex-direction: column; border-right: 1px solid var(--border-light); }
.mb-search { display: flex; gap: 6px; padding: 12px; }
.mb-search label { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 11px; border: 1px solid transparent; border-radius: 10px; background: var(--bg-input); color: var(--text-secondary); }
.mb-search label:focus-within { border-color: var(--primary); }
.mb-search input { flex: 1; min-width: 0; border: none; outline: none; background: none; color: var(--text-primary); font: inherit; font-size: .88rem; }
.mb-icon { width: 38px; height: 38px; flex-shrink: 0; display: grid; place-items: center; border: none; border-radius: 10px; background: none; color: var(--text-secondary); cursor: pointer; }
.mb-icon:hover { background: var(--bg-hover); color: var(--text-primary); }
.mb-icon.spin svg { animation: mb-spin 1s linear infinite; }
@keyframes mb-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .mb-icon.spin svg { animation: none; } }
.mb-filter { padding: 0 12px 10px; }
.mb-notice { margin: 0 12px 10px; padding: 12px; border-radius: 12px; background: var(--warning-bg); font-size: .84rem; line-height: 1.4; }
.mb-notice b { display: block; margin-bottom: 8px; font-weight: 600; }
.mb-notice .btn, .mb-actions .btn { display: inline-flex; align-items: center; gap: 7px; }
.mb-note { margin: 0; padding: 0 14px 10px; font-size: .78rem; line-height: 1.4; color: var(--text-secondary); }
.mb-note.bad, .mb-error { color: var(--danger); }
.mb-list { flex: 1; min-height: 0; overflow-y: auto; padding: 0 8px 12px; }
.mb-list h4 { margin: 14px 8px 6px; font-size: .78rem; font-weight: 600; color: var(--text-secondary); }
.mb-row { width: 100%; display: grid; grid-template-columns: 38px minmax(0, 1fr) auto; gap: 1px 10px; align-items: center; padding: 9px 8px; border: none; border-radius: 12px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.mb-row:hover { background: var(--bg-hover); }
.mb-row.on { background: var(--primary-ghost); }
.mb-row i { grid-row: 1 / 3; width: 38px; height: 38px; display: grid; place-items: center; border-radius: 50%; background: var(--bg-input); color: var(--text-secondary); font-size: .78rem; font-style: normal; font-weight: 700; }
.mb-row.on i, .mb-row.unread i { background: var(--primary); color: #fff; }
.mb-row b, .mb-row span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mb-row b { font-size: .89rem; font-weight: 600; }
.mb-row time { font-size: .74rem; color: var(--text-secondary); white-space: nowrap; }
.mb-row span { font-size: .8rem; color: var(--text-secondary); }
.mb-row.unread span { color: var(--text-primary); font-weight: 600; }
.mb-row em { justify-self: end; display: grid; place-items: center; color: var(--text-tertiary); font-style: normal; }
.mb-row em.bad { color: var(--danger); }
.mb-row em.new { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; background: var(--primary); color: #fff; font-size: .72rem; font-weight: 700; }
.mb-main { min-width: 0; min-height: 0; display: flex; flex-direction: column; background: var(--bg); }
.mb-blank { align-items: center; justify-content: center; gap: 8px; color: var(--text-tertiary); font-size: .9rem; }
.mb-blank p { margin: 0; }
.mb-head { display: flex; align-items: center; gap: 8px; min-height: 58px; padding: 6px 12px 6px 20px; border-bottom: 1px solid var(--border-light); background: var(--bg-card); }
.mb-back { display: none; width: 36px; height: 36px; flex-shrink: 0; place-items: center; border: none; border-radius: 10px; background: none; color: inherit; cursor: pointer; }
.mb-who { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; }
.mb-who .roi-link { max-width: 100%; font-size: 1rem; }
.mb-who span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .78rem; color: var(--text-secondary); }
.mb-thread { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; padding: 20px; }
.mb-empty { margin: auto; padding: 24px; text-align: center; font-size: .88rem; line-height: 1.5; color: var(--text-secondary); }
.mb-mail { max-width: min(680px, 86%); padding: 11px 15px 13px; border-radius: 16px; font-size: .9rem; line-height: 1.55; }
.mb-mail.in { align-self: flex-start; border-bottom-left-radius: 5px; background: var(--bg-card); box-shadow: var(--shadow-xs); }
.mb-mail.out { align-self: flex-end; border-bottom-right-radius: 5px; background: var(--primary-glow); }
.mb-mail.waiting { background: var(--bg-card); outline: 1px dashed var(--border); }
.mb-mail.bad { outline: 1px solid var(--danger); }
.mb-mail header { display: flex; align-items: center; gap: 7px; margin-bottom: 3px; font-size: .77rem; color: var(--text-secondary); }
.mb-mail header b { color: var(--text-primary); font-weight: 600; }
.mb-mail header time { margin-left: auto; padding-left: 14px; white-space: nowrap; }
.mb-mail.bad header svg { color: var(--danger); }
.mb-mail h5 { margin: 2px 0 6px; font-size: .92rem; font-weight: 600; }
.mb-error, .mb-stranger { margin: 8px 0 0; font-size: .8rem; }
.mb-stranger { color: var(--text-secondary); }
.mb-stranger .cm-link { font-size: .8rem; }
.mb-stranger svg { vertical-align: -2px; }
.mb-foot { flex-shrink: 0; max-height: 66%; overflow-y: auto; padding: 12px 20px; border-top: 1px solid var(--border-light); background: var(--bg-card); }
.mb-foot .cm-send { position: sticky; bottom: -12px; margin: 0 -20px -12px; padding: 10px 20px 12px; background: var(--bg-card); }
.mb-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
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
  .mb { grid-template-columns: minmax(0, 1fr); }
  .mb-main, .mb.reading .mb-side { display: none; }
  .mb.reading .mb-main { display: flex; }
  .mb-side { border-right: none; }
  .mb-back { display: grid; }
  .mb-head { min-height: 50px; padding: 4px 6px; }
  .mb-thread { gap: 9px; padding: 12px; }
  .mb-mail { max-width: 92%; padding: 9px 12px 11px; }
  .mb-foot { max-height: 74%; padding: 10px 12px calc(10px + env(safe-area-inset-bottom)); }
  .mb-foot .cm-send { bottom: calc(-10px - env(safe-area-inset-bottom)); margin: 0 -12px calc(-10px - env(safe-area-inset-bottom)); padding: 10px 12px calc(10px + env(safe-area-inset-bottom)); }
  .mb-new { flex: 0 0 auto; padding: 0 12px; }
  .mb-new span { display: none; }
  .mb-actions .cm-pick { flex: 1; max-width: none; }
  .mb-search input { font-size: 16px; }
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
  .cm-pick { max-width: 128px; }
  .cm-banner { padding: 10px 12px; margin-bottom: 12px; }
  .cm-send .btn-primary { flex: 1; justify-content: center; }
}
`;

export default MAIL_CSS;
