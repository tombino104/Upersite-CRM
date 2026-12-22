// Stili della Mappa attività (MapModal.jsx)
const MAP_CSS = `
        .map-overlay { position: fixed; inset: 0; z-index: 1500; display: flex; align-items: center; justify-content: center;
          background: rgba(8,8,24,0.6); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); animation: rmFadeIn .2s ease; }
        .map-card { background: var(--bg-card); border-radius: 24px; width: 96vw; max-width: 1400px; height: 93vh;
          display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 40px 120px rgba(0,0,0,.35); }
        .map-head { display: flex; align-items: center; gap: 16px; padding: 14px 20px; border-bottom: 1px solid var(--border-light);
          background: linear-gradient(135deg, rgba(31,138,91,.07), transparent 60%); flex-shrink: 0; }
        .map-title { flex: 1; min-width: 0; }
        .map-kicker { font-size: .66rem; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #1F8A5B; }
        .map-title h2 { margin: 2px 0 0; font-size: 1.4rem; font-weight: 800; color: var(--text-primary); }
        .map-level { display: flex; align-items: center; gap: 10px; padding: 6px 12px 6px 6px; border-radius: 14px; background: var(--bg-input); min-width: 0; }
        .map-level-badge { width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center; font-weight: 800; font-size: .85rem;
          color: #fff; background: linear-gradient(135deg, #2FAE76, #1F6B4F); box-shadow: 0 4px 12px rgba(31,138,91,.35); flex-shrink: 0; }
        .map-level-info { min-width: 150px; }
        .map-level-title { font-weight: 700; font-size: .85rem; color: var(--text-primary); white-space: nowrap; }
        .map-level-bar { height: 6px; border-radius: 99px; background: var(--border); margin: 4px 0 3px; overflow: hidden; }
        .map-level-bar span { display: block; height: 100%; background: linear-gradient(90deg, #E3A93C, #2FAE76); border-radius: 99px; transition: width .4s; }
        .map-level-meta { font-size: .7rem; color: var(--text-secondary); display: flex; align-items: center; gap: 3px; white-space: nowrap; }
        .map-close { width: 38px; height: 38px; border-radius: 50%; border: none; background: var(--bg-input); color: var(--text-primary);
          display: grid; place-items: center; cursor: pointer; flex-shrink: 0; }
        .map-close:hover { background: var(--bg-hover); }

        .map-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; padding: 10px 20px; border-bottom: 1px solid var(--border-light); flex-shrink: 0; }
        .map-search { display: flex; align-items: center; gap: 8px; flex: 1 1 240px; max-width: 360px; height: 36px; padding: 0 12px;
          border-radius: 10px; background: var(--bg-input); color: var(--text-secondary); }
        .map-search input { flex: 1; min-width: 0; border: none; background: none; outline: none; font: inherit; font-size: .9rem; color: var(--text-primary); }
        .map-actions { display: flex; gap: 6px; }
        .map-actions .btn { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
        .map-filters { display: flex; gap: 6px; flex-wrap: wrap; margin-left: auto; }
        .map-chip { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border-radius: 99px; cursor: pointer;
          border: 1px solid var(--border); background: var(--bg-card); color: var(--text-secondary); font: inherit; font-size: .78rem; opacity: .55; }
        .map-chip.on { opacity: 1; color: var(--text-primary); border-color: var(--chip); background: color-mix(in srgb, var(--chip) 10%, white); }
        .map-chip i, .map-status i { width: 10px; height: 10px; border-radius: 50%; background: var(--chip); flex-shrink: 0; }
        .map-chip b { font-weight: 700; }

        .map-body { flex: 1; display: flex; min-height: 0; }
        .map-canvas { flex: 1; position: relative; z-index: 0; min-width: 0; }
        .map-leaflet { position: absolute; inset: 0; background: #e8e6de; }
        .map-canvas .leaflet-tile-pane { filter: saturate(.8); }
        .map-canvas.adding .leaflet-container { cursor: crosshair; }
        .map-banner, .map-toast { position: absolute; left: 50%; transform: translateX(-50%); z-index: 1000; padding: 8px 14px; border-radius: 12px;
          font-size: .85rem; font-weight: 600; box-shadow: var(--shadow-md); max-width: calc(100% - 24px); text-align: center; }
        .map-banner { top: 12px; background: var(--primary); color: #fff; }
        .map-toast { bottom: 18px; background: #17201C; color: #fff; animation: mapToastIn .25s var(--ease-out); }
        .map-toast.error { background: var(--danger); }
        .map-toast-action { margin-left: 12px; padding: 4px 10px; border: none; border-radius: 8px; background: rgba(255,255,255,.18);
          color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
        .map-toast-action:hover { background: rgba(255,255,255,.3); }
        .map-toast.win { background: linear-gradient(135deg, #2FAE76, #1F6B4F); font-size: 1rem; padding: 12px 18px; }
        @keyframes mapToastIn { from { opacity: 0; transform: translate(-50%, 10px); } to { opacity: 1; transform: translate(-50%, 0); } }

        .map-panel { width: 340px; flex-shrink: 0; border-left: 1px solid var(--border-light); overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
        .map-card-note { padding: 12px 14px; border-radius: 14px; background: var(--bg-input); font-size: .85rem; color: var(--text-secondary); line-height: 1.45; }
        .map-card-note b { color: var(--text-primary); }
        .map-card-note ol { margin: 6px 0 0; padding-left: 18px; }
        .map-card-note p { margin: 6px 0 8px; }
        .map-card-note.mission > div:first-child, .map-card-note.win { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .map-card-note.mission { background: rgba(227,169,60,.12); }
        .map-card-note.win { background: rgba(31,138,91,.1); }
        .map-list-head { font-size: .72rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--text-tertiary); }
        .map-list { display: flex; flex-direction: column; gap: 2px; }
        .map-item { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px; border: none; border-radius: 10px; background: none;
          text-align: left; cursor: pointer; font: inherit; color: var(--text-primary); }
        .map-item:hover { background: var(--bg-hover); }
        .map-item > i { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
        .map-item-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
        .map-item-text b { font-size: .88rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .map-item-text small { font-size: .74rem; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .map-item-st { font-size: .7rem; font-weight: 700; white-space: nowrap; }
        .map-more { font-size: .8rem; color: var(--text-tertiary); padding: 8px; }

        .map-detail { display: flex; flex-direction: column; gap: 8px; }
        .map-back { align-self: flex-start; display: inline-flex; align-items: center; gap: 2px; border: none; background: none; padding: 2px 0;
          color: var(--text-secondary); font: inherit; font-size: .82rem; cursor: pointer; }
        .map-detail input, .map-detail textarea, .map-detail select { width: 100%; box-sizing: border-box; border: 1px solid var(--border); border-radius: 10px;
          background: var(--bg-input); padding: 8px 10px; font: inherit; font-size: .88rem; color: var(--text-primary); }
        .map-detail textarea { resize: vertical; }
        .map-detail .map-name { font-size: 1.1rem; font-weight: 700; background: none; border-color: transparent; padding: 4px 6px; margin-left: -6px; }
        .map-detail .map-name:focus { border-color: var(--border); background: var(--bg-input); }
        .map-sub { font-size: .78rem; color: var(--text-secondary); margin-top: -6px; }
        .map-status-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
        .map-status { display: flex; align-items: center; gap: 8px; padding: 9px 10px; border-radius: 10px; border: 1.5px solid var(--border);
          background: var(--bg-card); font: inherit; font-size: .82rem; font-weight: 600; color: var(--text-secondary); cursor: pointer; text-align: left; }
        .map-status.on { border-color: var(--chip); color: var(--text-primary); background: color-mix(in srgb, var(--chip) 12%, white); }
        .map-field-row { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: .84rem; }
        .map-link { display: inline-flex; align-items: center; gap: 5px; color: var(--primary); font-weight: 600; text-decoration: none;
          border: none; background: none; padding: 0; font: inherit; font-size: .84rem; cursor: pointer; text-align: left; }
        .map-nosite { color: #2F6FA8; font-weight: 600; }
        .map-label { font-size: .72rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--text-tertiary); margin-top: 4px; }
        .map-linked { display: flex; gap: 6px; align-items: center; }
        .map-linked select { flex: 1; min-width: 0; }
        .map-linked .btn { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
        .map-unlink { border: none; background: none; color: var(--text-tertiary); font: inherit; font-size: .8rem; cursor: pointer; margin-left: auto; }
        .map-detail-foot { display: flex; gap: 6px; margin-top: 6px; }
        .map-detail-foot .btn { display: inline-flex; align-items: center; gap: 5px; }
        .map-danger { background: var(--danger); color: #fff; }
        .map-spin { animation: mapSpin 1s linear infinite; }
        @keyframes mapSpin { to { transform: rotate(360deg); } }


        /* Pulsanti della barra */
        .map-seg { display: inline-flex; padding: 3px; border-radius: 10px; background: var(--bg-input); gap: 2px; }
        .map-seg button { display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 10px; border: none; border-radius: 8px;
          background: none; color: var(--text-secondary); font: inherit; font-size: .82rem; font-weight: 600; cursor: pointer; }
        .map-seg button.on { background: var(--bg-card); color: var(--text-primary); box-shadow: var(--shadow-xs); }
        .map-off { opacity: .6; }
        .map-actions { flex-wrap: wrap; }
        .map-leaflet.drawing, .map-leaflet.drawing .leaflet-container { cursor: crosshair; touch-action: none; }
        .map-banner.soft { top: auto; bottom: 64px; background: rgba(23,32,28,.85); font-weight: 500; }

        /* Scheda sulla mappa, in stile Mappe */
        .map-float { position: absolute; top: 12px; left: 56px; z-index: 1001; width: 290px; max-height: calc(100% - 24px); overflow-y: auto;
          border-radius: 18px; background: color-mix(in srgb, var(--bg-card) 94%, transparent); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
          box-shadow: 0 18px 48px rgba(23,32,28,.25), 0 0 0 1px rgba(23,32,28,.06); animation: mapFloatIn .18s var(--ease-out); }
        .map-float-x { position: absolute; top: 12px; right: 12px; width: 26px; height: 26px; border-radius: 50%; border: none; background: var(--bg-input);
          color: var(--text-secondary); display: grid; place-items: center; cursor: pointer; z-index: 1; }
        .map-float-x:hover { background: var(--bg-hover); }
        @keyframes mapFloatIn { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
        .mp { padding: 16px 16px 12px; font-family: var(--font); color: var(--text-secondary); font-size: .8rem; line-height: 1.4; }
        .mp-name { font-size: 1.12rem; font-weight: 800; color: var(--text-primary); padding-right: 28px; letter-spacing: -.01em; }
        .mp-cat { font-size: .8rem; margin: 1px 0 8px; }
        .mp-st { display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 99px; font-weight: 700; font-size: .74rem;
          color: var(--text-primary); background: color-mix(in srgb, var(--chip) 14%, white); }
        .mp-st i { width: 8px; height: 8px; border-radius: 50%; background: var(--chip); }
        .mp-actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(56px, 1fr)); gap: 6px; margin: 12px 0 10px; }
        .mp-act { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 4px; border-radius: 12px; background: var(--bg-input);
          color: var(--primary) !important; text-decoration: none; font-size: .68rem; font-weight: 600; transition: background .15s; }
        .mp-act:hover { background: var(--bg-hover); }
        .mp-rows { border-radius: 12px; background: var(--bg-input); padding: 2px 10px; }
        .mp-row { display: flex; flex-direction: column; padding: 7px 0; border-bottom: 1px solid var(--border-light); }
        .mp-row:last-child { border-bottom: none; }
        .mp-row b { font-size: .66rem; font-weight: 600; color: var(--text-tertiary); text-transform: uppercase; letter-spacing: .04em; }
        .mp-row span { color: var(--text-primary); word-break: break-word; }
        .mp-row a { color: var(--primary); font-weight: 600; text-decoration: none; }
        .mp-row em { color: var(--text-tertiary); font-style: normal; font-size: .72rem; }
        .mp-nosite { color: #2F6FA8; font-weight: 600; font-style: normal; }
        .mp-client { color: var(--primary) !important; font-weight: 600; }
        .mp-note { margin-top: 8px; font-style: italic; }
        .mp-more { width: 100%; margin-top: 10px; padding: 8px; border: none; border-radius: 10px; background: none; color: var(--primary);
          font: inherit; font-weight: 700; font-size: .82rem; cursor: pointer; }
        .mp-more:hover { background: var(--primary-ghost); }

        /* Livelli, comuni e aree cercate */
        .map-layers-wrap { position: relative; display: flex; }
        .map-layers { position: absolute; top: calc(100% + 6px); left: 0; z-index: 1200; width: 250px; padding: 10px 12px; border-radius: 14px;
          background: var(--bg-card); box-shadow: 0 14px 40px rgba(23,32,28,.22), 0 0 0 1px rgba(23,32,28,.06); display: flex; flex-direction: column; gap: 8px; }
        .map-layers label { display: flex; align-items: center; gap: 8px; font-size: .85rem; color: var(--text-primary); cursor: pointer; }
        .map-layers input { width: 16px; height: 16px; accent-color: #1F8A5B; }
        .map-layers small { font-size: .72rem; color: var(--text-tertiary); line-height: 1.4; }
        .leaflet-tooltip.map-comune-label { background: none; border: none; box-shadow: none; padding: 0; font: 800 12px/1.2 var(--font);
          color: #4B2F86; letter-spacing: .02em; text-shadow: 0 0 3px #fff, 0 0 3px #fff, 0 0 6px #fff; white-space: nowrap; }
        .leaflet-tooltip.map-comune-label::before { display: none; }
        .map-leaflet.far .leaflet-tooltip.map-comune-label { font-size: 10.5px; }
        .map-pill { position: absolute; left: 12px; bottom: 26px; z-index: 900; padding: 5px 10px; border-radius: 99px; font-size: .74rem; font-weight: 600;
          background: rgba(255,255,255,.92); color: #4B2F86; box-shadow: var(--shadow-sm); }
        .map-comune .mp-name { display: flex; align-items: center; gap: 6px; }
        .map-comune .mp-rows { margin-top: 10px; }
        .map-comune .map-hint { margin-top: 8px; }
        .map-comune-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
        .map-comune-actions .btn { display: inline-flex; align-items: center; gap: 6px; }
        .map-cbar { display: block; height: 6px; border-radius: 99px; background: var(--border); overflow: hidden; margin-top: 8px; }
        .map-cbar > span { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, #7A4FB5, #2FAE76); }
        .map-comuni { display: flex; flex-direction: column; gap: 2px; }
        .map-comune-item { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 2px 8px; width: 100%; padding: 7px 8px; border: none;
          border-radius: 10px; background: none; text-align: left; cursor: pointer; font: inherit; color: var(--text-primary); }
        .map-comune-item:hover { background: var(--bg-hover); }
        .map-comune-item .map-cbar { grid-column: 1 / -1; margin-top: 2px; height: 4px; }
        .map-comune-name { font-size: .86rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .map-comune-count { font-size: .76rem; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
        .map-comune-item.done .map-cbar > span { background: #2FAE76; }

        /* Etichette */
        .mp-tags { display: flex; flex-wrap: wrap; gap: 4px; padding-right: 22px; }
        .mp-tag, .map-tag { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 99px; font-size: .7rem; font-weight: 600;
          color: color-mix(in srgb, var(--chip) 80%, black); background: color-mix(in srgb, var(--chip) 13%, white); white-space: nowrap; }
        .map-tag-pick { display: flex; flex-wrap: wrap; gap: 5px; }
        .map-tag-pick .map-tag { border: 1px dashed color-mix(in srgb, var(--chip) 45%, transparent); background: none; font: inherit; font-size: .74rem;
          font-weight: 600; padding: 4px 9px; cursor: pointer; color: var(--text-secondary); }
        .map-tag-pick .map-tag.on { border-style: solid; border-color: var(--chip); color: color-mix(in srgb, var(--chip) 80%, black);
          background: color-mix(in srgb, var(--chip) 13%, white); }
        .map-table td.tags { white-space: normal; }
        .map-table td.tags .map-tag { margin: 0 4px 3px 0; }
        .map-tag-filter { height: 30px; border-radius: 99px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-secondary);
          font: inherit; font-size: .78rem; padding: 0 10px; cursor: pointer; }
        .map-tag-filter.on { color: var(--text-primary); border-color: var(--primary); }

        /* Scheda a lato */
        .map-quick { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .map-qbtn { display: inline-flex; align-items: center; gap: 6px; padding: 7px 11px; border-radius: 10px; background: var(--bg-input);
          color: var(--primary); font-weight: 600; font-size: .82rem; text-decoration: none; }
        .map-qbtn:hover { background: var(--bg-hover); }
        .map-hours { display: flex; align-items: center; gap: 6px; font-size: .8rem; color: var(--text-secondary); }
        .map-hint { font-size: .74rem; color: var(--text-tertiary); line-height: 1.4; }

        /* Tabella */
        .map-table-wrap { flex: 1; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
        .map-table-tools { display: flex; align-items: center; gap: 10px; padding: 10px 20px; flex-wrap: wrap; }
        .map-table-tools .map-search { max-width: 420px; }
        .map-table-tools .btn { display: inline-flex; align-items: center; gap: 6px; }
        .map-table-count { font-size: .82rem; color: var(--text-secondary); margin-left: auto; }
        .map-table-scroll { flex: 1; overflow: auto; padding: 0 20px 20px; }
        .map-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: .84rem; }
        .map-table th { position: sticky; top: 0; z-index: 1; background: var(--bg-card); text-align: left; padding: 8px 10px; font-size: .72rem;
          font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: var(--text-tertiary); border-bottom: 1px solid var(--border);
          cursor: pointer; white-space: nowrap; user-select: none; }
        .map-table th.on { color: var(--text-primary); }
        .map-table td { padding: 8px 10px; border-bottom: 1px solid var(--border-light); color: var(--text-secondary); vertical-align: top; }
        .map-table td.strong { color: var(--text-primary); font-weight: 600; }
        .map-table td.note { max-width: 260px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .map-table td a { color: var(--primary); text-decoration: none; font-weight: 600; white-space: nowrap; }
        .map-table tbody tr { cursor: pointer; }
        .map-table tbody tr:hover td { background: var(--bg-hover); }
        .map-tst { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; font-weight: 600; color: var(--text-primary); }
        .map-tst i { width: 9px; height: 9px; border-radius: 50%; background: var(--chip); }

        @media (max-width: 900px) {
          .map-panel { width: 290px; }
          .map-filters { margin-left: 0; }
        }
        @media (max-width: 600px) {
          .map-head { padding: 8px 12px; gap: 8px; }
          .map-kicker { display: none; }
          .map-title h2 { font-size: 1.1rem; margin: 0; }
          .map-level { padding: 4px 8px 4px 4px; gap: 6px; border-radius: 12px; }
          .map-level-badge { width: 32px; height: 32px; border-radius: 9px; font-size: .72rem; }
          .map-level-info { min-width: 0; width: 128px; }
          .map-level-title { font-size: .72rem; overflow: hidden; text-overflow: ellipsis; }
          .map-level-meta { font-size: .62rem; }
          .map-close { width: 34px; height: 34px; }
          .map-tools { padding: 8px 10px; gap: 6px; }
          .map-search { flex: 1 1 100%; max-width: none; height: 36px; }
          .map-search input { font-size: 16px; }
          .map-actions { width: 100%; flex-wrap: nowrap; gap: 5px; }
          .map-actions .btn, .map-seg button { height: 34px; }
          .map-actions .map-search-btn { flex: 1; justify-content: center; }
          .map-actions .btn, .map-seg button { padding: 0 9px; }
          .map-tag-filter { flex-shrink: 0; height: 28px; font-size: .74rem; }
          .map-layers { left: -60px; }
          .map-float { left: 8px; right: 8px; top: 8px; width: auto; max-height: calc(100% - 16px); }
          .map-table-tools { padding: 8px 10px; }
          .map-table-tools .map-search { flex: 1 1 100%; }
          .map-table-scroll { padding: 0 10px 14px; }
          .map-table td { white-space: nowrap; }
          .map-table td.tags { white-space: nowrap; }
          .map-filters { width: 100%; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
          .map-filters::-webkit-scrollbar { display: none; }
          .map-chip { flex-shrink: 0; height: 28px; font-size: .74rem; }
          .map-body { flex-direction: column; }
          .map-canvas { flex: 1 1 55%; min-height: 220px; }
          .map-panel { width: auto; flex: 0 1 45%; border-left: none; border-top: 1px solid var(--border-light); padding: 10px 12px calc(10px + env(safe-area-inset-bottom)); }
          .map-detail input, .map-detail textarea, .map-detail select { font-size: 16px; }
          .map-toast { bottom: 10px; font-size: .8rem; }
        }
      `;

export default MAP_CSS;
