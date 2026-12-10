import { useEffect, useState } from 'react';
import type { ItemResult, InspPhoto, InspRoomSummary } from '../../../shared/inspections';
import { RESULT_LABELS } from '../../../shared/inspections';
import { IconChevronLeft, IconChevronRight, IconX, IconCamera, IconImage, IconTrash } from '../../components/icons';

/* ---------- dates ---------------------------------------------------------- */

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
}

export function daysSince(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? Math.floor((Date.now() - t) / 86400_000) : null;
}

export function ago(iso: string | null | undefined): string {
  const d = daysSince(iso);
  if (d == null) return 'jamais';
  if (d <= 0) return 'aujourd’hui';
  if (d === 1) return 'hier';
  if (d < 31) return `il y a ${d} j`;
  if (d < 365) return `il y a ${Math.round(d / 30)} mois`;
  return `il y a ${(d / 365).toFixed(1).replace('.0', '')} an(s)`;
}

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n > 1 ? many : one}`;

/** "Bâtiment A · Étage 2 · Section 11" */
export function roomPlace(r: { building_name?: string | null; floor?: string | null; room_type?: string | null; notes?: string | null }) {
  return [r.building_name, r.floor && `Étage ${r.floor}`, r.room_type, r.notes].filter(Boolean).join(' · ');
}

/* ---------- room state ----------------------------------------------------- */

export type RoomStateKey = 'urgent' | 'issues' | 'never' | 'late' | 'ok';

export interface RoomState {
  key: RoomStateKey;
  label: string;
  /** tile background + border */
  tile: string;
  badge: string;
  dot: string;
}

/** One state per room, worst first: urgent repairs, repairs, never inspected, inspection overdue, up to date. */
export function roomState(r: Pick<InspRoomSummary, 'urgent_issues' | 'open_issues' | 'last_report_at'>, intervalDays: number, kind: 'room' | 'eq' = 'room'): RoomState {
  if (r.urgent_issues > 0)
    return { key: 'urgent', label: `${r.open_issues} à réparer · urgent`, tile: 'border-red-500/50 bg-red-500/[0.07]', badge: 'badge-danger', dot: 'bg-red-500' };
  if (r.open_issues > 0)
    return { key: 'issues', label: `${r.open_issues} à réparer`, tile: 'border-amber-500/50 bg-amber-500/[0.07]', badge: 'badge-warn', dot: 'bg-amber-500' };
  const d = daysSince(r.last_report_at);
  if (d == null) return { key: 'never', label: kind === 'room' ? 'Jamais inspectée' : 'Jamais contrôlé', tile: 'border-line border-dashed', badge: 'badge-neutral', dot: 'bg-ink-faint' };
  if (d > intervalDays)
    return { key: 'late', label: kind === 'room' ? 'Inspection en retard' : 'Contrôle en retard', tile: 'border-orange-400/60', badge: 'badge-warn', dot: 'bg-orange-400' };
  return { key: 'ok', label: 'À jour', tile: 'border-emerald-500/40 bg-emerald-500/[0.05]', badge: 'badge-success', dot: 'bg-emerald-500' };
}

/* ---------- results -------------------------------------------------------- */

export const RESULT_TONE: Record<ItemResult, { badge: string; active: string }> = {
  ok: { badge: 'badge-success', active: 'bg-emerald-600 text-white border-emerald-600' },
  fixed: { badge: 'badge-brand', active: 'bg-brand-600 text-white border-brand-600' },
  todo: { badge: 'badge-danger', active: 'bg-red-600 text-white border-red-600' },
  na: { badge: 'badge-neutral', active: 'bg-ink-soft text-surface border-ink-soft' },
};

export function ResultBadge({ result }: { result: ItemResult }) {
  return <span className={RESULT_TONE[result].badge}>{RESULT_LABELS[result]}</span>;
}

/* ---------- photos --------------------------------------------------------- */

function pickFiles(camera: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (camera) input.capture = 'environment';
    else input.multiple = true;
    input.onchange = () => resolve(Array.from(input.files ?? []));
    // a cancelled picker never fires change; the promise is simply dropped
    input.click();
  });
}

/** A phone photo shrunk to ≤1600 px JPEG, as a data URL. */
async function resize(file: File, max = 1600): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Photo illisible.'));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function Lightbox({ photos, index, onClose }: { photos: string[]; index: number; onClose: () => void }) {
  const [i, setI] = useState(index);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setI((v) => (v + 1) % photos.length);
      if (e.key === 'ArrowLeft') setI((v) => (v - 1 + photos.length) % photos.length);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [photos.length, onClose]);

  return (
    <div className="fixed inset-0 z-[80] bg-black/90 flex items-center justify-center no-print" onClick={onClose}>
      <img src={photos[i]} alt="" className="max-w-[96vw] max-h-[88dvh] object-contain rounded-lg" onClick={(e) => e.stopPropagation()} />
      <button className="absolute top-4 right-4 text-white/80 hover:text-white p-2" aria-label="Fermer"><IconX size={28} /></button>
      {photos.length > 1 && (
        <>
          <button onClick={(e) => { e.stopPropagation(); setI((i - 1 + photos.length) % photos.length); }} className="absolute left-2 top-1/2 -translate-y-1/2 text-white/80 p-3" aria-label="Précédente"><IconChevronLeft size={32} /></button>
          <button onClick={(e) => { e.stopPropagation(); setI((i + 1) % photos.length); }} className="absolute right-2 top-1/2 -translate-y-1/2 text-white/80 p-3" aria-label="Suivante"><IconChevronRight size={32} /></button>
          <div className="absolute bottom-5 text-white/70 text-sm">{i + 1} / {photos.length}</div>
        </>
      )}
    </div>
  );
}

/** Thumbnails of saved photos; a tap opens them full screen. */
export function PhotoStrip({ photos, size = 'h-20 w-20' }: { photos: InspPhoto[]; size?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!photos.length) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {photos.map((p, i) => (
          <button key={p.id} onClick={() => setOpen(i)} className={`${size} rounded-lg overflow-hidden border border-line bg-surface-alt shrink-0`}>
            <img src={p.url} alt="" loading="lazy" className="w-full h-full object-cover" />
          </button>
        ))}
      </div>
      {open != null && <Lightbox photos={photos.map((p) => p.url)} index={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Photos being added to a new report (data URLs), with camera / gallery buttons. */
export function PhotoPicker({
  photos,
  onChange,
  max,
  onError,
  compact,
}: {
  photos: string[];
  onChange: (p: string[]) => void;
  max: number;
  onError: (m: string) => void;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  async function add(camera: boolean) {
    setBusy(true);
    try {
      const added = await Promise.all((await pickFiles(camera)).map((f) => resize(f)));
      if (photos.length + added.length > max) onError(`${max} photos maximum ici.`);
      onChange([...photos, ...added].slice(0, max));
    } catch (e: any) {
      onError(e.message ?? 'Photo illisible.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {photos.map((src, i) => (
        <div key={i} className={`relative ${compact ? 'h-16 w-16' : 'h-20 w-20'} rounded-lg overflow-hidden border border-line`}>
          <img src={src} alt="" className="w-full h-full object-cover" />
          <button
            type="button"
            onClick={() => onChange(photos.filter((_, j) => j !== i))}
            className="absolute top-0.5 right-0.5 bg-black/60 text-white rounded-md p-1"
            aria-label="Retirer la photo"
          >
            <IconTrash size={13} />
          </button>
        </div>
      ))}
      {photos.length < max && (
        <>
          <button type="button" disabled={busy} onClick={() => add(true)} className="btn-secondary btn-sm">
            <IconCamera size={16} /> Photo
          </button>
          <button type="button" disabled={busy} onClick={() => add(false)} className="btn-ghost btn-sm" title="Choisir dans la galerie">
            <IconImage size={16} /> <span className={compact ? 'sr-only' : ''}>Galerie</span>
          </button>
        </>
      )}
    </div>
  );
}

/* ---------- layout bits ---------------------------------------------------- */

export function PageHeader({ title, subtitle, back, actions }: { title: React.ReactNode; subtitle?: React.ReactNode; back?: () => void; actions?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 mb-4">
      {back && (
        <button onClick={back} className="btn-ghost btn-sm !px-2.5 no-print mt-0.5" aria-label="Retour">
          <IconChevronLeft size={20} />
        </button>
      )}
      <div className="flex-1 min-w-0">
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        {subtitle && <div className="text-sm text-ink-soft mt-0.5">{subtitle}</div>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0 no-print">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, tone = 'text-ink', hint }: { label: string; value: React.ReactNode; tone?: string; hint?: string }) {
  return (
    <div className="card p-4">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${tone}`}>{value}</div>
      {hint && <div className="text-xs text-ink-faint mt-0.5">{hint}</div>}
    </div>
  );
}

export function Loading() {
  return (
    <div className="space-y-3">
      <div className="skeleton h-8 w-48" />
      <div className="skeleton h-24 w-full" />
      <div className="skeleton h-24 w-full" />
    </div>
  );
}

export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="card p-6 text-center">
      <p className="text-red-600 dark:text-red-400 mb-3">{message}</p>
      {retry && <button onClick={retry} className="btn-secondary btn-sm">Réessayer</button>}
    </div>
  );
}

/** Loads data once (and again when deps change). */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    setError(null);
    fn()
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { data, error, reload: () => setN((v) => v + 1) };
}
