import { useState } from 'react';

export function useUndo(value, onChange) {
    const [past, setPast] = useState([]);
    const [future, setFuture] = useState([]);
    const change = next => {
        if (next === value) return;
        setPast(list => [...list.slice(-49), value]);
        setFuture([]);
        onChange(next);
    };
    const undo = () => {
        if (!past.length) return;
        setPast(past.slice(0, -1));
        setFuture([value, ...future]);
        onChange(past.at(-1));
    };
    const redo = () => {
        if (!future.length) return;
        setPast([...past, value]);
        setFuture(future.slice(1));
        onChange(future[0]);
    };
    return { change, undo, redo, canUndo: past.length > 0, canRedo: future.length > 0 };
}
