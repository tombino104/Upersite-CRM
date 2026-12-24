// Stili dei workflow: editor a blocchi (fe-), percorso di un cliente (fr-), scheda del cliente (ff-) e finestra (fl-)
const FLOW_CSS = `
.fe-list { display: flex; flex-direction: column; }
.fe-start, .fe-block, .fr, .ff-apply, .fl-card, .fl-new { box-sizing: border-box; min-width: 0; border: 1px solid var(--border); border-radius: 14px; background: var(--bg-card); }
.fe-start { padding: 13px 15px; }
.fe-start > b { display: block; margin-bottom: 8px; font-size: .84rem; }
.fe-block.dragging { opacity: .4; }
.fe-block.done { border-color: transparent; background: var(--bg-input); color: var(--text-secondary); }
.fe-head { display: flex; gap: 12px; padding: 12px 10px 12px 14px; }
.fe-icon { width: 32px; height: 32px; flex-shrink: 0; display: grid; place-items: center; border-radius: 10px; background: var(--primary-ghost); color: var(--primary); font-style: normal; }
.fe-icon.wait, .fe-icon.reply { background: var(--warning-bg); color: #8a5300; }
.fe-icon.if { background: var(--info-bg); color: #2F6FA8; }
.fe-icon.stop { background: var(--danger-bg); color: var(--danger); }
.fe-body { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 8px; font-size: .89rem; }
.fe-body em { font-size: .8rem; font-style: normal; font-weight: 600; color: var(--danger); }
.fe-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; min-height: 32px; }
.fe-line span { display: inline-flex; align-items: center; gap: 7px; }
.fe-start .fe-line + .fe-line { margin-top: 8px; }
.fe small, .fe-start small, .ff-new small, .fl-hint { font-size: .78rem; line-height: 1.4; color: var(--text-secondary); }
.fe-start > small { display: block; margin-top: 8px; }
.fe-in { max-width: 100%; height: 34px; box-sizing: border-box; padding: 0 9px; border: 1px solid transparent; border-radius: 9px; background: var(--bg-input); color: var(--text-primary); font: inherit; font-size: .87rem; font-weight: 600; outline: none; }
.fe-in:focus { border-color: var(--primary); }
.fe-in.num { width: 62px; text-align: center; }
.fe-text { min-height: 84px; max-height: 40vh; }
.fe-check { display: flex; align-items: center; gap: 8px; font-size: .84rem; cursor: pointer; }
.fe-check input { width: 16px; height: 16px; accent-color: var(--primary); }
.fe-link { align-self: flex-start; padding: 0; border: none; background: none; color: var(--primary); font: inherit; font-size: .82rem; font-weight: 600; cursor: pointer; }
.fe-link:hover { text-decoration: underline; }
.fe-link.bad { color: var(--danger); }
.fe-tools { display: flex; align-items: flex-start; flex-shrink: 0; color: var(--text-tertiary); }
.fe-tools button, .fe-grip { width: 28px; height: 30px; display: grid; place-items: center; padding: 0; border: none; border-radius: 8px; background: none; color: inherit; cursor: pointer; }
.fe-tools button:hover, .fe-grip:hover { background: var(--bg-hover); color: var(--text-primary); }
.fe-tools button:disabled { opacity: .3; background: none; cursor: default; }
.fe-grip { cursor: grab; }
.fe-place { position: relative; min-height: 34px; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.fe-place::before { content: ''; position: absolute; top: 0; bottom: 0; left: 50%; width: 1px; background: var(--border); }
.fe-place:last-child:not(:first-child)::before { bottom: 50%; }
.fe-place:first-child:last-child::before { display: none; }
.fe-plus { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-width: 24px; height: 24px; padding: 0; border: 1px solid var(--border); border-radius: 12px; background: var(--bg-card); color: var(--text-secondary); font: inherit; font-size: .82rem; font-weight: 600; cursor: pointer; }
.fe-plus:hover, .open > .fe-plus { border-color: var(--primary); color: var(--primary); }
.fe-place.big { min-height: 56px; }
.fe-place.big > .fe-plus:has(span) { height: 34px; padding: 0 14px 0 10px; border-radius: 17px; color: var(--primary); }
.fe.moving .fe-plus { border-style: dashed; border-color: var(--primary); }
.fe-place.over .fe-plus { background: var(--primary); color: #fff; }
.fe.moving .fe-place > * { pointer-events: none; }
.fe-picker { position: relative; width: 100%; box-sizing: border-box; display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 3px 8px; margin: 8px 0 12px; padding: 10px 12px 12px; border-radius: 14px; background: var(--bg-card); box-shadow: var(--shadow-lg); }
.fe-picker, .fe-block { scroll-margin: 12px 0 84px; }
.fe-picker h5 { grid-column: 1 / -1; margin: 8px 0 1px; font-size: .76rem; font-weight: 600; color: var(--text-secondary); }
.fe-picker h5:first-child { margin-top: 0; }
.fe-picker p { grid-column: 1 / -1; margin: 8px 0 0; font-size: .8rem; color: var(--text-secondary); }
.fe-picker button { display: grid; grid-template-columns: 32px minmax(0, 1fr); align-items: center; gap: 0 10px; min-height: 46px; padding: 6px; border: none; border-radius: 11px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.fe-picker button:hover { background: var(--bg-hover); }
.fe-picker .fe-icon { grid-row: 1 / 3; }
.fe-picker b { font-size: .86rem; font-weight: 600; }
.fe-picker b:last-child { grid-row: 1 / 3; }
.fe-picker span { font-size: .75rem; line-height: 1.3; color: var(--text-secondary); }
.fe-branches { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding: 0 12px 12px; }
.fe-branches.one { grid-template-columns: 1fr; }
.fe-branches > div { min-width: 0; padding: 10px; border-radius: 12px; background: var(--bg); }
.fe-branches h6 { margin: 0 0 6px; font-size: .8rem; font-weight: 700; }
.fe-branches .fe-head { flex-wrap: wrap; padding: 10px 6px 8px 10px; gap: 8px 10px; }
.fe-branches .fe-body { flex-basis: calc(100% - 50px); }
.fe-branches .fe-tools { margin-left: auto; }

.fr { padding: 13px 15px; margin-bottom: 10px; }
.fr.you { border-color: var(--primary); }
.fr h4 { margin: 0 0 12px; font-size: .92rem; }
.fr-head { width: 100%; display: flex; align-items: flex-start; gap: 8px; padding: 0; border: none; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.fr-head svg { flex-shrink: 0; margin-top: 2px; color: var(--text-tertiary); }
.fr-head > span { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.fr-head b { font-size: .93rem; }
.fr-head span span { font-size: .84rem; color: var(--text-secondary); }
.fr.you .fr-head span span { color: var(--primary); font-weight: 600; }
.fr-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 10px 0 0 24px; }
.fr-actions.quiet { gap: 16px; }
.fr-edit { margin-top: 14px; }
.fr-edit .fr-actions, .fr > h4 ~ .fr-actions { margin-left: 0; }
.fr-error { margin: 8px 0; font-size: .84rem; font-weight: 600; color: var(--danger); }
.fr-steps { list-style: none; display: flex; flex-direction: column; gap: 2px; margin: 12px 0 0 24px; padding: 0; }
.fr-steps li { display: flex; align-items: flex-start; gap: 10px; padding: 5px 0; font-size: .85rem; line-height: 1.45; color: var(--text-secondary); }
.fr-steps li > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.fr-steps li i { width: 22px; height: 22px; flex-shrink: 0; display: grid; place-items: center; border: 1px solid var(--border); border-radius: 50%; font-style: normal; }
.fr-steps li.done i { border-color: transparent; background: var(--primary-ghost); color: var(--primary); }
.fr-steps li.now { color: var(--text-primary); font-weight: 600; }
.fr-steps li.now i { border-color: var(--primary); background: var(--primary); color: #fff; }
.fr-steps li b { font-weight: 600; color: var(--text-primary); }
.fr-steps li span > b::before { content: '· '; color: var(--text-tertiary); }
.fr-steps time { flex-shrink: 0; font-size: .76rem; color: var(--text-tertiary); }

.ff { max-width: 760px; margin: 0 auto; }
.ff-apply { padding: 14px 15px; }
.ff-apply h4 { margin: 0 0 6px; font-size: .92rem; }
.ff-apply > .fe-link { margin-top: 12px; }
.ff-row { display: flex; align-items: center; gap: 14px; padding: 10px 0; border-bottom: 1px solid var(--border-light); }
.ff-row > div { flex: 1; min-width: 0; }
.ff-row .fe-link { align-self: center; }
.ff-row b { display: block; font-size: .9rem; }
.ff-row span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; font-size: .8rem; line-height: 1.45; color: var(--text-secondary); }
.ff-note { margin: 4px 0 0; font-size: .85rem; line-height: 1.5; color: var(--text-secondary); }
.ff-ended { margin-top: 16px; }
.ff-ended summary { margin-bottom: 10px; font-size: .84rem; font-weight: 600; color: var(--text-secondary); cursor: pointer; }
.ff-new { margin-bottom: 16px; padding: 10px 14px; border-radius: 12px; background: var(--primary-ghost); }
.ff-new label { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: .87rem; }
.ff-new .fe-in { background: var(--bg-card); }
.ff-new label + small { display: block; margin-top: 6px; }

.fl { max-width: 780px; margin: 0 auto; }
.fl h4 { margin: 20px 0 10px; font-size: .88rem; }
.fl > h4:first-child { margin-top: 0; }
.fl .bad { color: var(--danger); font-size: .82rem; font-weight: 600; }
.fl-count { min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; background: var(--danger); color: #fff; font-size: .7rem; font-style: normal; line-height: 18px; }
.fl-add, .fl-save .btn { display: inline-flex; align-items: center; gap: 7px; }
.fl-add { margin-bottom: 14px; }
.fl-new { margin-bottom: 14px; padding: 18px; }
.fl-new h3 { margin: 0; font-size: 1.05rem; }
.fl-new p { margin: 6px 0 0; font-size: .88rem; line-height: 1.5; color: var(--text-secondary); }
.fl-examples { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 8px; margin: 14px 0 0; }
.fl-examples + .fe-link { margin-top: 12px; }
.fl-examples button { padding: 12px 14px; border: 1px solid var(--border); border-radius: 12px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.fl-examples button:hover { border-color: var(--primary); background: var(--primary-ghost); }
.fl-examples b { display: block; margin-bottom: 3px; font-size: .9rem; }
.fl-examples span { font-size: .8rem; line-height: 1.4; color: var(--text-secondary); }
.fl-card { margin-bottom: 10px; padding: 14px 16px; }
.fl-card.off .fl-chain, .fl-card.off header b { opacity: .55; }
.fl-card header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.fl-card header b { font-size: 1rem; }
.fl-card p { margin: 3px 0 0; font-size: .83rem; line-height: 1.45; color: var(--text-secondary); }
.fl-card footer { display: flex; gap: 8px; margin-top: 12px; }
.fl-chain { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 10px; }
.fl-chain span { display: inline-flex; align-items: center; gap: 5px; max-width: 100%; box-sizing: border-box; padding: 4px 9px; border-radius: 8px; background: var(--bg-input); font-size: .78rem; }
.fl-chain svg { flex-shrink: 0; color: var(--text-secondary); }
.fl-switch { width: 42px; height: 24px; flex-shrink: 0; padding: 3px; border: none; border-radius: 12px; background: var(--border); cursor: pointer; transition: background .15s; }
.fl-switch i { display: block; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: transform .15s; }
.fl-switch.on { background: var(--primary); }
.fl-switch.on i { transform: translateX(18px); }
.fl-top { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.fl-top h3 { margin: 0; font-size: 1.05rem; }
.fl-back { width: 36px; height: 36px; flex-shrink: 0; display: grid; place-items: center; border: none; border-radius: 10px; background: none; color: inherit; cursor: pointer; }
.fl-back:hover { background: var(--bg-hover); }
.fl-name { flex: 1; min-width: 0; height: 42px; padding: 0 12px; border: 1px solid transparent; border-radius: 10px; background: none; color: inherit; font: inherit; font-size: 1.12rem; font-weight: 700; outline: none; }
.fl-name:hover, .fl-name:focus, .fl-name:placeholder-shown { background: var(--bg-input); }
.fl-name:focus { border-color: var(--primary); }
.fl-form .fe-start { margin-bottom: 0; }
.fl-ask, .fl-ok { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 12px; padding: 10px 14px; border-radius: 12px; background: var(--warning-bg); font-size: .87rem; }
.fl-ok { background: var(--success-bg); }
.fl-save { position: sticky; bottom: -20px; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 8px 0 0; padding: 12px 0 16px; background: var(--bg-card); }
.fl-save .fe-link { align-self: center; }
.fl-save .fe-link.bad { margin-left: auto; }
.fl-search { display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px; border: 1px solid transparent; border-radius: 10px; background: var(--bg-input); color: var(--text-secondary); }
.fl-search:focus-within { border-color: var(--primary); }
.fl-search input { flex: 1; min-width: 0; border: none; outline: none; background: none; color: var(--text-primary); font: inherit; font-size: .9rem; }
.fl-people { max-height: 44vh; overflow-y: auto; margin: 8px 0 12px; }
.fl-people label { display: flex; align-items: center; gap: 11px; padding: 8px 6px; border-radius: 10px; cursor: pointer; }
.fl-people label:hover { background: var(--bg-hover); }
.fl-people label.off { opacity: .5; cursor: default; }
.fl-people input { width: 17px; height: 17px; flex-shrink: 0; accent-color: var(--primary); }
.fl-people i { width: 34px; height: 34px; flex-shrink: 0; display: grid; place-items: center; border-radius: 10px; background: var(--bg-input); color: var(--text-secondary); font-size: .76rem; font-style: normal; font-weight: 700; }
.fl-people span { min-width: 0; }
.fl-people b, .fl-people small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fl-people b { font-size: .89rem; font-weight: 600; }
.fl-people small { font-size: .78rem; color: var(--text-secondary); }
@media (max-width: 700px) {
  .fe-in, .fl-name, .fl-search input { font-size: 16px; }
  .fe-in { height: 38px; }
  .fe-head { flex-wrap: wrap; gap: 8px 10px; padding: 11px 8px 6px 12px; }
  .fe-block.done .fe-head { padding-bottom: 11px; }
  .fe-body { flex-basis: calc(100% - 50px); }
  .fe-tools { margin-left: auto; }
  .fe-tools button { width: 38px; height: 34px; }
  .fe-grip { display: none; }
  .fe-branches { grid-template-columns: 1fr; padding: 0 8px 8px; }
  .fe-branches > div { padding: 8px; }
  .fe-picker { grid-template-columns: 1fr; padding: 8px 8px 10px; }
  .fr { padding: 11px 12px; }
  .fr-steps, .fr-actions { margin-left: 0; }
  .fr-steps time { display: none; }
  .ff-row { flex-wrap: wrap; gap: 6px 14px; }
  .ff-row > div { flex-basis: 100%; }
  .ff-row .btn { margin-left: auto; }
  .fl-examples { grid-template-columns: 1fr; gap: 6px; }
  .fl-examples button { padding: 10px 12px; }
  .fl-new { padding: 14px; }
  .fl-card { padding: 12px 13px; }
  .fl-save { bottom: calc(-18px - env(safe-area-inset-bottom)); }
}
`;
export default FLOW_CSS;
