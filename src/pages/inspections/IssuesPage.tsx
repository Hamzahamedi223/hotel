import { useMemo, useState } from 'react';
import { insp } from './api';
import type { Notify } from './nav';
import IssueCard from './IssueCard';
import { PageHeader, useLoad, Loading, ErrorBox } from './ui';
import { IconCheckCircle } from '../../components/icons';

/** Everything still to repair across the hotel, urgent first — the work list for the team. */
export default function IssuesPage({ notify }: { notify: Notify }) {
  const [tab, setTab] = useState<'open' | 'resolved'>('open');
  const [category, setCategory] = useState('');
  const { data, error, reload } = useLoad(() => insp.issues(tab), [tab]);

  const categories = useMemo(() => [...new Set((data ?? []).map((i) => i.category))].sort(), [data]);
  const list = (data ?? []).filter((i) => !category || i.category === category);

  return (
    <>
      <PageHeader
        title="À réparer"
        subtitle={tab === 'open' ? 'Défauts relevés pendant les inspections et pas encore réparés' : '100 dernières réparations'}
      />
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">
          {(['open', 'resolved'] as const).map((t) => (
            <button
              key={t}
              onClick={() => { setTab(t); setCategory(''); }}
              className={`btn btn-sm ${tab === t ? 'bg-brand-600 text-white' : 'text-ink-soft'}`}
            >
              {t === 'open' ? 'En attente' : 'Réparés'}
            </button>
          ))}
        </div>
        {categories.length > 1 && (
          <select className="select !w-auto !py-2" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Toutes catégories</option>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
        )}
        {data && <span className="text-sm text-ink-faint ml-auto">{list.length} point{list.length > 1 ? 's' : ''}</span>}
      </div>

      {error && <ErrorBox message={error} retry={reload} />}
      {!data && !error && <Loading />}
      {data && list.length === 0 && (
        <div className="empty-state text-ink-soft">
          <IconCheckCircle size={40} className="text-emerald-500" />
          {tab === 'open' ? 'Aucun point en attente. Tout est réparé.' : 'Aucune réparation enregistrée.'}
        </div>
      )}
      <div className="space-y-2.5">
        {list.map((i) => <IssueCard key={i.id} issue={i} showRoom notify={notify} onChange={reload} />)}
      </div>
    </>
  );
}
