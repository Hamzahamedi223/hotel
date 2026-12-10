import { insp } from './api';
import { go, type Notify } from './nav';
import IssueCard from './IssueCard';
import { ReportRow } from './RoomPage';
import { PageHeader, useLoad, Loading, ErrorBox, roomState, ago, plural } from './ui';
import { IconPlus, IconCheckCircle, IconEdit } from '../../components/icons';
import { EQUIPMENT_CATEGORY_LABELS } from '../../../shared/types';

/** One piece of equipment: what still needs fixing, the button to start a check, and every report made for it. */
export default function EquipmentPage({ equipmentId, notify }: { equipmentId: number; notify: Notify }) {
  const { data, error, reload } = useLoad(() => insp.equipment(equipmentId), [equipmentId]);

  if (error) return <ErrorBox message={error} retry={reload} />;
  if (!data) return <Loading />;
  const { equipment: e, reports, issues } = data;
  const state = roomState(
    { last_report_at: reports[0]?.created_at ?? null, open_issues: issues.length, urgent_issues: issues.filter((i) => i.urgent).length },
    e.interval_days,
    'eq'
  );
  const details = [
    (EQUIPMENT_CATEGORY_LABELS as Record<string, string>)[e.category],
    [e.brand, e.model].filter(Boolean).join(' '),
    e.serial_number && `N° série ${e.serial_number}`,
  ].filter(Boolean).join(' · ');

  return (
    <>
      <PageHeader
        back={() => go('equipment')}
        title={e.name}
        subtitle={[e.code, e.building_name, e.area_name].filter(Boolean).join(' · ')}
        actions={
          <button onClick={() => go(`settings/equipment/${e.id}`)} className="btn-ghost btn-sm" title="Modifier l’équipement">
            <IconEdit size={16} /> <span className="hidden sm:inline">Modifier</span>
          </button>
        }
      />
      {(details || e.notes) && (
        <p className="text-sm text-ink-soft -mt-2 mb-4">{[details, e.notes].filter(Boolean).join(' — ')}</p>
      )}

      <div className="grid sm:grid-cols-3 gap-2.5 mb-5">
        <div className="card p-3.5">
          <div className="label !mb-1">État</div>
          <span className={state.badge}>{state.label}</span>
        </div>
        <div className="card p-3.5">
          <div className="label !mb-1">Dernier contrôle</div>
          <div className="text-sm font-semibold">{reports[0] ? ago(reports[0].created_at) : 'Jamais'}</div>
          {reports[0] && <div className="text-xs text-ink-faint">{reports[0].technician_name}</div>}
        </div>
        <div className="card p-3.5">
          <div className="label !mb-1">Liste de contrôle</div>
          <div className="text-sm font-semibold">{e.template_name}</div>
          <div className="text-xs text-ink-faint">tous les {e.interval_days} jours · {plural(reports.length, 'rapport')}</div>
        </div>
      </div>

      <button
        onClick={() => go(`eq/${e.id}/new`)}
        className="w-full rounded-2xl bg-brand-600 hover:bg-brand-700 active:bg-brand-800 text-white py-5 flex items-center justify-center gap-3 shadow-float mb-6 no-print"
      >
        <IconPlus size={28} />
        <span className="text-lg font-extrabold">Nouveau rapport de contrôle</span>
      </button>

      <section className="mb-7">
        <h2 className="font-bold mb-2 flex items-center gap-2">
          Reste à réparer {issues.length > 0 && <span className="badge-warn">{issues.length}</span>}
        </h2>
        {issues.length === 0 ? (
          <div className="card p-4 text-sm text-ink-soft flex items-center gap-2">
            <IconCheckCircle size={18} className="text-emerald-600" /> Rien en attente sur cet équipement.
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
          <div className="card p-4 text-sm text-ink-soft">Aucun rapport pour cet équipement.</div>
        ) : (
          <ol className="relative border-l-2 border-line ml-2 space-y-3">
            {reports.map((r) => <ReportRow key={r.id} r={r} />)}
          </ol>
        )}
      </section>
    </>
  );
}
