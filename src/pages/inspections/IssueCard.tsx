import { useState } from 'react';
import type { Issue } from '../../../shared/inspections';
import { targetLabel, targetPath } from '../../../shared/inspections';
import { insp } from './api';
import { go, type Notify } from './nav';
import Modal from '../../components/Modal';
import { PhotoStrip, ago, dateTime } from './ui';
import { IconCheckCircle, IconFileText, IconRefresh } from '../../components/icons';

/** One "à réparer" point: what is wrong, where, since when, who found it — and the button to close it. */
export default function IssueCard({ issue, showRoom, notify, onChange }: { issue: Issue; showRoom?: boolean; notify: Notify; onChange: () => void }) {
  const [resolving, setResolving] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const resolved = !!issue.resolved_at;

  async function resolve() {
    setBusy(true);
    try {
      await insp.resolve(issue.id, note.trim());
      setResolving(false);
      notify('Point marqué comme réparé.', 'success');
      onChange();
    } catch (e: any) {
      notify(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function reopen() {
    try {
      await insp.reopen(issue.id);
      notify('Point rouvert.', 'info');
      onChange();
    } catch (e: any) {
      notify(e.message, 'error');
    }
  }

  return (
    <div className={`card p-3.5 border-l-4 ${resolved ? 'border-l-emerald-500' : issue.urgent ? 'border-l-red-500' : 'border-l-amber-500'}`}>
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            {showRoom && (
              <button onClick={() => go(targetPath(issue))} className="badge bg-ink text-surface hover:opacity-80">
                {targetLabel(issue, true)}
              </button>
            )}
            <span className="badge-neutral">{issue.category}</span>
            {!!issue.urgent && !resolved && <span className="badge-danger">Urgent</span>}
            {resolved && <span className="badge-success">Réparé</span>}
          </div>
          <div className="font-semibold">{issue.label}</div>
          <p className="text-sm text-ink-soft whitespace-pre-line mt-0.5">{issue.note}</p>
          <div className="text-xs text-ink-faint mt-1.5">
            Signalé {ago(issue.created_at)} par {issue.technician_name} ·{' '}
            <button onClick={() => go(`report/${issue.report_id}`)} className="underline hover:text-ink">rapport n° {issue.report_id}</button>
          </div>
          {resolved && (
            <div className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">
              ✓ {issue.resolved_note} — {issue.resolved_by_name ?? '—'}, {dateTime(issue.resolved_at)}
            </div>
          )}
          {issue.photos.length > 0 && (
            <div className="mt-2.5">
              <PhotoStrip photos={issue.photos} size="h-16 w-16" />
            </div>
          )}
        </div>
        <div className="shrink-0 flex flex-col gap-1.5 no-print">
          {!resolved && (
            <button onClick={() => setResolving(true)} className="btn-success btn-sm">
              <IconCheckCircle size={16} /> <span className="hidden sm:inline">Réparé</span>
            </button>
          )}
          {resolved && (
            <button onClick={reopen} className="btn-ghost btn-xs" title="Rouvrir ce point">
              <IconRefresh size={14} /> Rouvrir
            </button>
          )}
        </div>
      </div>

      {resolving && (
        <Modal
          title="Marquer comme réparé"
          subtitle={`${targetLabel(issue)} — ${issue.label}`}
          onClose={() => setResolving(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button onClick={() => setResolving(false)} className="btn-secondary btn-md">Annuler</button>
              <button disabled={busy} onClick={resolve} className="btn-success btn-md"><IconCheckCircle size={16} /> Confirmer</button>
            </div>
          }
        >
          <label className="label">Ce qui a été fait (facultatif)</label>
          <textarea
            autoFocus
            rows={3}
            className="input"
            placeholder="ex. Joint remplacé, plus de fuite."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <p className="field-hint flex items-center gap-1.5 mt-2">
            <IconFileText size={13} /> La réparation sera visible dans l’historique de la chambre.
          </p>
        </Modal>
      )}
    </div>
  );
}
