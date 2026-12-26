export function Tile({ label, value, note, main }) {
  return <div className={`roi-scenario${main ? ' mid' : ''}`}><span>{label}</span><b>{value}</b><small>{note}</small></div>;
}

export function Columns({ items, label }) {
  const max = Math.max(...items.map(i => i.value), 1);
  return (
    <ul className="ws-columns" aria-label={label}>
      {items.map(item => (
        <li key={item.key} title={`${item.title}: ${item.text}`}>
          <span className="ws-cap">{item.cap}</span>
          <i style={{ height: `calc((100% - 44px) * ${item.value / max})` }} />
          <span className="ws-tick">{item.label}</span>
        </li>
      ))}
    </ul>
  );
}
