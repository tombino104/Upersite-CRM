// Stili delle email: scrittura (cm-), finestra Email (ml-), conversazioni (mb-), testo di un'email (mt-) e sequenze (sq-)
const MAIL_CSS = `
.cm-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
.cm-row .btn, .ml-actions .btn { display: inline-flex; align-items: center; gap: 7px; }
.cm-link { padding: 0; border: none; background: none; color: var(--primary); font: inherit; font-size: .82rem; font-weight: 600; cursor: pointer; }
.cm-link:hover { text-decoration: underline; }
.cm-link.muted { color: var(--text-secondary); font-weight: 500; }
.cm-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.cm-chip { height: 32px; padding: 0 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--bg-card); color: var(--text-primary); font: inherit; font-size: .82rem; font-weight: 600; cursor: pointer; }
.cm-chip:hover { background: var(--bg-hover); }
.cm-chip.on { border-color: var(--primary); background: var(--primary-ghost); color: var(--primary); }
.cm-label { display: block; margin: 12px 0 5px; font-size: .75rem; font-weight: 600; color: var(--text-secondary); }
.cm-field { width: 100%; box-sizing: border-box; height: 38px; padding: 0 12px; border: 1px solid transparent; border-radius: 10px; background: var(--bg-input); color: inherit; font: inherit; font-size: .9rem; outline: none; }
.cm-field:focus { border-color: var(--primary); }
.cm-text { min-height: 190px; max-height: 60vh; }
.cm-missing { margin-top: 8px; padding: 9px 12px; border-radius: 10px; background: var(--warning-bg); font-size: .82rem; line-height: 1.5; }
.cm-missing b { font-weight: 700; }
.cm-files { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 10px; }
.cm-file { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; height: 30px; padding: 0 4px 0 10px; border-radius: 9px; background: var(--bg-input); font-size: .8rem; }
.cm-file button { width: 24px; height: 24px; display: grid; place-items: center; border: none; border-radius: 6px; background: none; color: inherit; cursor: pointer; }
.cm-file button:hover { background: var(--bg-hover); }
.cm-file .cm-file-open { display: block; width: auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: inherit; }
.cm-file .cm-file-open:hover { background: none; text-decoration: underline; }
.cm-files select { width: auto; max-width: 210px; height: 30px; padding: 0 8px; font-size: .8rem; }
.cm-check { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: .84rem; cursor: pointer; }
.cm-check input { width: 16px; height: 16px; flex-shrink: 0; accent-color: var(--primary); }
.cm-error { margin-top: 10px; font-size: .84rem; font-weight: 600; color: var(--danger); }
.cm-saved { margin-left: auto; font-size: .76rem; color: var(--text-tertiary); }
.cm-tool { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; font-size: .8rem; }
.cm-text.writing { opacity: .55; }
.ma-box { display: grid; gap: 8px; margin-top: 8px; padding: 10px; border-radius: 12px; background: var(--bg-input); }
.ma-ask { display: flex; gap: 8px; }
.ma-ask .cm-field { flex: 1; min-width: 0; background: var(--bg-card); }
.ma-ask .btn { display: inline-flex; flex: none; align-items: center; gap: 6px; }
.ma-box .cm-error, .ma-box .cm-missing { margin-top: 0; }
.ma-note { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; font-size: .76rem; color: var(--text-tertiary); }
.ma-note .cm-link { display: inline-flex; align-items: center; gap: 5px; font-size: .8rem; }
.cm-text.over { border-color: var(--primary); background: var(--primary-ghost); }
.cm-preview { height: auto; min-height: 84px; max-height: 60vh; padding: 10px 12px; overflow-y: auto; line-height: 1.55; }
.cm-photos { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.cm-photo { position: relative; width: 92px; display: flex; flex-direction: column; gap: 4px; align-items: center; font-size: .74rem; color: var(--text-secondary); }
.cm-photo-open { display: block; padding: 0; border: none; background: none; cursor: zoom-in; }
.cm-photo img { width: 92px; height: 64px; object-fit: cover; border-radius: 9px; border: 1px solid var(--border); background: var(--bg-input); }
.cm-photo .cm-link { font-size: .72rem; }
.cm-photo-x { position: absolute; top: 4px; right: 4px; width: 22px; height: 22px; display: grid; place-items: center; border: none; border-radius: 50%; background: rgba(23, 32, 28, .7); color: #fff; cursor: pointer; }
.cm-pick { width: auto; max-width: 180px; height: 36px; padding: 0 8px; font-size: .84rem; }
.cm-seq { margin-bottom: 8px; font-size: .78rem; color: var(--text-secondary); }
.mt-text { white-space: pre-wrap; overflow-wrap: anywhere; }
.mt-text a, .mb-stranger .cm-link { color: var(--primary); }
.mt-photo, .mt-thumb { padding: 0; border: none; background: none; cursor: zoom-in; }
.mt-photo { display: inline-block; max-width: 100%; vertical-align: top; text-align: left; }
.mt-photo img { display: block; max-width: min(100%, 460px); max-height: 420px; border-radius: 10px; }
.mt-more { display: block; margin-top: 8px; }
.mt-quoted { margin-top: 8px; padding-left: 12px; border-left: 2px solid var(--border); color: var(--text-secondary); font-size: .95em; }
.mt-files { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.mt-file { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; height: 34px; padding: 0 11px; border: 1px solid var(--border); border-radius: 9px; background: var(--bg-card); color: var(--text-primary); font: inherit; font-size: .8rem; font-weight: 600; text-decoration: none; cursor: pointer; }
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
.mb-hint { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; padding: 0 12px 8px 14px; }
.mb-hint .cm-link { display: inline-flex; align-items: center; gap: 7px; }
.mb-hint-x { width: 28px; height: 28px; display: grid; place-items: center; border: none; border-radius: 8px; background: none; color: var(--text-tertiary); cursor: pointer; }
.mb-hint p { flex-basis: 100%; margin: 0; }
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
.mb-card { flex: 1; min-width: 0; min-height: 0; display: flex; }
.mb-main.embedded { flex: 1; display: flex; }
.mb-top { display: flex; align-items: center; gap: 12px; margin: 14px 20px 0; }
.mb-top b { flex: 1; margin: 0; }
.mb-mark { align-self: center; display: flex; align-items: center; gap: 7px; margin: 0; font-size: .8rem; color: var(--text-secondary); }
.mb-gmail { margin-left: auto; }
.mb-blank { align-items: center; justify-content: center; gap: 8px; color: var(--text-tertiary); font-size: .9rem; }
.mb-blank p { margin: 0; }
.mb-head { display: flex; align-items: center; gap: 8px; min-height: 58px; padding: 6px 12px 6px 20px; border-bottom: 1px solid var(--border-light); background: var(--bg-card); }
.cm-to { flex: 1 0 100%; margin: 0; font-size: .82rem; color: var(--text-secondary); overflow-wrap: anywhere; }
.cm-to b { color: var(--text-primary); }
.cm-to.bad, .cm-to.bad b { color: var(--danger); }
.md { max-width: 760px; }
.md-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 14px; padding: 12px 0; border-bottom: 1px solid var(--border-light); }
.md-name { flex: 1 1 240px; min-width: 0; }
.md-name .cm-field { width: 100%; box-sizing: border-box; font-weight: 600; }
.md-name small { display: block; margin-top: 4px; font-size: .78rem; color: var(--text-secondary); }
.md-name .cm-check { margin-top: 8px; }
.cm-hint { flex-shrink: 0; margin: 0 16px 10px; font-size: .8rem; color: var(--text-secondary); }
.md-tools { display: flex; align-items: center; gap: 4px; }
.md-tools .btn { display: inline-flex; align-items: center; gap: 7px; }
.mb-plus { background: var(--primary); color: #fff; }
.mb-plus:hover { background: var(--primary); color: #fff; filter: brightness(1.08); }
.mb-head .mn-back { display: grid; margin-left: -8px; }
.mb-head h3 { margin: 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 1rem; }
.mn { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 620px; padding: 18px 20px 0; box-sizing: border-box; }
.mn-to, .mn-new .cm-field { width: 100%; box-sizing: border-box; }
.mn-new { display: grid; gap: 8px; padding: 15px; border-radius: 14px; background: var(--primary-ghost); }
.mn-new b { overflow-wrap: anywhere; font-size: .92rem; }
.mn-new label, .mn-new small { font-size: .82rem; color: var(--text-secondary); }
.mn-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
.mn-actions .btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; }
.mn-list { flex: 1; min-height: 0; overflow-y: auto; margin: 0 -8px; padding-bottom: 14px; }
.mn-list h4 { margin: 8px 8px 6px; font-size: .78rem; font-weight: 600; color: var(--text-secondary); }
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
.ml-sender .ml-next { margin-top: 26px; }
.ml-message a { color: inherit; font-weight: 600; }
.ml-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 18px; }
.ml-message { margin-top: 12px; padding: 10px 14px; border-radius: 10px; font-size: .85rem; line-height: 1.45; }
.ml-message.ok { background: var(--success-bg); }
.ml-message.bad { background: var(--danger-bg); color: var(--danger); }
.sq { max-width: 760px; margin: 0 auto; }
.sq h4 { margin: 24px 0 10px; font-size: .88rem; }
.sq p { margin: 0; }
.sq .btn { display: inline-flex; align-items: center; gap: 7px; }
.sq .btn:disabled, .sq-start .btn:disabled { opacity: .45; cursor: not-allowed; }
.sq .bad { color: var(--danger); }
.sq .sq-intro { margin-bottom: 16px; font-size: .88rem; line-height: 1.5; color: var(--text-secondary); }
.sq-result { margin: 0 0 14px; }
.sq-card { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; padding: 13px 16px; border: 1px solid var(--border); border-radius: 14px; }
.sq-card > div { flex: 1; min-width: 0; }
.sq-card b { font-size: .95rem; }
.sq-card p { margin-top: 2px; font-size: .82rem; line-height: 1.45; color: var(--text-secondary); }
.sq-card p.bad { color: var(--danger); }
.sq .sq-new { margin-top: 12px; }
.sq-top { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; }
.sq-top h3 { margin: 0; font-size: 1.05rem; }
.sq-name { flex: 1; min-width: 0; height: 42px; font-size: 1.05rem; font-weight: 700; }
.sq-wait { position: relative; display: flex; justify-content: center; padding: 8px 0; }
.sq-wait::before { content: ''; position: absolute; top: 0; bottom: 0; left: 50%; width: 1px; background: var(--border); }
.sq-wait select { position: relative; width: auto; height: 32px; border-radius: 16px; padding: 0 12px; font-size: .82rem; font-weight: 600; }
.sq-step { border: 1px solid var(--border); border-radius: 14px; }
.sq-step.open { border-color: var(--primary); }
.sq-step-head { display: flex; align-items: center; gap: 4px; padding: 4px 8px 4px 4px; }
.sq-step-head > button { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 8px 8px 8px 10px; border: none; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.sq-step-head i { width: 28px; height: 28px; flex-shrink: 0; display: grid; place-items: center; border-radius: 50%; background: var(--primary-ghost); color: var(--primary); font-size: .82rem; font-style: normal; font-weight: 700; }
.sq-step-head span { flex: 1; min-width: 0; }
.sq-step-head b, .sq-step-head small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sq-step-head b { font-size: .9rem; font-weight: 600; }
.sq-step-head small { margin-top: 1px; font-size: .79rem; color: var(--text-secondary); }
.sq-step-head svg { flex-shrink: 0; color: var(--text-tertiary); }
[aria-expanded="true"] > .lucide-chevron-down { transform: rotate(180deg); }
.sq-tools { display: flex; }
.sq-tools button { width: 30px; height: 32px; display: grid; place-items: center; padding: 0; border: none; border-radius: 8px; background: none; cursor: pointer; }
.sq-tools button:hover { background: var(--bg-hover); }
.sq-tools button:disabled { opacity: .35; background: none; cursor: default; }
.sq-step-body { padding: 0 16px 16px; }
.sq-from { max-width: 220px; margin-top: 10px; }
.sq .sq-add { display: flex; margin: 14px auto 0; }
.sq-options { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 24px; margin-top: 20px; padding-top: 14px; border-top: 1px solid var(--border-light); font-size: .84rem; }
.sq-options .cm-check { margin: 0; }
.sq-options input[type="time"] { width: auto; margin-left: 8px; }
.sq-search { padding: 0 0 8px; }
.sq-people { max-height: 38vh; overflow-y: auto; }
.sq-people label { display: flex; align-items: center; gap: 11px; padding: 7px 6px; border-radius: 10px; cursor: pointer; }
.sq-people label:hover { background: var(--bg-hover); }
.sq-people label.off { opacity: .55; cursor: default; }
.sq-people input { width: 17px; height: 17px; flex-shrink: 0; accent-color: var(--primary); }
.sq-people i { width: 34px; height: 34px; flex-shrink: 0; display: grid; place-items: center; border-radius: 50%; background: var(--bg-input); color: var(--text-secondary); font-size: .76rem; font-style: normal; font-weight: 700; }
.sq-people span { min-width: 0; }
.sq-people b, .sq-people small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sq-people b { font-size: .89rem; font-weight: 600; }
.sq-people small { font-size: .78rem; color: var(--text-secondary); }
.sq-plan { list-style: none; margin: 0; padding: 0; }
.sq-plan li { border-bottom: 1px solid var(--border-light); }
.sq-plan li:last-child { border-bottom: none; }
.sq-plan-head { width: 100%; display: flex; align-items: center; gap: 12px; padding: 9px 4px; border: none; background: none; color: inherit; font: inherit; font-size: .85rem; text-align: left; cursor: pointer; }
.sq-plan-head:disabled { cursor: default; }
.sq-plan-head time { width: 168px; flex-shrink: 0; color: var(--text-secondary); }
.sq-plan-head span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.sq-plan-head svg { flex-shrink: 0; color: var(--text-tertiary); }
.sq-plan .sent time { color: var(--primary); }
.sq-plan .bad time { color: var(--danger); font-weight: 600; }
.sq-plan .off { opacity: .6; }
.sq-plan-text { padding: 2px 4px 14px; font-size: .87rem; line-height: 1.55; }
.sq-plan-text .cm-link { margin-top: 10px; }
.sq-go { position: sticky; bottom: -20px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin-top: 12px; padding: 12px 0 16px; background: var(--bg-card); font-size: .82rem; color: var(--text-secondary); }
.sq-run { margin-bottom: 8px; padding: 4px 14px 4px 6px; border: 1px solid var(--border); border-radius: 14px; }
.sq-run.bad { border-color: var(--danger); }
.sq-run-head { display: flex; align-items: center; gap: 14px; }
.sq-run-head > button:first-child { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; padding: 7px 8px; border: none; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.sq-run-head svg { flex-shrink: 0; color: var(--text-tertiary); }
.sq-run.bad .sq-run-head svg { color: var(--danger); }
.sq-run-head span { min-width: 0; }
.sq-run-head b, .sq-run-head small { display: block; }
.sq-run-head b { font-size: .88rem; font-weight: 600; }
.sq-run-head small { margin-top: 1px; font-size: .79rem; line-height: 1.4; color: var(--text-secondary); }
.sq-run .sq-plan { margin: 0 0 6px 8px; }
.sq-start > b { font-size: .95rem; }
.sq-start > p { margin: 2px 0 6px; font-size: .82rem; color: var(--text-secondary); }
.sq-start .btn { display: inline-flex; align-items: center; gap: 7px; }
.mb-foot .sq-run { margin-bottom: 10px; }
.mb-first { display: flex; flex-direction: column; align-items: center; gap: 14px; }
.mb-first label { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; }
.mb-first p { margin: 0; }
.ml-push { margin-top: 14px; }
.ml-push > p { margin: 4px 0 0; font-size: .84rem; line-height: 1.5; color: var(--text-secondary); }
@media (max-width: 760px) {
  .sq-card { gap: 6px; padding: 10px 10px 10px 13px; }
  .sq-card .btn { padding: 0 11px; }
  .sq-top .btn { padding: 0 12px; }
  .sq-tools button { width: 34px; height: 38px; }
  .sq-tools button:not(:last-child) { width: 28px; }
  .sq-step-body { padding: 0 12px 13px; }
  .sq-plan-head { flex-wrap: wrap; gap: 1px 10px; padding: 8px 4px; }
  .sq-plan-head time { width: auto; flex: 1; font-size: .78rem; }
  .sq-plan-head span { order: 3; flex-basis: 100%; }
  .sq-people { max-height: 42vh; }
  .sq-go { bottom: calc(-18px - env(safe-area-inset-bottom)); }
  .sq-go .btn { flex: 1 0 100%; justify-content: center; }
  .mb { grid-template-columns: minmax(0, 1fr); }
  .mb-main, .mb.reading .mb-side { display: none; }
  .mb.reading .mb-main { display: flex; }
  .mb-side { border-right: none; }
  .mb-back { display: grid; }
  .mn { padding: 12px 12px 0; }
  .mn .cm-field { font-size: 16px; }
  .mn-actions .btn { flex: 1 1 100%; }
  .mb-top { margin: 10px 12px 0; }
  .mb-head { min-height: 50px; padding: 4px 6px; }
  .mb-thread { gap: 9px; padding: 12px; }
  .mb-mail { max-width: 92%; padding: 9px 12px 11px; }
  .mb-foot { max-height: 74%; padding: 10px 12px calc(10px + env(safe-area-inset-bottom)); }
  .mb-search input { font-size: 16px; }
  .ml-templates { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  .ml-list { flex-direction: row; overflow-x: auto; padding-bottom: 4px; }
  .ml-list button { flex-shrink: 0; white-space: nowrap; padding: 7px 11px; }
  .ml-list .btn { margin-top: 0; }
}
.mb-cc { margin: 0 0 6px; font-size: .78rem; color: var(--text-secondary); overflow-wrap: anywhere; }
.cm-cc-ideas { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.cm-cc-problem { margin: 4px 0 0; font-size: .78rem; color: var(--danger); }
.mb-accepted { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 10px 0 0; color: var(--success); font-weight: 600; font-size: .86rem; }
.mb-accepted .btn { margin-left: auto; }
.mb-sign { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 10px 0 0; font-size: .84rem; }
.mv { display: grid; gap: 18px; margin-top: 10px; padding: 16px; border: 1px solid var(--border); border-radius: 14px; }
.mv h4 { margin: 0 0 8px; font-size: .86rem; }
.mv .cm-label { margin-top: 10px; }
.mv textarea { height: auto; min-height: 104px; max-height: none; }
.mv-pack { display: grid; grid-template-columns: minmax(0, 1fr) 90px; gap: 6px 10px; max-width: 420px; align-items: center; }
.mv-pack small { color: var(--text-secondary); font-size: .76rem; }
.mv p { margin: 6px 0 0; font-size: .79rem; line-height: 1.5; color: var(--text-secondary); }
.mv-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; }
.qq > b { font-size: .95rem; }
.qq .btn { display: inline-flex; align-items: center; gap: 7px; }
.qq .btn:disabled { opacity: .45; cursor: not-allowed; }
.qq-own { display: flex; align-items: center; gap: 8px; margin-top: 10px; }
.qq-file { display: flex; align-items: center; gap: 8px; min-width: 0; height: 32px; padding: 0 12px; border: none; border-radius: 10px; background: var(--bg-input); color: inherit; font: inherit; font-size: .82rem; cursor: pointer; }
.qq-file span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.qq-file svg { flex-shrink: 0; color: var(--primary); }
.qq-choices { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
.qq-or { flex-basis: 100%; font-size: .8rem; color: var(--text-secondary); }
.qq-choice { min-width: 104px; padding: 9px 14px; border: 1px solid var(--border); border-radius: 12px; background: var(--bg-card); color: var(--text-primary); font: inherit; text-align: left; cursor: pointer; }
.qq-choice:hover { background: var(--bg-hover); }
.qq-choice.on { border-color: var(--primary); background: var(--primary-ghost); }
.qq-choice b, .qq-choice span { display: block; }
.qq-choice b { font-size: .86rem; }
.qq-choice span { margin-top: 1px; font-size: .82rem; color: var(--text-secondary); }
.qq-off { display: inline-flex; align-items: center; gap: 8px; margin-top: 10px; font-size: .82rem; color: var(--text-secondary); }
.qq-off .cm-field { width: 90px; }
.cm-file .cm-file-open:disabled { cursor: default; text-decoration: none; }
.sq-people label.fix { cursor: default; }
.sq-people label > .btn { flex-shrink: 0; margin-left: auto; }
.sq-new .cm-pick, .ml-list .cm-pick { max-width: 210px; }
@media (max-width: 600px) {
  .qq-choices { display: grid; grid-template-columns: repeat(3, 1fr); }
  .qq-choice { min-width: 0; padding: 8px 12px; }
  .qq-or, .qq-choice.saved { grid-column: 1 / -1; }
  .qq-choice.saved { display: flex; justify-content: space-between; }
  .ml-tabs svg { display: none; }
  .ml-tabs button { padding: 0 2px !important; font-size: .78rem !important; }
  .cm-field, .cm-files select { font-size: 16px; }
  .cm-pick { max-width: 128px; }
  .cm-pick.sq-from { max-width: none; }
}
.cm-compose { flex: 1 1 auto; min-height: min(380px, 56vh); display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: 14px; background: var(--bg-card); box-shadow: var(--shadow-sm); overflow: hidden; }
.cm-top { display: flex; align-items: center; gap: 10px; min-height: 42px; padding: 0 6px 0 16px; background: var(--bg-input); font-size: .86rem; }
.cm-top b { font-weight: 600; }
.cm-top .cm-saved { flex: 1; margin: 0; }
.cm-compose > .cm-seq, .cm-compose > .cm-missing { margin: 10px 16px 0; }
.cm-line { flex-shrink: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 0 10px; margin: 0 16px; border-bottom: 1px solid var(--border-light); }
.cm-line label { flex-shrink: 0; color: var(--text-secondary); font-size: .88rem; }
.cm-line input { flex: 1; min-width: 0; height: 40px; padding: 0; border: none; outline: none; background: none; color: inherit; font: inherit; font-size: .9rem; }
.cm-line .cm-link { padding: 8px 0 8px 8px; }
.cm-line .ft { border: none; border-radius: 0; background: none; }
.cm-line .ft-back, .cm-line .ft textarea { padding-left: 0; padding-right: 0; }
.cm-line .ft textarea, .cm-line .ft-back { font-weight: 600; }
.cm-line .cm-cc-ideas, .cm-line .cm-cc-problem { flex-basis: 100%; margin: 0 0 8px; }
.me { border: 1px solid var(--border); border-radius: 14px; background: var(--bg-card); }
.me-write { min-height: 190px; max-height: 56vh; display: flex; flex-direction: column; padding: 4px 4px 0; overflow-y: auto; }
.me-write .ft { flex: 1 0 auto; min-height: 0; max-height: none; border: none; background: none; overflow: visible; }
.me-write .cm-preview { flex: 1 0 auto; max-height: none; }
.me-write .cm-text.over { background: var(--primary-ghost); }
.me-write .cm-photos, .me-write .cm-files { margin: 4px 12px 10px; }
.me .cm-file { height: 36px; border: 1px solid var(--border); background: none; }
.me .cm-file > svg { flex-shrink: 0; color: var(--primary); }
.me > .ma-box, .me > .cm-missing, .me > .cm-error { flex-shrink: 0; margin: 0 14px 10px; }
.me > .cm-when { flex-shrink: 0; margin: 8px 16px 10px; }
.me-bar { flex-shrink: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 2px; padding: 8px 10px 10px 14px; }
.me-bar .btn { display: inline-flex; align-items: center; gap: 7px; margin-right: 4px; }
.me-bar > i { width: 1px; height: 20px; margin: 0 6px; background: var(--border); }
.cm-compose .me-bar > :last-child { margin-left: auto; }
.me-bar .cm-link { padding: 8px; }
.me-ico { width: 36px; height: 36px; flex-shrink: 0; display: grid; place-items: center; padding: 0; border: none; border-radius: 10px; background: none; color: var(--text-secondary); cursor: pointer; }
.me-ico:hover { background: var(--bg-hover); color: var(--text-primary); }
.me-ico.on { background: var(--primary-ghost); color: var(--primary); }
.me-ico:disabled { opacity: .4; cursor: default; }
.me-bar .cm-to { flex: 1 0 100%; margin: 0 0 6px; }
.me-menu { width: 270px; max-height: min(440px, 70vh); }
.me-menu button { align-items: center; padding: 9px 10px; color: var(--text-primary); font-size: .86rem; }
.me-menu small { display: block; padding: 8px 10px 3px; color: var(--text-secondary); font-size: .74rem; font-weight: 600; }
.me.fill { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; border: none; border-radius: 0; background: none; }
.me.fill .me-write { flex: 1 1 auto; min-height: 96px; max-height: none; }
.mb-thread.away { display: none; }
.mb-foot.writing { max-height: 74%; display: flex; flex-direction: column; padding: 0 16px 16px; border-top: none; background: none; }
.mb-foot.alone { flex: 1; min-height: 0; max-height: none; padding-top: 16px; }
@media (max-width: 760px) {
  .mb-foot.writing { max-height: 82%; padding: 0; }
  .mb-foot.alone { max-height: none; }
  .mb-foot.writing .cm-compose { border-width: 1px 0 0; border-radius: 0; box-shadow: none; }
  .cm-line, .me > .cm-when { margin-left: 14px; margin-right: 14px; }
  .cm-line input, .cm-line .ft, .me .ft { font-size: 16px; }
  .me-write { padding: 4px 2px 0; }
  .me-bar { gap: 0; padding: 8px 6px 10px 14px; }
  .mb-foot .me-bar { padding-bottom: calc(10px + env(safe-area-inset-bottom)); }
  .me-bar > i { display: none; }
  .me-bar .me-ico { width: 34px; }
  .me-bar .btn.later { flex: 1 0 100%; justify-content: center; margin: 0 8px 4px 0; }
}
`;

export default MAIL_CSS;
