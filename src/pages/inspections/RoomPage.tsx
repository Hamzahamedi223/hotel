import { insp, useInspSettings } from './api';
import { go, type Notify } from './nav';
import type { ReportSummary } from '../../../shared/inspections';
import { targetLabel } from '../../../shared/inspections';
import IssueCard from './IssueCard';
import { PageHeader, useLoad, Loading, ErrorBox, roomState, roomPlace, ago, dateTime, plural } from './ui';
import { IconPlus, IconChevronRight, IconCamera, IconCheckCircle } from '../../components/icons';

/** One room: what still needs fixing, the button to start a report, and every report ever made for it. */
export default function RoomPage({ roomId, notify }: { roomId: number; notify: Notify }) {
  const settings = useInspSettings((s) => s.settings);
  const { data, error, reload } = useLoad(() => insp.room(roomId), [roomId]);

  if (error) return <ErrorBox message={error} retry={reload} />;
  if (!data) return <Loading />;
  const { room, reports, issues } = data;
  const state = roomState(
    {
      last_report_at: reports[0]?.created_at ?? null,
      open_issues: issues.length,
      urgent_issues: issues.filter((i) => i.urgent).length,
    },
    settings.interval_days
  );

  return (
    <>
      <PageHeader
        back={() => go('rooms')}
        title={`Chambre ${room.room_number}`}
        subtitle={roomPlace(room)}
      />

      <div className="grid sm:grid-cols-3 gap-2.5 mb-5">
        <div className="card p-3.5">
          <div className="label !mb-1">État</div>
          <span className={state.badge}>{state.label}</span>
        </div>
        <div className="card p-3.5">
          <div className="label !mb-1">Dernière inspection</div>
          <div className="text-sm font-semibold">{reports[0] ? ago(reports[0].created_at) : 'Jamais'}</div>
          {reports[0] && <div className="text-xs text-ink-faint">{reports[0].technician_name}</div>}
        </div>
        <div className="card p-3.5">
          <div className="label !mb-1">Historique</div>
          <div className="text-sm font-semibold">{plural(reports.length, 'rapport')}</div>
        </div>
      </div>

      <button
        onClick={() => go(`room/${room.id}/new`)}
        className="w-full rounded-2xl bg-brand-600 hover:bg-brand-700 active:bg-brand-800 text-white py-5 flex items-center justify-center gap-3 shadow-float mb-6 no-print"
      >
        <IconPlus size={28} />
        <span className="text-lg font-extrabold">Nouveau rapport d’inspection</span>
      </button>

      <section className="mb-7">
        <h2 className="font-bold mb-2 flex items-center gap-2">
          Reste à réparer {issues.length > 0 && <span className="badge-warn">{issues.length}</span>}
        </h2>
        {issues.length === 0 ? (
          <div className="card p-4 text-sm text-ink-soft flex items-center gap-2">
            <IconCheckCircle size={18} className="text-emerald-600" /> Rien en attente dans cette chambre.
          </div>
        ) : (
          <div className="space-y-2.5">
            {issues.map((i) => <IssueCard key={i.id} issue={i} notify={notify} onChange={reload} />)}
          </div>
        )}
      </section>

      <section>
        <h2 className="font-bold mb-2">Historique des rapports</h2>
        {reports.length === 0 ? (
          <div className="card p-4 text-sm text-ink-soft">Aucun rapport pour cette chambre.</div>
        ) : (
          <ol className="relative border-l-2 border-line ml-2 space-y-3">
            {reports.map((r) => <ReportRow key={r.id} r={r} />)}
          </ol>
        )}
      </section>
    </>
  );
}

export function ReportRow({ r, showRoom }: { r: ReportSummary; showRoom?: boolean }) {
  const checked = r.count_ok + r.count_fixed + r.count_todo;
  return (
    <li className="ml-4">
      <span className={`absolute -left-[7px] mt-4 w-3 h-3 rounded-full border-2 border-canvas ${r.count_todo ? 'bg-amber-500' : 'bg-emerald-500'}`} />
      <button onClick={() => go(`report/${r.id}`)} className="card w-full text-left p-3.5 hover:shadow-panel transition-shadow flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 text-sm">
            {showRoom && <span className="font-bold">{targetLabel(r, true)}</span>}
            <span className="font-semibold">{dateTime(r.created_at)}</span>
            <span className="text-ink-faint">· {r.technician_name}</span>
          </div>
          {r.description && <p className="text-sm text-ink-soft truncate mt-0.5">{r.description}</p>}
          <div className="flex flex-wrap gap-1.5 mt-2">
            <span className="badge-success">{checked} vérifiés</span>
            {r.count_fixed > 0 && <span className="badge-brand">{r.count_fixed} corrigé{r.count_fixed > 1 ? 's' : ''}</span>}
            {r.count_todo > 0 && <span className="badge-danger">{r.count_todo} à réparer</span>}
            {r.photo_count > 0 && <span className="badge-neutral"><IconCamera size={11} /> {r.photo_count}</span>}
          </div>
        </div>
        <IconChevronRight size={18} className="text-ink-faint shrink-0" />
      </button>
    </li>
  );
}

