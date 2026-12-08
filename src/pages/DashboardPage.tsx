import { useEffect, useState } from 'react';
import { dateOnly } from '../lib/format';
import { PANNE_STATUS_LABELS, PANNE_CATEGORY_LABELS, ROLE_LABELS } from '../../shared/types';
import type { PanneCategory, UserRole } from '../../shared/types';
import type { View } from '../components/Drawer';
import { PanneStatusBadge, PannePriorityBadge } from '../components/badges';
import {
  IconClipboardList,
  IconArrowRight,
  IconClock,
  IconAlertTriangle,
  IconWrench,
  IconBuilding,
  IconCalendar,
  IconRefresh,
  IconChevronRight,
} from '../components/icons';
import { useLiveTick } from '../lib/live';
import { useSimpleMode } from '../lib/mode';
import { useTicketFilters } from '../store/ticketFilters';
import type { TicketFilters } from '../store/ticketFilters';

/** Today as YYYY-MM-DD (local), the same shape the ticket filters use. */
function todayYmd() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 0.75 → "45 min", 5.2 → "5,2 h", 70 → "2,9 j" */
function duration(hours: number | null | undefined) {
  if (hours == null || !isFinite(hours)) return '—';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${hours.toFixed(1).replace('.', ',')} h`;
  return `${(hours / 24).toFixed(1).replace('.', ',')} j`;
}

export default function DashboardPage({ onNavigate }: { onNavigate: (v: View) => void }) {
  const tick = useLiveTick();
  const simple = useSimpleMode();
  const resetFilters = useTicketFilters((s) => s.reset);
  const [data, setData] = useState<any>(null);

  const load = () => window.api.dashboard.summary().then(setData);
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  /** Opens the ticket list with exactly these filters. */
  const openTickets = (patch: Partial<TicketFilters>) => {
    resetFilters(patch);
    onNavigate('pannes');
  };

  if (!data) return <div className="p-6 text-sm text-ink-faint">Chargement…</div>;

  const sm: Record<string, number> = data.statusMap;
  const statusOrder = ['open', 'assigned', 'diagnosis', 'waiting_parts', 'in_repair', 'testing', 'need_info', 'escalated', 'resolved', 'closed'];
  const today = todayYmd();

  return (
    <div className="h-full p-4 md:p-6 overflow-y-auto scrollbar-thin">
      <div className="flex items-center justify-between flex-wrap gap-2 mb-5">
        <h1 className="hidden md:block text-xl font-bold">Tableau de bord</h1>
        <div className="flex gap-2">
          <button onClick={load} className="btn-ghost btn-sm">
            <IconRefresh size={15} /> Actualiser
          </button>
          <button onClick={() => onNavigate('pannes')} className="btn-primary btn-sm">
            <IconClipboardList size={15} /> Livre de panne
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-5">
        <Kpi icon={IconClipboardList} label="Ouverts" value={String(data.openCount)} onClick={() => openTickets({ scope: 'open' })} />
        <Kpi
          icon={IconAlertTriangle}
          label="Critiques"
          value={String(data.criticalOpen)}
          tone={data.criticalOpen > 0 ? 'danger' : undefined}
          onClick={() => openTickets({ scope: 'open', priority: 'critical' })}
        />
        <Kpi
          icon={IconAlertTriangle}
          label="Élevés"
          value={String(data.highOpen)}
          tone={data.highOpen > 0 ? 'warn' : undefined}
          onClick={() => openTickets({ scope: 'open', priority: 'high' })}
        />
        <Kpi
          icon={IconWrench}
          label="Sans technicien"
          value={String(data.unassignedOpen)}
          tone={data.unassignedOpen > 0 ? 'warn' : undefined}
          onClick={() => openTickets({ scope: 'open', unassigned: true })}
        />
        <Kpi icon={IconWrench} label="En cours" value={String(data.inProgress)} />
        <Kpi icon={IconClock} label="Ouverts depuis +48 h" value={String(data.staleOpen)} tone={data.staleOpen > 0 ? 'warn' : undefined} />
        <Kpi
          icon={IconClock}
          label="Résolus aujourd'hui"
          value={String(data.resolvedToday)}
          onClick={() => openTickets({ scope: '', dateField: 'resolved', dateFrom: today, dateTo: today })}
        />
        <Kpi icon={IconClock} label="Résolus (30 j)" value={String(data.resolved30)} />
        <Kpi icon={IconClock} label="Délai moyen (30 j)" value={duration(data.avgResolutionHours30)} />
        <Kpi icon={IconBuilding} label="Chambres HS" value={String(data.roomsOutOfService)} tone={data.roomsOutOfService > 0 ? 'warn' : undefined} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="card p-4 lg:col-span-2">
          <TrendChart trend={data.trend} />
        </section>

        <section className="card p-4">
          <h2 className="font-bold text-sm mb-3">Répartition des tickets</h2>
          <div className="space-y-1.5">
            {statusOrder
              .filter((s) => (sm[s] ?? 0) > 0)
              .map((s) => (
                <div key={s} className="flex items-center justify-between text-sm py-1">
                  <span className="text-ink-soft">{PANNE_STATUS_LABELS[s as keyof typeof PANNE_STATUS_LABELS]}</span>
                  <span className="font-bold tabular-nums">{sm[s]}</span>
                </div>
              ))}
            {statusOrder.every((s) => !(sm[s] ?? 0)) && <p className="text-sm text-ink-faint">Aucun ticket.</p>}
          </div>
        </section>

        <section className="card p-4 lg:col-span-2">
          <h2 className="font-bold text-sm mb-1 flex items-center gap-2">
            <IconWrench size={15} className="text-brand-600" /> Techniciens
          </h2>
          <p className="text-xs text-ink-faint mb-3">Tickets en cours, réparés sur 30 jours et délai moyen. Cliquez sur un nom pour voir ses tickets.</p>
          {data.byTechnician.length === 0 ? (
            <p className="text-sm text-ink-faint">Aucun ticket assigné pour l'instant.</p>
          ) : (
            <div className="overflow-x-auto -mx-1">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[11px] uppercase text-ink-faint text-left">
                    <th className="font-semibold px-1 pb-2">Nom</th>
                    <th className="font-semibold px-1 pb-2 text-right">En cours</th>
                    <th className="font-semibold px-1 pb-2 text-right">Réparés (30 j)</th>
                    <th className="font-semibold px-1 pb-2 text-right">Délai moyen</th>
                    <th className="w-6" />
                  </tr>
                </thead>
                <tbody>
                  {data.byTechnician.map((t: any) => (
                    <tr
                      key={t.id}
                      onClick={() => openTickets({ scope: '', fixedBy: String(t.id) })}
                      className="border-t border-line cursor-pointer hover:bg-surface-alt"
                    >
                      <td className="px-1 py-2">
                        <span className="font-semibold">{t.full_name}</span>
                        <span className="text-xs text-ink-faint"> · {ROLE_LABELS[t.role as UserRole] ?? t.role}</span>
                      </td>
                      <td className="px-1 py-2 text-right font-bold tabular-nums">{t.open_count}</td>
                      <td className="px-1 py-2 text-right tabular-nums">{t.resolved_30}</td>
                      <td className="px-1 py-2 text-right tabular-nums text-ink-soft">{duration(t.avg_hours)}</td>
                      <td className="px-1 py-2 text-ink-faint"><IconChevronRight size={14} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card p-4">
          <h2 className="font-bold text-sm mb-3">Ouverts par catégorie</h2>
          <CategoryBars rows={data.openByCategory} />
        </section>

        <section className="card p-4 lg:col-span-2">
          <h2 className="font-bold text-sm mb-3 flex items-center gap-2">
            <IconArrowRight size={15} className="text-brand-600" /> Tickets prioritaires ({data.recentTickets.length})
          </h2>
          {data.recentTickets.length === 0 && <p className="text-sm text-ink-faint">Aucun ticket ouvert.</p>}
          {data.recentTickets.map((r: any) => (
            <div key={r.id} className="flex items-center gap-2 py-1.5 border-b border-line last:border-0 text-sm">
              <PannePriorityBadge priority={r.priority} />
              <span className="flex-1 min-w-0 truncate">{r.title}</span>
              <span className="text-xs text-ink-soft">{r.room_number ? `Ch. ${r.room_number}` : r.area_name || r.building_name || '—'}</span>
              <PanneStatusBadge status={r.status} />
            </div>
          ))}
        </section>

        <section className={`card p-4 ${simple ? 'lg:col-span-1' : ''}`}>
          <h2 className="font-bold text-sm mb-3 flex items-center gap-2 text-red-700 dark:text-red-400">
            <IconAlertTriangle size={15} /> Pannes récurrentes (90 j)
          </h2>
          {data.recurring.length === 0 && <p className="text-sm text-ink-faint">Aucune chambre en panne répétée.</p>}
          {data.recurring.map((r: any) => (
            <div key={r.room_id} className="flex items-center gap-2 py-1.5 border-b border-line last:border-0 text-sm">
              <span className="font-mono text-xs">Chambre {r.room_number}</span>
              <span className="flex-1" />
              <span className="font-bold tabular-nums">{r.c} pannes</span>
            </div>
          ))}
        </section>

        {!simple && (
          <section className="card p-4 lg:col-span-3">
            <h2 className="font-bold text-sm mb-3 flex items-center gap-2 text-amber-700 dark:text-amber-400">
              <IconCalendar size={15} /> Maintenance à venir ({data.dueSoonMaintenance.length})
            </h2>
            {data.dueSoonMaintenance.length === 0 && <p className="text-sm text-ink-faint">Rien de prévu.</p>}
            {data.dueSoonMaintenance.map((m: any) => (
              <div key={m.id} className="flex items-center gap-2 py-1.5 border-b border-line last:border-0 text-sm">
                <span className={`badge-dot ${m.next_due_date < new Date().toISOString().slice(0, 10) ? 'bg-red-500' : 'bg-amber-500'}`} />
                <span className="flex-1 min-w-0 truncate">{m.title}</span>
                <span className="text-xs text-ink-faint">{dateOnly(m.next_due_date)}</span>
              </div>
            ))}
            {data.overdueMaintenance > 0 && (
              <p className="text-xs text-red-600 dark:text-red-400 mt-2">{data.overdueMaintenance} échéance(s) en retard.</p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

/* Series colours: categorical slots 1 and 2 of the validated palette, stepped for each theme. */
const CREATED_BG = 'bg-[#257de0] dark:bg-[#338ced]';
const RESOLVED_BG = 'bg-[#f47230] dark:bg-[#e76624]';

/** "2026-12-08" → "08/12" */
function dayLabel(d: string) {
  return `${d.slice(8, 10)}/${d.slice(5, 7)}`;
}

/** Tickets reported vs resolved per day over the last 14 days: grouped bars, hover for the day's figures. */
function TrendChart({ trend }: { trend: { day: string; created: number; resolved: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...trend.map((t) => Math.max(t.created, t.resolved)));
  const totalCreated = trend.reduce((s, t) => s + t.created, 0);
  const totalResolved = trend.reduce((s, t) => s + t.resolved, 0);
  const h = (n: number) => `${(n / max) * 100}%`;

  return (
    <div>
      <div className="flex items-start justify-between flex-wrap gap-2 mb-3">
        <h2 className="font-bold text-sm">Signalés et résolus — 14 derniers jours</h2>
        <div className="flex items-center gap-4 text-xs text-ink-soft">
          <span className="inline-flex items-center gap-1.5">
            <span className={`w-2.5 h-2.5 rounded-sm ${CREATED_BG}`} /> Signalés <b className="text-ink tabular-nums">{totalCreated}</b>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className={`w-2.5 h-2.5 rounded-sm ${RESOLVED_BG}`} /> Résolus <b className="text-ink tabular-nums">{totalResolved}</b>
          </span>
        </div>
      </div>

      <div className="relative" aria-hidden="true">
        <div className="absolute left-0 top-0 text-[10px] text-ink-faint tabular-nums">{max}</div>
        <div className="h-36 flex items-end border-b border-line pl-5" onMouseLeave={() => setHover(null)}>
          {trend.map((t, i) => (
            <div
              key={t.day}
              className={`relative flex-1 h-full flex items-end justify-center gap-[2px] px-[3px] rounded-t ${hover === i ? 'bg-surface-alt' : ''}`}
              onMouseEnter={() => setHover(i)}
              onClick={() => setHover(hover === i ? null : i)}
            >
              <div className={`w-full max-w-[12px] rounded-t ${CREATED_BG}`} style={{ height: h(t.created), minHeight: t.created ? 2 : 0 }} />
              <div className={`w-full max-w-[12px] rounded-t ${RESOLVED_BG}`} style={{ height: h(t.resolved), minHeight: t.resolved ? 2 : 0 }} />
              {hover === i && (
                <div
                  className={`absolute bottom-full mb-1 z-10 card shadow-float px-2.5 py-1.5 text-xs whitespace-nowrap pointer-events-none ${
                    i < 3 ? 'left-0' : i > trend.length - 4 ? 'right-0' : 'left-1/2 -translate-x-1/2'
                  }`}
                >
                  <div className="font-semibold mb-0.5">{dateOnly(t.day)}</div>
                  <div className="flex items-center gap-1.5 text-ink-soft">
                    <span className={`w-2 h-2 rounded-sm ${CREATED_BG}`} /> Signalés <b className="text-ink tabular-nums ml-auto pl-3">{t.created}</b>
                  </div>
                  <div className="flex items-center gap-1.5 text-ink-soft">
                    <span className={`w-2 h-2 rounded-sm ${RESOLVED_BG}`} /> Résolus <b className="text-ink tabular-nums ml-auto pl-3">{t.resolved}</b>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="flex pl-5 mt-1">
          {trend.map((t, i) => (
            <div key={t.day} className="flex-1 text-center text-[10px] text-ink-faint tabular-nums">
              {i === trend.length - 1 ? 'Auj.' : i % 2 === 1 ? '' : dayLabel(t.day)}
            </div>
          ))}
        </div>
      </div>

      {/* the same figures as a table, for screen readers */}
      <table className="sr-only">
        <caption>Tickets signalés et résolus par jour, 14 derniers jours</caption>
        <thead>
          <tr><th>Jour</th><th>Signalés</th><th>Résolus</th></tr>
        </thead>
        <tbody>
          {trend.map((t) => (
            <tr key={t.day}><td>{dateOnly(t.day)}</td><td>{t.created}</td><td>{t.resolved}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Open tickets per category: one horizontal bar each, label and count in text colours. */
function CategoryBars({ rows }: { rows: { category: string; c: number }[] }) {
  if (rows.length === 0) return <p className="text-sm text-ink-faint">Aucun ticket ouvert.</p>;
  const max = Math.max(...rows.map((r) => r.c));
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.category} className="text-sm">
          <div className="flex justify-between mb-0.5">
            <span className="text-ink-soft truncate">{PANNE_CATEGORY_LABELS[r.category as PanneCategory] ?? r.category}</span>
            <span className="font-bold tabular-nums">{r.c}</span>
          </div>
          <div className="h-2 rounded bg-surface-alt">
            <div className={`h-2 rounded ${CREATED_BG}`} style={{ width: `${(r.c / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  tone,
  onClick,
}: {
  icon: (p: any) => JSX.Element;
  label: string;
  value: string;
  tone?: 'warn' | 'danger';
  /** makes the tile a shortcut to the matching tickets */
  onClick?: () => void;
}) {
  const toneClass = tone === 'warn' ? 'text-amber-600 dark:text-amber-400' : tone === 'danger' ? 'text-red-600 dark:text-red-400' : 'text-ink';
  const body = (
    <>
      <div className="flex items-center gap-1.5 text-ink-faint mb-1.5">
        <Icon size={13} />
        <span className="text-[11px] font-semibold uppercase tracking-wide truncate">{label}</span>
        {onClick && <IconChevronRight size={12} className="ml-auto shrink-0" />}
      </div>
      <div className={`text-lg font-extrabold tabular-nums truncate ${toneClass}`}>{value}</div>
    </>
  );
  return onClick ? (
    <button onClick={onClick} className="card p-4 text-left hover:border-brand-600/50 hover:bg-surface-alt transition-colors" title="Voir ces tickets">
      {body}
    </button>
  ) : (
    <div className="card p-4">{body}</div>
  );
}
