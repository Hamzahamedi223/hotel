import { useState } from 'react';
import Modal from './Modal';

/** The logged-in user changes their own password (the server only ever updates the session's account). */
export default function ChangePasswordModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setError(null);
    if (!current || !next) return setError('Tous les champs sont requis.');
    if (next.length < 6) return setError('Le nouveau mot de passe doit faire au moins 6 caractères.');
    if (next !== confirm) return setError('Les deux nouveaux mots de passe ne correspondent pas.');
    setBusy(true);
    try {
      await window.api.auth.changePassword(current, next);
      onDone();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Changer mon mot de passe"
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="btn-secondary btn-md">Annuler</button>
          <button disabled={busy} onClick={save} className="btn-primary btn-md">Enregistrer</button>
        </div>
      }
    >
      <label className="label">Mot de passe actuel</label>
      <input type="password" autoComplete="current-password" className="input mb-3" value={current} onChange={(e) => setCurrent(e.target.value)} />
      <label className="label">Nouveau mot de passe</label>
      <input type="password" autoComplete="new-password" className="input mb-3" value={next} onChange={(e) => setNext(e.target.value)} />
      <label className="label">Confirmer le nouveau mot de passe</label>
      <input
        type="password"
        autoComplete="new-password"
        className="input"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save()}
      />
      {error && <p className="text-sm text-red-600 dark:text-red-400 mt-3">{error}</p>}
    </Modal>
  );
}
