import { useEffect, useMemo, useRef, useState } from 'react';
import { insp } from './api';
import { go, type Notify } from './nav';
import type { ChecklistItem, ItemResult } from '../../../shared/inspections';
import { RESULT_LABELS } from '../../../shared/inspections';
import Modal from '../../components/Modal';
import { PageHeader, PhotoPicker, Loading, ErrorBox, RESULT_TONE, plural } from './ui';
import { IconCheck, IconPlus, IconTrash, IconAlertTriangle, IconWrench, IconCheckCircle } from '../../components/icons';

/**
 * The technician's form, made for a phone held in one hand:
 * every checklist point gets one tap (Conforme / Corrigé / À réparer / N/A);
 * a defect opens a note and photo field. The draft is kept on the phone until it is sent.
 */

interface Row {
  key: string;
  category: string;
  label: string;
  result: ItemResult | null;
  note: string;
  urgent: boolean;
  photos: string[];
  custom?: boolean;
}

interface Draft {
  rows: Row[];
  description: string;
  photos: string[];
}

/** A report is about a room or a followed piece of equipment. */
export interface FormTarget {
  kind: 'room' | 'eq';
  id: number;
}

const draftKey = (t: FormTarget) => (t.kind === 'room' ? `cph.insp-draft-${t.id}` : `cph.insp-draft-eq-${t.id}`);

/** The page's name and the points to check: the rooms' checklist, or the equipment's checklist model. */
async function loadTarget(t: FormTarget): Promise<{ label: string; back: string; checklist: ChecklistItem[] }> {
  if (t.kind === 'room') {
    const [r, checklist] = await Promise.all([insp.room(t.id), insp.checklist()]);
    return { label: `Chambre ${r.room.room_number}`, back: `room/${t.id}`, checklist };
  }
  const [e, checklist] = await Promise.all([insp.equipment(t.id), insp.equipmentChecklist(t.id)]);
  return { label: e.equipment.name, back: `eq/${t.id}`, checklist };
}

function saveDraft(key: string, d: Draft) {
  try {
    localStorage.setItem(key, JSON.stringify(d));
  } catch {
    // photos too big for local storage: keep the answers at least
    try {
      localStorage.setItem(key, JSON.stringify({ ...d, photos: [], rows: d.rows.map((r) => ({ ...r, photos: [] })) }));
    } catch {
      /* storage full or private mode */
    }
  }
}

function loadDraft(key: string): Draft | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

const fromChecklist = (items: ChecklistItem[]): Row[] =>
  items.map((i) => ({ key: `c${i.id}`, category: i.category, label: i.label, result: null, note: '', urgent: false, photos: [] }));

const RESULT_ORDER: ItemResult[] = ['ok', 'fixed', 'todo', 'na'];

