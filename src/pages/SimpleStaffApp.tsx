import { useCallback, useEffect, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { useLookups } from '../store/lookupsStore';
import { useLiveTick } from '../lib/live';
import { fileUrl } from '../lib/format';
import { useToast, ToastHost } from '../components/Toast';
import RoomPicker from '../components/RoomPicker';
import ChangePasswordModal from '../components/ChangePasswordModal';
import { GUEST_PROBLEMS, departmentForCategory, type GuestProblem, type PanneStatus } from '../../shared/types';
import {
  IconSnowflake, IconDroplet, IconPlunger, IconZap, IconTv, IconWifi, IconKey, IconSparkles, IconHelpCircle,
  IconCamera, IconImage, IconX, IconArrowLeft, IconCheckCircle, IconLogOut, IconPlus, IconWrench, IconClock, IconMapPin,
} from '../components/icons';

/**
 * The phone screen for floor staff: big buttons, few words, nothing else.
 * Housekeeping: "Signaler un problème" (photo, what, where, send) and the list of what they reported.
 * Maintenance / IT: the tickets to do, "Je prends", then "Terminé".
 * Everything else in the app is hidden for these roles (version-1 branch keeps the full screen).
 */

const PROBLEMS: { key: GuestProblem; icon: (p: any) => JSX.Element; tone: string }[] = [
  { key: 'ac', icon: IconSnowflake, tone: 'text-sky-500' },
  { key: 'water', icon: IconDroplet, tone: 'text-blue-500' },
  { key: 'clog', icon: IconPlunger, tone: 'text-orange-600' },
  { key: 'electricity', icon: IconZap, tone: 'text-amber-500' },
  { key: 'tv', icon: IconTv, tone: 'text-violet-500' },
  { key: 'wifi', icon: IconWifi, tone: 'text-indigo-500' },
  { key: 'door', icon: IconKey, tone: 'text-yellow-700' },
  { key: 'cleaning', icon: IconSparkles, tone: 'text-emerald-600' },
  { key: 'other', icon: IconHelpCircle, tone: 'text-ink-soft' },
];

const DONE: PanneStatus[] = ['resolved', 'closed', 'cancelled'];

/** Three plain states instead of eleven statuses. */
function simpleState(p: any): { label: string; tone: string } {
  if (DONE.includes(p.status)) return p.status === 'cancelled'
    ? { label: 'Annulé', tone: 'bg-surface-alt text-ink-soft' }
    : { label: 'Réparé ✓', tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' };
  if (p.status === 'in_repair') return { label: 'En cours', tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' };
  return { label: 'En attente', tone: 'bg-red-500/10 text-red-700 dark:text-red-300' };
}

function where(p: any): string {
  return p.room_number ? `Chambre ${p.room_number}` : p.area_name || p.building_name || '—';
}

/** The ticket's problem icon: the one-tap picture it was made from, guessed from its category otherwise. */
function problemOf(p: any) {
  const key = (Object.keys(GUEST_PROBLEMS) as GuestProblem[]).find(
    (k) => GUEST_PROBLEMS[k].kind && GUEST_PROBLEMS[k].kind === p.problem_kind
  ) ?? (Object.keys(GUEST_PROBLEMS) as GuestProblem[]).find((k) => GUEST_PROBLEMS[k].category === p.category) ?? 'other';
  return PROBLEMS.find((x) => x.key === key)!;
}

function ago(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso.replace(' ', 'T') + (iso.endsWith('Z') ? '' : 'Z')).getTime()) / 60000));
  if (min < 1) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.round(h / 24)} j`;
}

export default function SimpleStaffApp() {
  const user = useAuthStore((s) => s.user)!;
  const logout = useAuthStore((s) => s.logout);
  const reporter = user.role === 'housekeeping';
  const { toast, show } = useToast();
  const [pwOpen, setPwOpen] = useState(false);

  return (
    <div className="h-[100dvh] flex flex-col bg-canvas text-ink">
      <header className="shrink-0 bg-surface border-b border-line px-4 py-3 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center">
          <IconWrench size={20} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-bold truncate">Bonjour {user.full_name.split(' ')[0]}</div>
          <div className="text-xs text-ink-faint">{reporter ? 'Housekeeping' : 'Maintenance'}</div>
        </div>
        <button onClick={() => setPwOpen(true)} className="btn-ghost btn-sm !px-3" aria-label="Changer mon mot de passe" title="Changer mon mot de passe">
          <IconKey size={18} />
        </button>
        <button onClick={logout} className="btn-ghost btn-sm !px-3" aria-label="Déconnexion">
          <IconLogOut size={18} /> <span className="text-sm">Sortir</span>
        </button>
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-xl mx-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {reporter ? <ReporterHome show={show} /> : <WorkerHome show={show} />}
        </div>
      </div>
      {pwOpen && (
        <ChangePasswordModal
          onClose={() => setPwOpen(false)}
          onDone={() => {
            setPwOpen(false);
            show('Mot de passe modifié.', 'success');
          }}
        />
      )}
      <ToastHost toast={toast} />
    </div>
  );
}

/* ---------- housekeeping ------------------------------------------------- */

function ReporterHome({ show }: { show: (m: string, k?: any) => void }) {
  const user = useAuthStore((s) => s.user)!;
  const tick = useLiveTick();
  const [rows, setRows] = useState<any[]>([]);
  const [reporting, setReporting] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);

  const load = useCallback(async () => {
    const all = await window.api.pannes.list({});
    setRows(all.filter((p: any) => p.reported_by_user_id === user.id));
  }, [user.id]);
  useEffect(() => {
    load().catch(() => {});
  }, [load, tick]);

  if (reporting) {
    return (
      <ReportForm
        show={show}
        onCancel={() => setReporting(false)}
        onSent={(ticket) => {
          setReporting(false);
          setSent(ticket);
          load();
        }}
      />
    );
  }
  if (openId) return <TicketView id={openId} onBack={() => { setOpenId(null); load(); }} show={show} />;

  const open = rows.filter((p) => !DONE.includes(p.status));
  const done = rows.filter((p) => DONE.includes(p.status)).slice(0, 10);

  return (
    <>
      {sent && (
        <div className="card p-4 mb-4 flex items-center gap-3 border-emerald-500/40 bg-emerald-500/10">
          <IconCheckCircle size={32} className="text-emerald-600 shrink-0" />
          <div className="flex-1">
            <div className="font-bold">Envoyé !</div>
            <div className="text-sm text-ink-soft">La maintenance est prévenue.</div>
          </div>
          <button onClick={() => setSent(null)} className="btn-ghost btn-sm !px-2" aria-label="Fermer"><IconX size={18} /></button>
        </div>
      )}
      <button
        onClick={() => { setSent(null); setReporting(true); }}
        className="w-full rounded-2xl bg-brand-600 active:bg-brand-800 text-white py-8 flex flex-col items-center gap-2 shadow-float mb-6"
      >
        <IconPlus size={44} />
        <span className="text-xl font-extrabold">Signaler un problème</span>
      </button>

      <h2 className="font-bold mb-2">Mes signalements</h2>
      {open.length === 0 && done.length === 0 && <p className="text-ink-faint text-center py-8">Rien pour le moment.</p>}
      {[...open, ...done].map((p) => <TicketCard key={p.id} p={p} onClick={() => setOpenId(p.id)} />)}
    </>
  );
}

function ReportForm({ show, onCancel, onSent }: { show: (m: string, k?: any) => void; onCancel: () => void; onSent: (ticket: string) => void }) {
  const user = useAuthStore((s) => s.user)!;
  const { rooms, areas, buildings } = useLookups();
  const [photos, setPhotos] = useState<string[]>([]);
  const [problem, setProblem] = useState<GuestProblem | null>(null);
  const [inRoom, setInRoom] = useState(true);
  const [roomId, setRoomId] = useState('');
  const [place, setPlace] = useState(areas[0] ? `area:${areas[0].id}` : buildings[0] ? `building:${buildings[0].id}` : '');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  async function addPhoto(camera: boolean) {
    try {
      const dataUrl = await window.api.photos.pick(user.id, camera);
      if (dataUrl) setPhotos((p) => [...p, dataUrl].slice(0, 3));
    } catch (e: any) {
      show(e.message ?? 'Photo illisible.', 'error');
    }
  }

  async function send() {
    if (!problem) return show('2. Touchez le problème.', 'error');
    if (inRoom && !roomId) return show('3. Choisissez la chambre.', 'error');
    if (!inRoom && !place) return show("3. Choisissez l'endroit.", 'error');
    const info = GUEST_PROBLEMS[problem];
    const [placeKind, placeId] = place.split(':');
    const location_type = inRoom ? 'room' : placeKind === 'building' ? 'building' : 'area';
    const note = text.trim();
    setBusy(true);
    try {
      const [first, ...others] = photos;
      const result = await window.api.pannes.create(user.id, {
        title: note ? `${info.label} — ${note.split('\n')[0].slice(0, 70)}` : info.label,
        description: note || info.label,
        photo: first,
        category: info.category,
        problem_kind: info.kind,
        priority: 'medium',
        guest_impact: 'none',
        location_type,
        room_id: location_type === 'room' ? Number(roomId) : null,
        area_id: location_type === 'area' ? Number(placeId) : null,
        building_id: location_type === 'building' ? Number(placeId) : null,
        reported_by_role: 'housekeeping',
        department: departmentForCategory(info.category),
        assigned_to: null,
      });
      for (const file_path of others) {
        await window.api.pannes.addPhoto(user.id, { panne_id: result.panne.id, file_path, stage: 'before' }).catch(() => {});
      }
      onSent(result.panne.ticket_number);
    } catch (e: any) {
      show(e.message ?? 'Erreur', 'error');
      setBusy(false);
    }
  }

  const step = 'flex items-center gap-2 text-lg font-extrabold mb-3';
  const num = (done: boolean) =>
    `w-8 h-8 rounded-full flex items-center justify-center text-base ${done ? 'bg-emerald-600 text-white' : 'bg-brand-600 text-white'}`;

  return (
    <>
      <button onClick={onCancel} className="btn-ghost btn-md !px-2 -ml-2 mb-3">
        <IconArrowLeft size={20} /> Retour
      </button>

      <section className="mb-7">
        <h2 className={step}><span className={num(photos.length > 0)}>{photos.length > 0 ? '✓' : '1'}</span> Photo <span className="text-sm font-semibold text-ink-faint">(si possible)</span></h2>
        {photos.length === 0 ? (
          <div className="flex gap-2">
            <button onClick={() => addPhoto(true)} className="flex-1 rounded-2xl border-2 border-dashed border-line-strong text-ink-soft flex flex-col items-center gap-2 py-10 text-lg font-bold active:bg-surface-alt">
              <IconCamera size={48} /> Prendre une photo
            </button>
            <button onClick={() => addPhoto(false)} className="w-24 rounded-2xl border-2 border-dashed border-line-strong text-ink-soft flex flex-col items-center justify-center gap-1 text-sm font-semibold">
              <IconImage size={28} /> Galerie
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {photos.map((src, i) => (
              <div key={i} className="relative w-28 h-28 rounded-xl overflow-hidden border border-line">
                <img src={src} alt="" className="w-full h-full object-cover" />
                <button onClick={() => setPhotos((p) => p.filter((_, j) => j !== i))} aria-label="Retirer" className="absolute top-1 right-1 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center">
                  <IconX size={16} />
                </button>
              </div>
            ))}
            {photos.length < 3 && (
              <button onClick={() => addPhoto(true)} className="w-28 h-28 rounded-xl border-2 border-dashed border-line-strong text-ink-soft flex flex-col items-center justify-center gap-1 text-sm font-semibold">
                <IconCamera size={28} /> Encore
              </button>
            )}
          </div>
        )}
      </section>

      <section className="mb-7">
        <h2 className={step}><span className={num(!!problem)}>{problem ? '✓' : '2'}</span> Quel problème ?</h2>
        <div className="grid grid-cols-3 gap-2">
          {PROBLEMS.map((p) => (
            <button
              key={p.key}
              onClick={() => setProblem(p.key)}
              className={`rounded-2xl border-2 px-1 py-4 flex flex-col items-center gap-1.5 text-sm font-bold leading-tight text-center transition-colors ${
                problem === p.key ? 'border-brand-600 bg-brand-600/10' : 'border-line bg-surface'
              }`}
            >
              <p.icon size={36} className={p.tone} />
              {GUEST_PROBLEMS[p.key].label}
            </button>
          ))}
        </div>
        <textarea
          className="input mt-3 text-base"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Un mot de plus ? (facultatif)"
        />
      </section>

      <section className="mb-8">
        <h2 className={step}><span className={num(inRoom ? !!roomId : !!place)}>{(inRoom ? roomId : place) ? '✓' : '3'}</span> Où ?</h2>
        <div className="flex gap-2 mb-3">
          {[true, false].map((r) => (
            <button
              key={String(r)}
              onClick={() => setInRoom(r)}
              className={`flex-1 rounded-xl border-2 py-3 text-base font-bold ${inRoom === r ? 'border-brand-600 bg-brand-600/10' : 'border-line text-ink-soft'}`}
            >
              {r ? 'Chambre' : 'Autre endroit'}
            </button>
          ))}
        </div>
        {inRoom ? (
          <RoomPicker rooms={rooms} value={roomId} onChange={setRoomId} />
        ) : (
          <select className="select text-base" value={place} onChange={(e) => setPlace(e.target.value)}>
            {areas.map((a: any) => <option key={a.id} value={`area:${a.id}`}>{a.name}</option>)}
            {buildings.map((b: any) => <option key={b.id} value={`building:${b.id}`}>{b.name} (bâtiment)</option>)}
          </select>
        )}
      </section>

      <button disabled={busy} onClick={send} className="w-full rounded-2xl bg-emerald-600 active:bg-emerald-700 disabled:opacity-60 text-white py-5 text-xl font-extrabold shadow-float">
        {busy ? 'Envoi…' : 'Envoyer'}
      </button>
    </>
  );
}

/* ---------- maintenance / IT ---------------------------------------------- */

function WorkerHome({ show }: { show: (m: string, k?: any) => void }) {
  const user = useAuthStore((s) => s.user)!;
  const tick = useLiveTick();
  const [rows, setRows] = useState<any[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);

  const load = useCallback(async () => setRows(await window.api.pannes.list({ scope: 'open' })), []);
  useEffect(() => {
    load().catch(() => {});
  }, [load, tick]);

  if (openId) return <TicketView id={openId} onBack={() => { setOpenId(null); load(); }} show={show} />;

  const mine = rows.filter((p) => p.status === 'in_repair' && p.assigned_to === user.id);
  const todo = rows.filter((p) => !mine.includes(p));

  return (
    <>
      {mine.length > 0 && (
        <>
          <h2 className="font-bold mb-2 text-amber-700 dark:text-amber-300">Je m’en occupe ({mine.length})</h2>
          {mine.map((p) => <TicketCard key={p.id} p={p} onClick={() => setOpenId(p.id)} />)}
          <div className="h-4" />
        </>
      )}
      <h2 className="font-bold mb-2">À faire ({todo.length})</h2>
      {todo.length === 0 && (
        <div className="text-center py-12 text-ink-faint">
          <IconCheckCircle size={44} className="mx-auto mb-2 text-emerald-500" />
          Tout est fait. Bravo !
        </div>
      )}
      {todo.map((p) => <TicketCard key={p.id} p={p} onClick={() => setOpenId(p.id)} />)}
    </>
  );
}

/* ---------- shared -------------------------------------------------------- */

function TicketCard({ p, onClick }: { p: any; onClick: () => void }) {
  const pr = problemOf(p);
  const st = simpleState(p);
  return (
    <button onClick={onClick} className="w-full text-left card p-3.5 mb-2 flex items-center gap-3 active:bg-surface-alt">
      <div className="w-14 h-14 rounded-xl bg-surface-alt flex items-center justify-center shrink-0">
        <pr.icon size={30} className={pr.tone} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-lg font-extrabold leading-tight">{where(p)}</div>
        <div className="text-sm text-ink-soft truncate">{p.title}</div>
        <div className="text-xs text-ink-faint mt-0.5 flex items-center gap-1">
          <IconClock size={12} /> {ago(p.created_at)}
          {p.status === 'in_repair' && p.assigned_to_name ? ` · ${p.assigned_to_name}` : ''}
        </div>
      </div>
      <span className={`text-xs font-bold px-2.5 py-1.5 rounded-full shrink-0 ${st.tone}`}>{st.label}</span>
    </button>
  );
}

/** One ticket, full screen: the photo, where, what, and the one button that matters. */
function TicketView({ id, onBack, show }: { id: number; onBack: () => void; show: (m: string, k?: any) => void }) {
  const user = useAuthStore((s) => s.user)!;
  const tick = useLiveTick();
  const [d, setD] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState('');
  const worker = user.role === 'technician' || user.role === 'it';

  const load = useCallback(async () => setD(await window.api.pannes.get(id)), [id]);
  useEffect(() => {
    load().catch(() => {});
  }, [load, tick]);

  async function setStatus(next: PanneStatus, msg: string) {
    setBusy(true);
    try {
      await window.api.pannes.setStatus(user.id, id, next);
      show(msg, 'success');
      if (next === 'resolved') onBack();
      else await load();
    } catch (e: any) {
      show(e.message ?? 'Erreur', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function addPhoto() {
    try {
      const path = await window.api.photos.pick(user.id, true);
      if (!path) return;
      await window.api.pannes.addPhoto(user.id, { panne_id: id, file_path: path, stage: worker ? 'after' : 'other' });
      show('Photo ajoutée.', 'success');
      load();
    } catch (e: any) {
      show(e.message ?? 'Erreur', 'error');
    }
  }

  async function sendReply() {
    if (!reply.trim()) return;
    setBusy(true);
    try {
      await window.api.pannes.comment(user.id, id, { body: reply });
      setReply('');
      show('Message envoyé.', 'success');
      load();
    } catch (e: any) {
      show(e.message ?? 'Erreur', 'error');
    } finally {
      setBusy(false);
    }
  }

  if (!d) return <p className="text-center text-ink-faint py-12">Chargement…</p>;
  const p = d.panne;
  const pr = problemOf(p);
  const st = simpleState(p);
  const done = DONE.includes(p.status);
  const mine = p.status === 'in_repair' && p.assigned_to === user.id;
  const otherOnIt = p.status === 'in_repair' && p.assigned_to && p.assigned_to !== user.id;
  const messages = (d.comments ?? []).filter((c: any) => c.body);

  return (
    <>
      <button onClick={onBack} className="btn-ghost btn-md !px-2 -ml-2 mb-3">
        <IconArrowLeft size={20} /> Retour
      </button>

      <div className="flex items-center gap-3 mb-3">
        <div className="w-16 h-16 rounded-2xl bg-surface-alt flex items-center justify-center shrink-0">
          <pr.icon size={36} className={pr.tone} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-2xl font-extrabold flex items-center gap-1.5"><IconMapPin size={20} className="text-ink-faint" />{where(p)}</div>
          <div className="text-ink-soft">{p.title}</div>
        </div>
      </div>
      <div className="flex items-center gap-2 mb-4 text-sm text-ink-faint">
        <span className={`text-xs font-bold px-2.5 py-1.5 rounded-full ${st.tone}`}>{st.label}</span>
        {ago(p.created_at)}{p.reported_by_name ? ` · par ${p.reported_by_name}` : ''}
      </div>

      {d.photos.length > 0 && (
        <div className={`grid gap-2 mb-4 ${d.photos.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {d.photos.map((ph: any) => (
            <a key={ph.id} href={fileUrl(ph.file_path)} target="_blank" rel="noreferrer" className="block rounded-xl overflow-hidden bg-surface-alt border border-line">
              <img src={fileUrl(ph.file_path)} alt="" className={`w-full object-cover ${d.photos.length === 1 ? 'max-h-80' : 'aspect-square'}`} />
            </a>
          ))}
        </div>
      )}
      {p.description && p.description !== p.title && <p className="card p-3 mb-4 whitespace-pre-wrap">{p.description}</p>}

      {worker && !done && (
        <div className="space-y-2 mb-5">
          {otherOnIt && <p className="text-center text-sm text-ink-soft">{p.assigned_to_name} s’en occupe déjà.</p>}
          {!mine && (
            <button disabled={busy} onClick={() => setStatus('in_repair', 'C’est noté, à vous !')} className="w-full rounded-2xl bg-brand-600 active:bg-brand-800 disabled:opacity-60 text-white py-5 text-xl font-extrabold shadow-float">
              Je prends
            </button>
          )}
          {mine && (
            <>
              <button disabled={busy} onClick={() => setStatus('resolved', 'Bravo, c’est terminé !')} className="w-full rounded-2xl bg-emerald-600 active:bg-emerald-700 disabled:opacity-60 text-white py-5 text-xl font-extrabold shadow-float flex items-center justify-center gap-2">
                <IconCheckCircle size={26} /> Terminé
              </button>
              <button onClick={addPhoto} className="w-full rounded-2xl border-2 border-line py-3.5 text-base font-bold text-ink-soft flex items-center justify-center gap-2">
                <IconCamera size={20} /> Photo du travail fini (facultatif)
              </button>
            </>
          )}
        </div>
      )}

      {/* the thread stays reachable (e.g. the team asking housekeeping a question), kept to a simple chat */}
      {(messages.length > 0 || !done) && (
        <section className="mb-4">
          <h3 className="font-bold mb-2">Messages</h3>
          {messages.length === 0 && <p className="text-sm text-ink-faint mb-2">Aucun message.</p>}
          {messages.map((c: any) => (
            <div key={c.id} className={`rounded-xl px-3 py-2 mb-2 max-w-[85%] ${c.user_id === user.id ? 'ml-auto bg-brand-600/10' : 'bg-surface border border-line'}`}>
              <div className="text-xs font-semibold text-ink-faint">{c.user_name ?? '—'} · {ago(c.created_at)}</div>
              <div className="whitespace-pre-wrap">{c.body}</div>
            </div>
          ))}
          {!done && (
            <div className="flex gap-2">
              <input className="input flex-1 text-base" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Écrire un message…" />
              <button disabled={busy || !reply.trim()} onClick={sendReply} className="btn-primary btn-md">Envoyer</button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
