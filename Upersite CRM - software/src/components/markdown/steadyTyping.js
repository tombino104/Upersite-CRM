import { EditorView } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';

function inside(state, pos, name) {
    for (let node = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent) if (node.name === name) return true;
    return false;
}

export const steadyTyping = EditorView.inputHandler.of((view, from, to, text) => {
    const { state } = view;
    if (state.readOnly || from !== to || !text || state.selection.ranges.length > 1) return false;
    const { doc } = state;
    const line = doc.lineAt(from);

    if (text === '`' && from === line.to && /^\s*``$/.test(line.text)) {
        if (!inside(state, line.from, 'FencedCode') && !inside(state, from, 'FencedCode')) {
            const blank = /^\s*/.exec(line.text)[0];
            view.dispatch({ changes: { from, insert: `\`\n${blank}\`\`\`` }, selection: { anchor: from + 1 }, userEvent: 'input.type' });
            return true;
        }
        const next = line.number < doc.lines ? doc.line(line.number + 1) : null;
        if (next && /^\s*```\s*$/.test(next.text)) {
            view.dispatch({ changes: { from: line.from, to: next.from }, selection: { anchor: next.to - (next.from - line.from) }, userEvent: 'input.type' });
            return true;
        }
        return false;
    }

    if (!line.text && line.number > 1 && !/^[|\s]/.test(text)) {
        const previous = doc.line(line.number - 1);
        if (previous.text && inside(state, previous.to, 'Table')) {
            view.dispatch({ changes: { from, insert: `\n${text}` }, selection: { anchor: from + 1 + text.length }, userEvent: 'input.type' });
            return true;
        }
    }
    return false;
});
