import { useEffect, useState } from 'react';
import { insp, useInspSettings } from './api';
import type { Notify } from './nav';
import { PageHeader, Loading } from './ui';
import { IconPlus, IconTrash, IconChevronDown, IconChevronRight } from '../../components/icons';

/** The inspection checklist and how often each room must be inspected. */
export default function ChecklistPage({ notify }: { notify: Notify }) {
  return (
    <>
      <PageHeader title="Réglages de l’inspection" />
      <IntervalCard notify={notify} />
      <h2 className="font-bold mb-1">Liste de contrôle</h2>
      <ChecklistEditor notify={notify} />
    </>
  );
}

function IntervalCard({ notify }: { notify: Notify }) {
  const { settings, refresh } = useInspSettings();
  const [days, setDays] = useState(String(settings.interval_days));
  useEffect(() => setDays(String(settings.interval_days)), [settings.interval_days]);
  async function save() {
    try {
      await insp.saveSettings({ interval_days: Number(days) });
      await refresh();
      notify('Fréquence enregistrée.', 'success');
    } catch (e: any) {
      notify(e.message, 'error');
    }
  }
  return (
    <div className="card p-4 mb-6 max-w-md">
      <label className="label">Fréquence d’inspection (jours)</label>
      <div className="flex gap-2">
        <input className="input" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
        <button disabled={days === String(settings.interval_days)} onClick={save} className="btn-primary btn-md shrink-0">Enregistrer</button>
      </div>
      <p className="field-hint">Une chambre passe « en retard » quand son dernier rapport est plus ancien. 90 = une fois par trimestre.</p>
    </div>
  );
}

function ChecklistEditor({ notify }: { notify: Notify }) {
  const [groups, setGroups] = useState<{ category: string; labels: string[] }[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const [openCat, setOpenCat] = useState<number | null>(0);

  useEffect(() => {
    insp.checklist().then((items) => {
      const map = new Map<string, string[]>();
      for (const i of items) {
        if (!map.has(i.category)) map.set(i.category, []);
        map.get(i.category)!.push(i.label);
      }
      setGroups([...map.entries()].map(([category, labels]) => ({ category, labels })));
    }).catch((e) => notify(e.message, 'error'));
  }, [notify]);

  if (!groups) return <Loading />;
  const change = (g: typeof groups) => { setGroups(g); setDirty(true); };

  async function save() {
    try {
      await insp.saveChecklist(groups!.flatMap((g) => g.labels.map((label) => ({ category: g.category, label }))));
      setDirty(false);
      notify('Liste de contrôle enregistrée. Elle s’applique aux prochains rapports.', 'success');
    } catch (e: any) {
      notify(e.message, 'error');
    }
  }

  return (
    <>
      <p className="text-sm text-ink-soft mb-4">
        Les points vérifiés dans chaque chambre. Les changements valent pour les prochains rapports ; les anciens restent tels quels.
      </p>
      <div className="space-y-2.5 mb-4">
        {groups.map((g, gi) => (
          <div key={gi} className="card">
            <div className="flex items-center gap-2 px-3 py-2">
              <button onClick={() => setOpenCat(openCat === gi ? null : gi)} className="btn-ghost btn-xs !px-1.5">
                {openCat === gi ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
              </button>
              <input
                className="input !py-1.5 font-semibold flex-1"
                value={g.category}
                onChange={(e) => change(groups.map((x, i) => (i === gi ? { ...x, category: e.target.value } : x)))}
              />
              <span className="text-xs text-ink-faint w-14 text-right">{g.labels.length} pts</span>
              <button onClick={() => change(groups.filter((_, i) => i !== gi))} className="btn-ghost btn-xs !px-1.5" title="Supprimer la catégorie"><IconTrash size={14} /></button>
            </div>
            {openCat === gi && (
              <div className="px-3 pb-3 pl-11 space-y-1.5">
                {g.labels.map((l, li) => (
                  <div key={li} className="flex items-center gap-2">
                    <input
                      className="input !py-1.5"
                      value={l}
                      onChange={(e) => change(groups.map((x, i) => (i === gi ? { ...x, labels: x.labels.map((y, j) => (j === li ? e.target.value : y)) } : x)))}
                    />
                    <button onClick={() => change(groups.map((x, i) => (i === gi ? { ...x, labels: x.labels.filter((_, j) => j !== li) } : x)))} className="btn-ghost btn-xs !px-1.5"><IconTrash size={14} /></button>
                  </div>
                ))}
                <button onClick={() => change(groups.map((x, i) => (i === gi ? { ...x, labels: [...x.labels, ''] } : x)))} className="btn-ghost btn-xs"><IconPlus size={14} /> Point</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <button onClick={() => { change([...groups, { category: 'Nouvelle catégorie', labels: [''] }]); setOpenCat(groups.length); }} className="btn-secondary btn-sm"><IconPlus size={14} /> Catégorie</button>
        <div className="flex-1" />
        <button disabled={!dirty} onClick={save} className="btn-primary btn-sm">Enregistrer la liste</button>
      </div>
    </>
  );
}
