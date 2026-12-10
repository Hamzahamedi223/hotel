import { useMemo, useState } from 'react';
import { insp } from './api';
import { go } from './nav';
import type { InspEquipmentSummary } from '../../../shared/inspections';
import { roomState, useLoad, Loading, ErrorBox, ago, type RoomStateKey } from './ui';
import { IconSearch, IconSettings } from '../../components/icons';

type Filter = 'all' | 'todo' | 'repair' | 'ok';

const FILTERS: { key: Filter; label: string; match: (k: RoomStateKey) => boolean }[] = [
  { key: 'all', label: 'Tous', match: () => true },
  { key: 'todo', label: 'À contrôler', match: (k) => k === 'never' || k === 'late' },
  { key: 'repair', label: 'À réparer', match: (k) => k === 'urgent' || k === 'issues' },
  { key: 'ok', label: 'À jour', match: (k) => k === 'ok' },
];

/** Every followed piece of equipment as a tile, grouped by zone (Chaufferie…), coloured like the rooms. */
export default function EquipmentListPage() {
  const { data, error, reload } = useLoad(() => insp.equipmentList());
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  // each piece of equipment is "late" according to its own checklist model's interval
  const rows = useMemo(() => (data ?? []).map((e) => ({ eq: e, state: roomState(e, e.interval_days, 'eq') })), [data]);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: rows.length, todo: 0, repair: 0, ok: 0 };
    for (const r of rows) for (const f of FILTERS.slice(1)) if (f.match(r.state.key)) c[f.key]++;
    return c;
  }, [rows]);

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const f = FILTERS.find((x) => x.key === filter)!;
    const list = rows.filter((r) => f.match(r.state.key) && (!s || r.eq.name.toLowerCase().includes(s) || r.eq.code.toLowerCase().includes(s)));
    const map = new Map<string, typeof list>();
    for (const r of list) {
      const key = [r.eq.building_name, r.eq.area_name ?? 'Sans zone'].filter(Boolean).join(' · ');
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return [...map.entries()];
  }, [rows, q, filter]);

  if (error) return <ErrorBox message={error} retry={reload} />;
  if (!data) return <Loading />;

  if (data.length === 0) {
    return (
      <>
        <h1 className="text-xl font-bold tracking-tight mb-4">Équipements</h1>
        <div className="card empty-state text-ink-soft">
          <p>Aucun équipement suivi pour l’instant.</p>
          <p className="text-sm">Créez une liste de contrôle (ex. « Pompe de circulation »), une zone (ex. « Chaufferie »), puis ajoutez les équipements.</p>
          <button onClick={() => go('settings/equipment')} className="btn-primary btn-md"><IconSettings size={16} /> Ajouter des équipements</button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-end gap-3 mb-4">
        <div className="flex-1">
          <h1 className="text-xl font-bold tracking-tight">Équipements</h1>
          <p className="text-sm text-ink-soft">{rows.length} équipements suivis · chacun avec sa liste de contrôle</p>
        </div>
        <div className="relative sm:w-64">
          <IconSearch size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
          <input className="input !pl-9" placeholder="Nom ou code" value={q} onChange={(e) => setQ(e.target.value)} />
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

      {groups.length === 0 && <div className="empty-state text-ink-faint">Aucun équipement ne correspond.</div>}

      {groups.map(([name, list]) => (
        <section key={name} className="mb-6">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-faint mb-2">{name}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {list.map(({ eq, state }) => (
              <EquipmentTile key={eq.id} eq={eq} state={state} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function EquipmentTile({ eq, state }: { eq: InspEquipmentSummary; state: ReturnType<typeof roomState> }) {
  return (
    <button onClick={() => go(`eq/${eq.id}`)} className={`card text-left p-3 border-2 hover:shadow-panel transition-shadow ${state.tile}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="font-bold leading-tight">{eq.name}</div>
        <span className={`badge-dot mt-1.5 shrink-0 ${state.dot}`} />
      </div>
      <div className="text-xs text-ink-faint mt-1 truncate">{eq.code} · {eq.template_name} · tous les {eq.interval_days} j</div>
      <div className="text-xs font-semibold mt-2 truncate">{state.label}</div>
      <div className="text-[11px] text-ink-faint truncate">{eq.last_report_at ? `Contrôlé ${ago(eq.last_report_at)}` : 'Aucun rapport'}</div>
    </button>
  );
}
