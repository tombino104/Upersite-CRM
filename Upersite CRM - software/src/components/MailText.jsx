import { Fragment, useState } from 'react';
import { Paperclip } from 'lucide-react';
import { gmailUrl, mailFileUrl, viewMailFiles } from '../utils/mailClient';
import { ACCEPT_LABEL, ACCEPT_TOKEN, photoToken, splitPhotos } from '../utils/mailTemplates';

// Testo di un'email come si legge: foto al loro posto, link cliccabili, allegati sotto.

const isImage = file => /\.(jpe?g|png|gif|webp)$/i.test(file.path || '');

function Linked({ text }) {
    return text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]])/g).map((piece, i) => (i % 2
        ? <a key={i} href={piece} target="_blank" rel="noopener noreferrer" title={piece}>{piece.length > 64 ? `${piece.slice(0, 61)}…` : piece}</a>
        : <Fragment key={i}>{piece}</Fragment>));
}

const WithButton = ({ text }) => text.split(ACCEPT_TOKEN).map((piece, i) => <Fragment key={i}>{i > 0 && <span className="mt-accept" title="Il cliente qui trova un pulsante">{ACCEPT_LABEL}</span>}<Linked text={piece} /></Fragment>);

function Pieces({ text, files }) {
    return splitPhotos(text, files.filter(f => f.path)).map((p, i) => (p.photo
        ? <button key={i} type="button" className="mt-photo" title="Ingrandisci" onClick={() => viewMailFiles(files, p.photo)}><img src={mailFileUrl(p.photo)} alt={p.photo.name} loading="lazy" /></button>
        : <WithButton key={i} text={p.text} />));
}

const size = bytes => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1).replace('.', ',')} MB` : bytes ? `${Math.max(1, Math.round(bytes / 1024))} KB` : '');

// gmail: { email, threadId }, per aprire in Gmail gli allegati non copiati
export default function MailText({ text = '', quoted = '', files = [], gmail }) {
    const [open, setOpen] = useState(false);
    const inText = f => f.photo && `${text}${quoted}`.toLowerCase().includes(photoToken(f.photo));
    const loose = files.filter(f => !inText(f));
    return (
        <>
            {text && <div className="mt-text"><Pieces text={text} files={files} /></div>}
            {quoted && <button type="button" className="cm-link muted mt-more" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Nascondi il testo precedente' : 'Mostra il testo precedente'}</button>}
            {open && <div className="mt-text mt-quoted"><Pieces text={quoted} files={files} /></div>}
            {loose.length > 0 && (
                <div className="mt-files">
                    {loose.map((f, i) => {
                        if (f.quote && !f.path) return <span key={i} className="mt-file"><Paperclip size={14} /> <span>{f.name}</span></span>;
                        if (!f.path) return <a key={i} className="mt-file" href={gmail ? gmailUrl(gmail.email, gmail.threadId) : undefined} target="_blank" rel="noopener noreferrer" title="Allegato grande di una vecchia email: è rimasto in Gmail"><Paperclip size={14} /> <span>{f.name}</span> <small>in Gmail</small></a>;
                        if (isImage(f)) return <button key={i} type="button" className="mt-thumb" title={f.name} onClick={() => viewMailFiles(files, f)}><img src={mailFileUrl(f)} alt={f.name} loading="lazy" /></button>;
                        return <button key={i} type="button" className="mt-file" title={f.name} onClick={() => viewMailFiles(files, f)}><Paperclip size={14} /> <span>{f.name}</span> <small>{size(f.size)}</small></button>;
                    })}
                </div>
            )}
        </>
    );
}
