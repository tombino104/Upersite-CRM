// Identificativi dei dati del CRM. File senza dipendenze dal browser: lo usa anche il server.
export function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}
