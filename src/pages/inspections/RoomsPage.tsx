import { useMemo, useState } from 'react';
import { insp, useInspSettings } from './api';
import { go } from './nav';
import type { InspRoomSummary } from '../../../shared/inspections';
import { roomState, useLoad, Loading, ErrorBox, ago, type RoomStateKey } from './ui';
import { IconSearch } from '../../components/icons';

type Filter = 'all' | 'todo' | 'repair' | 'ok';

const FILTERS: { key: Filter; label: string; match: (k: RoomStateKey) => boolean }[] = [
  { key: 'all', label: 'Toutes', match: () => true },
  { key: 'todo', label: 'À inspecter', match: (k) => k === 'never' || k === 'late' },
  { key: 'repair', label: 'À réparer', match: (k) => k === 'urgent' || k === 'issues' },
  { key: 'ok', label: 'À jour', match: (k) => k === 'ok' },
];

/** Home: every room as a tile, coloured by its state. Tap a room to see its history or start a report. */
export default function RoomsPage() {
  const settings = useInspSettings((s) => s.settings);
  const { data, error, reload } = useLoad(() => insp.rooms());
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const rows = useMemo(
    () => (data ?? []).map((r) => ({ room: r, state: roomState(r, settings.interval_days) })),
    [data, settings.interval_days]
  );

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: rows.length, todo: 0, repair: 0, ok: 0 };
    for (const r of rows) for (const f of FILTERS.slice(1)) if (f.match(r.state.key)) c[f.key]++;
    return c;
  }, [rows]);

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const f = FILTERS.find((x) => x.key === filter)!;
    const list = rows.filter((r) => f.match(r.state.key) && (!s || r.room.room_number.toLowerCase().startsWith(s)));
    const map = new Map<string, typeof list>();
    for (const r of list) {
      const key = [r.room.building_name, r.room.floor ? `Étage ${r.room.floor}` : ''].filter(Boolean).join(' · ') || 'Chambres';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return [...map.entries()];
  }, [rows, q, filter]);

  if (error) return <ErrorBox message={error} retry={reload} />;
  if (!data) return <Loading />;

  const total = rows.length || 1;
  const pctOk = Math.round((counts.ok / total) * 100);

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-end gap-3 mb-4">
        <div className="flex-1">
          <h1 className="text-xl font-bold tracking-tight">Chambres</h1>
          <p className="text-sm text-ink-soft">
            {rows.length} chambres · inspection tous les {settings.interval_days} jours
          </p>
        </div>
        <div className="relative sm:w-64">
          <IconSearch size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
          <input className="input !pl-9" inputMode="numeric" placeholder="N° de chambre" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <div className="card p-3.5 mb-4">
        <div className="flex items-center justify-between text-xs text-ink-soft mb-2">
          <span><b className="text-ink">{counts.ok}</b> à jour sur {rows.length}</span>
          <span>{pctOk} %</span>
        </div>
        <div className="h-2 rounded-full bg-surface-alt overflow-hidden flex">
          <div className="bg-emerald-500" style={{ width: `${pctOk}%` }} />
          <div className="bg-amber-500" style={{ width: `${(counts.repair / total) * 100}%` }} />
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 mb-4 -mx-1 px-1 [scrollbar-width:none]">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`btn btn-sm rounded-full border ${filter === f.key ? 'bg-ink text-surface border-ink' : 'bg-surface border-line text-ink-soft'}`}
          >
            {f.label} <span className="opacity-70">{counts[f.key]}</span>
          </button>
        ))}
      </div>

      {groups.length === 0 && <div className="empty-state text-ink-faint">Aucune chambre ne correspond.</div>}

      {groups.map(([name, list]) => (
        <section key={name} className="mb-6">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-faint mb-2">{name}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {list.map(({ room, state }) => (
              <RoomTile key={room.id} room={room} state={state} />
            ))}
          </div>
        </section>
      ))}

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-faint mt-2">
        <Legend dot="bg-emerald-500" label="À jour" />
        <Legend dot="bg-orange-400" label={`Dernière inspection > ${settings.interval_days} j`} />
        <Legend dot="bg-ink-faint" label="Jamais inspectée" />
        <Legend dot="bg-amber-500" label="Points à réparer" />
        <Legend dot="bg-red-500" label="Réparation urgente" />
      </div>
    </>
  );
}

function RoomTile({ room, state }: { room: InspRoomSummary; state: ReturnType<typeof roomState> }) {
  return (
    <button onClick={() => go(`room/${room.id}`)} className={`card text-left p-3 border-2 hover:shadow-panel transition-shadow ${state.tile}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-2xl font-bold leading-none">{room.room_number}</div>
        <span className={`badge-dot mt-1.5 ${state.dot}`} />
      </div>
      <div className="text-xs text-ink-faint mt-1 truncate">{[room.room_type, room.notes].filter(Boolean).join(' · ') || '\u00a0'}</div>
      <div className="text-xs font-semibold mt-2 truncate">{state.label}</div>
      <div className="text-[11px] text-ink-faint truncate">
        {room.last_report_at ? `Inspectée ${ago(room.last_report_at)}` : 'Aucun rapport'}
      </div>
    </button>
  );
}

function Legend({ dot, label }: { dot: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`badge-dot ${dot}`} /> {label}
    </span>
  );
}
