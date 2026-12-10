import { useState } from 'react';
import { insp, useInspSettings } from './api';
import { go, type Notify } from './nav';
import type { ReportItem } from '../../../shared/inspections';
import { targetLabel, targetPath } from '../../../shared/inspections';
import Modal from '../../components/Modal';
import { PageHeader, PhotoStrip, ResultBadge, useLoad, Loading, ErrorBox, dateTime } from './ui';
import { IconPrinter, IconTrash, IconAlertTriangle, IconWrench, IconCheckCircle } from '../../components/icons';

/** A saved report, read-only: what was checked, what was found, what was fixed, what remains. Printable. */
export default function ReportPage({ reportId, notify }: { reportId: number; notify: Notify }) {
  const settings = useInspSettings((s) => s.settings);
  const { data: r, error, reload } = useLoad(() => insp.report(reportId), [reportId]);
  const [deleting, setDeleting] = useState(false);

  if (error) return <ErrorBox message={error} retry={reload} />;
  if (!r) return <Loading />;

  const todo = r.items.filter((i) => i.result === 'todo');
  const fixed = r.items.filter((i) => i.result === 'fixed');
  const byCategory = new Map<string, ReportItem[]>();
  for (const i of r.items) {
    if (!byCategory.has(i.category)) byCategory.set(i.category, []);
    byCategory.get(i.category)!.push(i);
  }

  async function remove() {
    try {
      await insp.remove(reportId);
      notify('Rapport supprimé.', 'info');
      go(targetPath(r!));
    } catch (e: any) {
      notify(e.message, 'error');
    }
  }

  return (
    <>
      <div className="hidden print:block mb-4 text-sm">
        <b>{settings.hotel_name}</b> — {r.room_id != null ? 'Entretien préventif des chambres' : 'Entretien préventif des équipements'}
      </div>
      <PageHeader
        back={() => go(targetPath(r))}
        title={`Rapport n° ${r.id} — ${targetLabel(r)}`}
        subtitle={
          <>
            {dateTime(r.created_at)} · {r.technician_name}
            {(r.building_name || r.floor) && ` · ${[r.building_name, r.floor && `Étage ${r.floor}`].filter(Boolean).join(', ')}`}
          </>
        }
        actions={
          <>
            <button onClick={() => window.print()} className="btn-secondary btn-sm"><IconPrinter size={16} /> <span className="hidden sm:inline">Imprimer</span></button>
            <button onClick={() => setDeleting(true)} className="btn-danger-soft btn-sm" title="Supprimer ce rapport"><IconTrash size={16} /></button>
          </>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-5">
        <Count label="Conformes" n={r.count_ok} tone="text-emerald-600" />
        <Count label="Corrigés sur place" n={r.count_fixed} tone="text-brand-600" />
        <Count label="À réparer" n={r.count_todo} tone="text-red-600" />
        <Count label="Sans objet" n={r.count_na} tone="text-ink-soft" />
      </div>

      {(r.description || r.photos.length > 0) && (
        <section className="card p-4 mb-5">
          <h2 className="label">Observations générales</h2>
          {r.description && <p className="whitespace-pre-line text-sm mb-3">{r.description}</p>}
          <PhotoStrip photos={r.photos} size="h-24 w-24 sm:h-28 sm:w-28" />
        </section>
      )}

      {todo.length > 0 && (
        <Findings title="Défauts relevés (à réparer)" icon={<IconAlertTriangle size={18} className="text-red-600" />} items={todo} />
      )}
      {fixed.length > 0 && (
        <Findings title="Corrigé pendant l’inspection" icon={<IconWrench size={18} className="text-brand-600" />} items={fixed} />
      )}

      <section className="mb-5">
        <h2 className="font-bold mb-2 flex items-center gap-2"><IconCheckCircle size={18} className="text-emerald-600" /> Points vérifiés</h2>
        <div className="card overflow-hidden">
          {[...byCategory.entries()].map(([category, items]) => (
            <div key={category} className="border-b border-line last:border-0">
              <div className="px-4 py-2 bg-surface-alt text-xs font-semibold uppercase tracking-wide text-ink-soft">{category}</div>
              {items.map((i) => (
                <div key={i.id} className="px-4 py-2 flex items-center gap-3 border-t border-line first:border-0 text-sm">
                  <span className="flex-1">{i.label}</span>
                  <ResultBadge result={i.result} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>

      <div className="hidden print:flex justify-between mt-14 text-xs text-ink-soft">
        <div className="w-[45%] border-t border-ink pt-1.5">Inspecté par : {r.technician_name}</div>
        <div className="w-[45%] border-t border-ink pt-1.5">Visa de la direction</div>
      </div>

      {deleting && (
        <Modal
          title={`Supprimer le rapport n° ${r.id} ?`}
          subtitle="À utiliser seulement pour un rapport fait par erreur."
          onClose={() => setDeleting(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleting(false)} className="btn-secondary btn-md">Annuler</button>
              <button onClick={remove} className="btn-danger btn-md"><IconTrash size={16} /> Supprimer</button>
            </div>
          }
        >
          <p className="text-sm text-ink-soft">
            Le rapport, ses photos et ses points à réparer disparaîtront de l’historique — {targetLabel(r)}.
            Les points d’anciens rapports que celui-ci avait clôturés redeviennent « à réparer ».
          </p>
        </Modal>
      )}
    </>
  );
}

function Count({ label, n, tone }: { label: string; n: number; tone: string }) {
  return (
    <div className="card p-3.5">
      <div className={`text-2xl font-bold ${tone}`}>{n}</div>
      <div className="text-xs text-ink-soft">{label}</div>
    </div>
  );
}

function Findings({ title, icon, items }: { title: string; icon: React.ReactNode; items: ReportItem[] }) {
  return (
    <section className="mb-5">
      <h2 className="font-bold mb-2 flex items-center gap-2">{icon} {title}</h2>
      <div className="space-y-2.5">
        {items.map((i) => (
          <div key={i.id} className="card p-3.5">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span className="badge-neutral">{i.category}</span>
              {!!i.urgent && <span className="badge-danger">Urgent</span>}
              {i.result === 'todo' && (i.resolved_at
                ? <span className="badge-success">Réparé depuis</span>
                : <span className="badge-warn">Toujours ouvert</span>)}
            </div>
            <div className="font-semibold">{i.label}</div>
            {i.note && <p className="text-sm text-ink-soft whitespace-pre-line mt-0.5">{i.note}</p>}
            {i.result === 'todo' && i.resolved_at && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">
                ✓ {i.resolved_note} — {i.resolved_by_name ?? '—'}, {dateTime(i.resolved_at)}
                {i.resolved_by_report_id && (
                  <> · <button onClick={() => go(`report/${i.resolved_by_report_id}`)} className="underline">voir le rapport</button></>
                )}
              </p>
            )}
            {i.photos.length > 0 && <div className="mt-2.5"><PhotoStrip photos={i.photos} /></div>}
          </div>
        ))}
      </div>
    </section>
  );
}
