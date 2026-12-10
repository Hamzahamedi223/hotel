import { useMemo } from 'react';
import { insp, useInspSettings } from './api';
import { go } from './nav';
import { PageHeader, Stat, useLoad, Loading, ErrorBox, roomState, ago } from './ui';
import { ReportRow } from './RoomPage';

/** The chief's overview: coverage of the preventive plan, the backlog, and who did what this month. */
export default function FollowUpPage() {
  const settings = useInspSettings((s) => s.settings);
  const { data, error, reload } = useLoad(() => Promise.all([insp.rooms(), insp.stats(), insp.reports(15), insp.equipmentList()]));

  const view = useMemo(() => {
    if (!data) return null;
    const [rooms, , , equipment] = data;
    const states = rooms.map((r) => ({ r, s: roomState(r, settings.interval_days) }));
    const due = states
      .filter(({ s }) => s.key === 'never' || s.key === 'late')
      .sort((a, b) => (a.r.last_report_at ?? '').localeCompare(b.r.last_report_at ?? ''));
    const upToDate = rooms.filter((r) => r.last_report_at && Date.now() - new Date(r.last_report_at).getTime() <= settings.interval_days * 86400_000).length;
    const eqDue = equipment
      .map((e) => ({ e, s: roomState(e, e.interval_days, 'eq') }))
      .filter(({ s }) => s.key === 'never' || s.key === 'late')
      .sort((a, b) => (a.e.last_report_at ?? '').localeCompare(b.e.last_report_at ?? ''));
    return {
      eqDue,
      eqTotal: equipment.length,
      total: rooms.length,
      upToDate,
      due,
      openIssues: rooms.reduce((n, r) => n + r.open_issues, 0) + equipment.reduce((n, e) => n + e.open_issues, 0),
      urgent: rooms.reduce((n, r) => n + r.urgent_issues, 0) + equipment.reduce((n, e) => n + e.urgent_issues, 0),
    };
  }, [data, settings.interval_days]);

  if (error) return <ErrorBox message={error} retry={reload} />;
  if (!data || !view) return <Loading />;
  const [, stats, recent] = data;
  const month = new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

  return (
    <>
      <PageHeader title="Suivi de l’entretien préventif" subtitle={`${settings.hotel_name} · cycle de ${settings.interval_days} jours`} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mb-6">
        <Stat label="Chambres à jour" value={`${view.upToDate} / ${view.total}`} tone="text-emerald-600" hint={`${Math.round((view.upToDate / (view.total || 1)) * 100)} % du plan`} />
        <Stat label="À inspecter" value={view.due.length} tone={view.due.length ? 'text-orange-500' : 'text-ink'} hint="en retard ou jamais faites" />
        <Stat label="Points à réparer" value={view.openIssues} tone={view.openIssues ? 'text-amber-600' : 'text-ink'} hint={view.urgent ? `dont ${view.urgent} urgent(s)` : 'aucun urgent'} />
        <Stat label={`Rapports — ${month}`} value={stats.reports_this_month} hint={`${stats.rooms_this_month} chambres · ${stats.equipment_this_month} équip. · ${stats.resolved_this_month} réparations`} />
      </div>

      <div className="grid lg:grid-cols-2 gap-5 mb-6">
        <section className="card p-4">
          <h2 className="font-bold mb-3">Inspections par personne — {month}</h2>
          {stats.by_technician.length === 0 ? (
            <p className="text-sm text-ink-faint">Aucun rapport ce mois-ci.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-[11px] uppercase tracking-wide text-ink-faint">
                <tr><th className="text-left pb-2 font-semibold">Fait par</th><th className="text-right pb-2 font-semibold">Rapports</th><th className="text-right pb-2 font-semibold">Chambres / équip.</th></tr>
              </thead>
              <tbody>
                {stats.by_technician.map((t) => (
                  <tr key={t.full_name} className="border-t border-line">
                    <td className="py-2">{t.full_name}</td>
                    <td className="py-2 text-right font-semibold tabular-nums">{t.reports}</td>
                    <td className="py-2 text-right tabular-nums">{t.rooms}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card p-4">
          <div className="flex items-center mb-3">
            <h2 className="font-bold flex-1">Points à réparer par catégorie</h2>
            <button onClick={() => go('issues')} className="btn-ghost btn-xs">Voir la liste</button>
          </div>
          {stats.open_by_category.length === 0 ? (
            <p className="text-sm text-ink-faint">Rien en attente.</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {stats.open_by_category.map((c) => (
                  <tr key={c.category} className="border-t border-line first:border-0">
                    <td className="py-2">{c.category}</td>
                    <td className="py-2 text-right font-semibold tabular-nums">{c.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className="mb-6">
        <h2 className="font-bold mb-2">Chambres à inspecter <span className="text-ink-faint font-normal text-sm">({view.due.length})</span></h2>
        {view.due.length === 0 ? (
          <div className="card p-4 text-sm text-ink-soft">Toutes les chambres ont été inspectées dans les {settings.interval_days} derniers jours.</div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {view.due.map(({ r, s }) => (
              <button key={r.id} onClick={() => go(`room/${r.id}`)} className={`card border-2 px-3 py-2 text-left hover:shadow-panel ${s.tile}`}>
                <div className="font-bold">{r.room_number}</div>
                <div className="text-[11px] text-ink-faint">{r.last_report_at ? ago(r.last_report_at) : 'jamais'}</div>
              </button>
            ))}
          </div>
        )}
      </section>

      {view.eqTotal > 0 && (
        <section className="mb-6">
          <h2 className="font-bold mb-2">Équipements à contrôler <span className="text-ink-faint font-normal text-sm">({view.eqDue.length})</span></h2>
          {view.eqDue.length === 0 ? (
            <div className="card p-4 text-sm text-ink-soft">Tous les équipements sont à jour.</div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {view.eqDue.map(({ e, s }) => (
                <button key={e.id} onClick={() => go(`eq/${e.id}`)} className={`card border-2 px-3 py-2 text-left hover:shadow-panel ${s.tile}`}>
                  <div className="font-bold">{e.name}</div>
                  <div className="text-[11px] text-ink-faint">{e.area_name ?? 'Sans zone'} · {e.last_report_at ? ago(e.last_report_at) : 'jamais'}</div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      <section>
        <h2 className="font-bold mb-2">Derniers rapports</h2>
        {recent.length === 0 ? (
          <div className="card p-4 text-sm text-ink-soft">Aucun rapport pour l’instant.</div>
        ) : (
          <ol className="relative border-l-2 border-line ml-2 space-y-3">
            {recent.map((r) => <ReportRow key={r.id} r={r} showRoom />)}
          </ol>
        )}
      </section>
    </>
  );
}
