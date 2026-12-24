import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDate, formatHours, monthLabel, weekStart } from '../utils/timesheet';

// Ore per settimana; se sono tanti mesi, per mese
export default function HoursChart({ entries }) {
    const byMonth = new Set(entries.map(e => e.date.slice(0, 7))).size > 3;
    const map = {};
    for (const e of entries) {
        const key = byMonth ? e.date.slice(0, 7) : weekStart(e.date);
        map[key] = (map[key] || 0) + e.hours;
    }
    const data = Object.keys(map).sort().map(key => ({ label: byMonth ? monthLabel(key, true) : formatDate(key).split('/').slice(0, 2).join('/'), ore: Math.round(map[key] * 100) / 100 }));
    return (
        <div className="ts-chart" role="img" aria-label={`Ore per ${byMonth ? 'mese' : 'settimana'}`}>
            <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#8883" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: 'rgba(31, 107, 79, .07)' }} formatter={v => [formatHours(v), byMonth ? 'Nel mese' : 'Nella settimana']} />
                    <Bar dataKey="ore" fill="#1F6B4F" radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
            </ResponsiveContainer>
        </div>
    );
}