export default function ReportFormPage({ target, notify }: { target: FormTarget; notify: Notify }) {
  const key = draftKey(target);
  const [room, setRoom] = useState<{ label: string; back: string } | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  /** photos sent so far / to send, while saving */
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    loaded.current = false;
    loadTarget(target)
      .then(({ label, back, checklist }) => {
        setRoom({ label, back });
        const d = loadDraft(key);
        if (d && d.rows?.length) {
          setRows(d.rows);
          setDescription(d.description ?? '');
          setPhotos(d.photos ?? []);
          setRestored(true);
        } else setRows(fromChecklist(checklist));
        loaded.current = true;
      })
      .catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // keep the draft on the phone (a call, a locked screen or a lost connection loses nothing)
  useEffect(() => {
    if (loaded.current && rows) saveDraft(key, { rows, description, photos });
  }, [rows, description, photos, key]);

  const categories = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const r of rows ?? []) {
      if (!map.has(r.category)) map.set(r.category, []);
      map.get(r.category)!.push(r);
    }
    return [...map.entries()];
  }, [rows]);

  if (error) return <ErrorBox message={error} />;
  if (!rows || !room) return <Loading />;

  const answered = rows.filter((r) => r.result).length;
  const counts = Object.fromEntries(RESULT_ORDER.map((k) => [k, rows.filter((r) => r.result === k).length])) as Record<ItemResult, number>;

  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs!.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const setRest = (category?: string) =>
    setRows((rs) => rs!.map((r) => (!r.result && (!category || r.category === category) ? { ...r, result: 'ok' } : r)));

  function validate(): boolean {
    const missing = rows!.find((r) => !r.result);
    const noNote = rows!.find((r) => r.result === 'todo' && !r.note.trim());
    const bad = missing ?? noNote;
    if (!bad) return true;
    notify(missing ? `Point non vérifié : « ${bad.label} »` : `Décrivez le défaut : « ${bad.label} »`, 'error');
    setHighlight(bad.key);
    document.getElementById(`row-${bad.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => setHighlight(null), 2500);
    return false;
  }

  async function submit() {
    setBusy(true);
    try {
      // photos go up one by one first (a whole report in one request is too big for the server), then the report
      const withPhotos = (r: Row) => r.result === 'fixed' || r.result === 'todo';
      const total = photos.length + rows!.reduce((n, r) => n + (withPhotos(r) ? r.photos.length : 0), 0);
      let done = 0;
      setProgress({ done, total });
      const send = async (list: string[]) => {
        const out: string[] = [];
        for (const p of list) {
          out.push(await insp.uploadPhoto(p));
          setProgress({ done: ++done, total });
        }
        return out;
      };
      const items = [];
      for (const r of rows!) {
        items.push({
          category: r.category,
          label: r.label,
          result: r.result!,
          note: r.result === 'ok' || r.result === 'na' ? '' : r.note.trim(),
          urgent: r.result === 'todo' && r.urgent,
          photos: withPhotos(r) ? await send(r.photos) : [],
        });
      }
      const general = await send(photos);
      const where = target.kind === 'room' ? { room_id: target.id } : { equipment_id: target.id };
      const { id } = await insp.create({ ...where, description: description.trim(), photos: general, items });
      localStorage.removeItem(key);
      notify(`Rapport n° ${id} enregistré dans l’historique — ${room!.label}.`, 'success');
      go(`report/${id}`);
    } catch (e: any) {
      notify(e.message, 'error');
      setBusy(false);
      setProgress(null);
      setConfirm(false);
    }
  }

  async function discardDraft() {
    localStorage.removeItem(key);
    const { checklist } = await loadTarget(target);
    setRows(fromChecklist(checklist));
    setDescription('');
    setPhotos([]);
    setRestored(false);
  }

  return (
    <div>
      <PageHeader
        back={() => go(room.back)}
        title={`Rapport — ${room.label}`}
        subtitle="Touchez un résultat pour chaque point. Un défaut demande une description et, si possible, une photo."
      />

      {restored && (
        <div className="card p-3 mb-4 flex items-center gap-3 border-brand-500/40 bg-brand-500/5 text-sm">
          <span className="flex-1">Brouillon repris là où vous l’aviez laissé.</span>
          <button onClick={discardDraft} className="btn-ghost btn-xs">Recommencer</button>
        </div>
      )}

      {categories.map(([category, list]) => {
        const done = list.filter((r) => r.result).length;
        return (
          <section key={category} className="card mb-4 overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-2.5 bg-surface-alt border-b border-line">
              <h2 className="font-bold flex-1">{category}</h2>
              <span className={`text-xs ${done === list.length ? 'text-emerald-600 font-semibold' : 'text-ink-faint'}`}>
                {done}/{list.length}
              </span>
              {done < list.length && (
                <button onClick={() => setRest(category)} className="btn-ghost btn-xs !text-emerald-700 dark:!text-emerald-400">
                  <IconCheck size={14} /> Tout conforme
                </button>
              )}
            </div>
            <div className="divide-y divide-line">
              {list.map((r) => (
                <ItemRow
                  key={r.key}
                  row={r}
                  highlight={highlight === r.key}
                  onChange={(patch) => update(r.key, patch)}
                  onRemove={r.custom ? () => setRows((rs) => rs!.filter((x) => x.key !== r.key)) : undefined}
                  notify={notify}
                />
              ))}
            </div>
          </section>
        );
      })}

      <button onClick={() => setAdding(true)} className="btn-secondary btn-md w-full mb-6">
        <IconPlus size={16} /> Ajouter un autre point (hors liste)
      </button>

      <section className="card p-4 mb-4">
        <label className="label">Observations générales</label>
        <textarea
          rows={4}
          className="input"
          placeholder="État général de la chambre, remarques, travaux à prévoir…"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <div className="label mt-4">Photos générales</div>
        <PhotoPicker photos={photos} onChange={setPhotos} max={8} onError={(m) => notify(m, 'error')} />
      </section>

      {/* sticky bar: progress and send */}
      <div className="sticky bottom-0 -mx-4 md:-mx-8 z-20 bg-surface/95 backdrop-blur border-t border-line no-print">
        <div className="px-4 md:px-8 py-2.5 flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold">{answered}/{rows.length} points vérifiés</div>
            <div className="h-1.5 rounded-full bg-surface-alt overflow-hidden mt-1">
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(answered / rows.length) * 100}%` }} />
            </div>
          </div>
          {answered < rows.length && (
            <button onClick={() => setRest()} className="btn-secondary btn-sm hidden sm:inline-flex">
              <IconCheck size={15} /> Le reste conforme
            </button>
          )}
          <button onClick={() => validate() && setConfirm(true)} className="btn-primary btn-md">
            Enregistrer
          </button>
        </div>
      </div>

      {adding && (
        <AddPointModal
          categories={categories.map(([c]) => c)}
          onClose={() => setAdding(false)}
          onAdd={(category, label) => {
            setRows((rs) => [...rs!, { key: `x${Date.now()}`, category, label, result: 'todo', note: '', urgent: false, photos: [], custom: true }]);
            setAdding(false);
          }}
        />
      )}

      {confirm && (
        <Modal
          title={`Enregistrer le rapport — ${room.label} ?`}
          subtitle="Une fois enregistré, le rapport ne peut plus être modifié : il fait partie de l’historique."
          onClose={() => !busy && setConfirm(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button disabled={busy} onClick={() => setConfirm(false)} className="btn-secondary btn-md">Revenir</button>
              <button disabled={busy} onClick={submit} className="btn-primary btn-md">
                {!busy ? 'Confirmer et enregistrer' : progress && progress.done < progress.total ? `Photos ${progress.done}/${progress.total}…` : 'Envoi…'}
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-2 gap-2 mb-4">
            <SummaryTile icon={<IconCheckCircle size={18} />} tone="text-emerald-600" label="Conformes" n={counts.ok} />
            <SummaryTile icon={<IconWrench size={18} />} tone="text-brand-600" label="Corrigés sur place" n={counts.fixed} />
            <SummaryTile icon={<IconAlertTriangle size={18} />} tone="text-red-600" label="À réparer" n={counts.todo} />
            <SummaryTile icon={<span className="text-xs font-bold">N/A</span>} tone="text-ink-soft" label="Sans objet" n={counts.na} />
          </div>
          {counts.todo > 0 && (
            <ul className="text-sm space-y-1 mb-3">
              {rows.filter((r) => r.result === 'todo').map((r) => (
                <li key={r.key} className="flex gap-2">
                  <span className="text-red-600">•</span>
                  <span><b>{r.label}</b> — {r.note}{r.urgent && <span className="badge-danger ml-1.5">Urgent</span>}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-ink-faint">
            {plural(photos.length + rows.reduce((n, r) => n + (r.result === 'fixed' || r.result === 'todo' ? r.photos.length : 0), 0), 'photo')} jointe(s).
          </p>
        </Modal>
      )}
    </div>
  );
}

function SummaryTile({ icon, tone, label, n }: { icon: React.ReactNode; tone: string; label: string; n: number }) {
  return (
    <div className="rounded-lg bg-surface-alt p-3 flex items-center gap-2.5">
      <span className={tone}>{icon}</span>
      <div>
        <div className="text-lg font-bold leading-none">{n}</div>
        <div className="text-xs text-ink-soft">{label}</div>
      </div>
    </div>
  );
}

function ItemRow({
  row,
  highlight,
  onChange,
  onRemove,
  notify,
}: {
  row: Row;
  highlight: boolean;
  onChange: (p: Partial<Row>) => void;
  onRemove?: () => void;
  notify: Notify;
}) {
  const open = row.result === 'fixed' || row.result === 'todo';
  return (
    <div id={`row-${row.key}`} className={`px-4 py-3 transition-colors ${highlight ? 'bg-red-500/10' : ''}`}>
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="flex-1 min-w-0 flex items-center gap-2">
          <span className="font-medium">{row.label}</span>
          {onRemove && (
            <button onClick={onRemove} className="btn-ghost btn-xs !px-1.5" aria-label="Retirer ce point"><IconTrash size={14} /></button>
          )}
        </div>
        <div className="grid grid-cols-4 gap-1.5 sm:w-[25rem] shrink-0">
          {RESULT_ORDER.map((k) => (
            <button
              key={k}
              onClick={() => onChange({ result: row.result === k ? null : k })}
              className={`rounded-lg border text-xs sm:text-[13px] font-semibold py-2.5 transition-colors ${
                row.result === k ? RESULT_TONE[k].active : 'border-line-strong text-ink-soft bg-surface hover:bg-surface-alt'
              }`}
            >
              {RESULT_LABELS[k]}
            </button>
          ))}
        </div>
      </div>
      {open && (
        <div className={`mt-3 rounded-lg p-3 space-y-2.5 ${row.result === 'todo' ? 'bg-red-500/[0.06]' : 'bg-brand-500/[0.06]'}`}>
          <textarea
            rows={2}
            className="input"
            placeholder={row.result === 'todo' ? 'Décrivez le défaut (obligatoire) : quoi, où…' : 'Ce qui a été corrigé (ex. ampoule changée)'}
            value={row.note}
            onChange={(e) => onChange({ note: e.target.value })}
          />
          <PhotoPicker compact photos={row.photos} onChange={(p) => onChange({ photos: p })} max={3} onError={(m) => notify(m, 'error')} />
          {row.result === 'todo' && (
            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer select-none">
              <input type="checkbox" className="w-4 h-4 accent-red-600" checked={row.urgent} onChange={(e) => onChange({ urgent: e.target.checked })} />
              Urgent (gêne le client ou risque de dégât)
            </label>
          )}
        </div>
      )}
    </div>
  );
}

function AddPointModal({ categories, onClose, onAdd }: { categories: string[]; onClose: () => void; onAdd: (category: string, label: string) => void }) {
  const [category, setCategory] = useState(categories[0] ?? 'Divers');
  const [label, setLabel] = useState('');
  return (
    <Modal
      title="Ajouter un point"
      subtitle="Un défaut trouvé hors de la liste de contrôle"
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="btn-secondary btn-md">Annuler</button>
          <button disabled={!label.trim()} onClick={() => onAdd(category, label.trim())} className="btn-primary btn-md">Ajouter</button>
        </div>
      }
    >
      <label className="label">Catégorie</label>
      <select className="select mb-3" value={category} onChange={(e) => setCategory(e.target.value)}>
        {[...categories, ...(categories.includes('Divers') ? [] : ['Divers'])].map((c) => <option key={c}>{c}</option>)}
      </select>
      <label className="label">Point concerné</label>
      <input autoFocus className="input" placeholder="ex. Tête de lit abîmée" value={label} onChange={(e) => setLabel(e.target.value)} />
    </Modal>
  );
}
