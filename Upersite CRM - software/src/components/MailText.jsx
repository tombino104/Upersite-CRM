import { Fragment, useState } from 'react';
import { Paperclip } from 'lucide-react';
import { mailFileUrl, gmailUrl } from '../utils/mailClient';
import { photoToken, splitPhotos } from '../utils/mailTemplates';

// Testo di un'email come si legge: foto al loro posto, link cliccabili, allegati sotto.

const isImage = file => /\.(jpe?g|png|gif|webp)$/i.test(file.path || '');

function Linked({ text }) {
    return text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]])/g).map((piece, i) => (i % 2
        ? <a key={i} href={piece} target="_blank" rel="noopener noreferrer" title={piece}>{piece.length > 64 ? `${piece.slice(0, 61)}…` : piece}</a>
        : <Fragment key={i}>{piece}</Fragment>));
}

const Photo = ({ file }) => (
    <a className="mt-photo" href={mailFileUrl(file)} target="_blank" rel="noopener noreferrer"><img src={mailFileUrl(file)} alt={file.name} loading="lazy" /></a>
);

function Pieces({ text, files }) {
    return splitPhotos(text, files.filter(f => f.path)).map((p, i) => (p.photo ? <Photo key={i} file={p.photo} /> : <Linked key={i} text={p.text} />));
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
                        if (!f.path) return <a key={i} className="mt-file" href={gmail ? gmailUrl(gmail.email, gmail.threadId) : undefined} target="_blank" rel="noopener noreferrer" title="Allegato grande di una vecchia email: è rimasto in Gmail"><Paperclip size={14} /> <span>{f.name}</span> <small>in Gmail</small></a>;
                        if (isImage(f)) return <a key={i} className="mt-thumb" href={mailFileUrl(f)} target="_blank" rel="noopener noreferrer" title={f.name}><img src={mailFileUrl(f)} alt={f.name} loading="lazy" /></a>;
                        return <a key={i} className="mt-file" href={mailFileUrl(f)} target="_blank" rel="noopener noreferrer" title={f.name}><Paperclip size={14} /> <span>{f.name}</span> <small>{size(f.size)}</small></a>;
                    })}
                </div>
            )}
        </>
    );
}
