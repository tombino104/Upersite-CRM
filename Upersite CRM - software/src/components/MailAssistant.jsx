import { useEffect, useRef, useState } from 'react';
import { Sparkles, Undo2 } from 'lucide-react';
import { describeChoice, generateText, getAIChoice } from '../utils/aiClient';
import { MAIL_AI_EDITS, hasText, mailRequest, readMailAnswer } from '../utils/mailAI';
import { fillTemplate } from '../utils/mailTemplates';

export default function MailAssistant({ id, body, context, busy, onBusy, onChange }) {
    const { subject = '', askSubject = true, data = null, reply = false, previous = '', about = '' } = context;
    const [wish, setWish] = useState('');
    const [error, setError] = useState('');
    const [done, setDone] = useState(null);
    const [late, setLate] = useState(null);
    const request = useRef(null);
    const latest = useRef({ body, onChange });
    useEffect(() => { latest.current = { body, onChange }; });
    useEffect(() => () => request.current?.abort(), []);

    const written = hasText(body);
    const fill = text => (data ? fillTemplate(text, data) : text);
    const canUndo = done && fill(done.after.body) === body;
    const canWrite = !busy && !!wish.trim();

    const apply = (answer, before, tokens) => {
        const changes = { body: answer.body, ...(answer.subject ? { subject: answer.subject } : {}) };
        setLate(null);
        setDone({ before, after: changes, tokens });
        latest.current.onChange(changes);
    };
    const ask = async edit => {
        const before = { body, subject };
        const wantsSubject = askSubject && !edit && !subject.trim();
        const controller = new AbortController();
        request.current = controller;
        setError('');
        setLate(null);
        setDone(null);
        onBusy(true);
        try {
            const result = await generateText({ ...mailRequest({ edit, instruction: wish, body, wantsSubject, data, about, reply, previous }), purpose: 'mail', signal: controller.signal, relaxSafety: true });
            if (controller.signal.aborted) return;
            if (result.truncated) throw new Error('La risposta si è interrotta a metà: riprova, o scegli un altro modello nelle Impostazioni.');
            const answer = readMailAnswer(result.text, data);
            if (!answer.body) throw new Error('L\'AI non ha scritto niente: riprova.');
            if (!wantsSubject) answer.subject = '';
            const tokens = result.usage?.totalTokens ?? ((result.usage?.promptTokens || 0) + (result.usage?.outputTokens || 0));
            if (latest.current.body === before.body) {
                apply(answer, before, tokens);
                if (!edit) setWish('');
            } else setLate({ answer, tokens });
        } catch (e) {
            if (!controller.signal.aborted) setError(e.message);
        } finally {
            if (request.current === controller) {
                request.current = null;
                onBusy(false);
            }
        }
    };
    const stop = () => {
        request.current?.abort();
        request.current = null;
        onBusy(false);
    };

    return (
        <div className="ma-box">
            <div className="ma-ask">
                <input id={`${id}-ai`} className="cm-field" autoFocus autoComplete="off" maxLength={1000} value={wish} disabled={busy} onChange={e => setWish(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (canWrite) ask(); } }}
                    aria-label="Cosa deve scrivere l'AI"
                    placeholder={written ? 'Cosa cambio?' : reply ? 'Cosa rispondo?' : 'Di cosa parla l\'email?'} />
                {busy ? <button type="button" className="btn btn-secondary btn-sm" onClick={stop}>Ferma</button>
                    : <button type="button" className="btn btn-primary btn-sm" disabled={!canWrite} onClick={() => ask()}><Sparkles size={14} /> {written ? 'Modifica' : reply ? 'Rispondi' : 'Scrivi'}</button>}
            </div>
            {written && !busy && (
                <div className="cm-chips">
                    {MAIL_AI_EDITS.map(edit => <button key={edit.id} type="button" className="cm-chip cm-tool" onClick={() => ask(edit)}>{edit.label}</button>)}
                </div>
            )}
            {error && <div className="cm-error" role="alert">{error}</div>}
            {late && <div className="cm-missing" role="status">Intanto hai cambiato il testo. <button type="button" className="cm-link" onClick={() => apply(late.answer, { body, subject }, late.tokens)}>Metti quello dell'AI</button></div>}
            <div className="ma-note" role="status">
                {canUndo && <button type="button" className="cm-link" onClick={() => { onChange(done.after.subject ? done.before : { body: done.before.body }); setDone(null); }}><Undo2 size={13} /> Torna a prima</button>}
                <span>{busy ? 'Scrivo…' : done?.tokens ? `${done.tokens.toLocaleString('it-IT')} token · ${describeChoice(getAIChoice('mail'))}` : describeChoice(getAIChoice('mail'))}</span>
            </div>
        </div>
    );
}
