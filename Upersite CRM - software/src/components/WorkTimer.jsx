import { useEffect, useRef, useState } from 'react';
import { Play, Square } from 'lucide-react';
import { formatHours } from '../utils/timesheet';
import { nowOnServer, runningTimers, serverNow, timerClock, timerHours, timerStart } from '../utils/workTimer';

function useNow() {
  const [now, setNow] = useState(nowOnServer);
  useEffect(() => {
    const tick = () => setNow(nowOnServer());
    const align = () => { if (!document.hidden) serverNow().then(tick); };
    align();
    const timer = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', align);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', align); };
  }, []);
  return now;
}

export function TimerClock({ start }) {
  return timerClock(start, useNow());
}

function Running({ start, saved, onStop, onDescribe, onDiscard }) {
  const now = useNow();
  const [description, setDescription] = useState(saved || '');
  const ended = useRef(false);
  return (
    <form className="ts-timer on" onSubmit={e => { e.preventDefault(); ended.current = true; onStop(description).then(done => { ended.current = done; }); }}>
      <div className="ts-timer-head">
        <strong role="timer">{timerClock(start, now)}</strong>
        <span>dalle {new Date(start).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</span>
        <button type="button" className="ts-delete" onClick={() => { if (window.confirm('Annullo il timer senza segnare le ore?')) onDiscard(); }}>Annulla</button>
      </div>
      <div className="ts-last">
        <input className="input" value={description} aria-label="Cosa stai facendo" placeholder="Cosa stai facendo? (se vuoi)" onChange={e => setDescription(e.target.value)} onBlur={() => { if (!ended.current) onDescribe(description); }} />
        <button type="submit" className="btn btn-primary"><Square size={14} fill="currentColor" aria-hidden="true" /> Ferma e segna {formatHours(timerHours(start, now))}</button>
      </div>
    </form>
  );
}

export function TimerPanel({ customer, busyWith, onStart, onStop, onDescribe, onDiscard }) {
  const start = timerStart(customer);
  if (start) return <Running key={start} start={start} saved={customer.workTimer.description} onStop={onStop} onDescribe={onDescribe} onDiscard={onDiscard} />;
  return (
    <div className="ts-timer">
      <button type="button" className="btn btn-primary" onClick={onStart}><Play size={15} fill="currentColor" aria-hidden="true" /> Avvia il timer</button>
      <small>{busyWith ? `Il timer di ${busyWith} si ferma e le sue ore vengono segnate.` : 'Quando lo fermi, le ore si aggiungono da sole, arrotondate ai 5 minuti in su.'}</small>
    </div>
  );
}

export function TimerPill({ customers, onStop, onOpen }) {
  const running = runningTimers(customers);
  if (!running.length) return null;
  return (
    <div className="wt-pills">
      {running.map(customer => (
        <div key={customer.id} className="wt-pill">
          <button type="button" className="wt-open" onClick={() => onOpen(customer)} title="Apri la scheda"><i aria-hidden="true" /><b><TimerClock start={timerStart(customer)} /></b><span>{customer.name || 'Senza nome'}</span></button>
          <button type="button" className="wt-stop" onClick={() => onStop(customer.id)} title="Ferma e segna le ore" aria-label={`Ferma il timer di ${customer.name || 'questo cliente'} e segna le ore`}><Square size={13} fill="currentColor" aria-hidden="true" /> Ferma</button>
        </div>
      ))}
      <style>{PILL_CSS}</style>
    </div>
  );
}

const PILL_CSS = `
.wt-pills { position: fixed; right: 104px; bottom: 32px; z-index: 955; display: grid; gap: 8px; max-width: min(360px, calc(100vw - 24px)); }
.wt-pill { display: flex; align-items: center; gap: 4px; padding: 5px; border: 1px solid var(--border); border-radius: 999px; background: var(--bg-card); box-shadow: 0 8px 24px rgba(0, 0, 0, .14); }
.wt-open { display: flex; align-items: center; gap: 8px; min-width: 0; height: 36px; padding: 0 8px 0 12px; border: none; border-radius: 999px; background: none; color: inherit; font: inherit; font-size: .86rem; cursor: pointer; }
.wt-open b { font-variant-numeric: tabular-nums; }
.wt-open span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-secondary); }
.wt-open i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--danger); }
.wt-stop { display: inline-flex; align-items: center; gap: 6px; flex: none; height: 36px; padding: 0 14px; border: none; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: .84rem; font-weight: 600; cursor: pointer; }
@media (max-width: 600px) { .wt-pills { right: 76px; left: 12px; bottom: calc(76px + env(safe-area-inset-bottom)); justify-items: start; max-width: none; } .wt-pill { max-width: 100%; box-sizing: border-box; } }
`;
