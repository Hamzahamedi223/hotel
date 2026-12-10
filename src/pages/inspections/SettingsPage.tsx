import { useEffect, useState } from 'react';
import { insp, useInspSettings } from './api';
import { go, type Notify } from './nav';
import type { InspEquipmentSummary, InspTemplate, InspZone } from '../../../shared/inspections';
import { EQUIPMENT_CATEGORY_LABELS } from '../../../shared/types';
import Modal from '../../components/Modal';
import { PageHeader, Loading, ErrorBox, useLoad } from './ui';
import { IconPlus, IconTrash, IconChevronDown, IconChevronRight, IconEdit } from '../../components/icons';

type Tab = 'rooms' | 'equipment' | 'models';
const TABS: { key: Tab; label: string }[] = [
  { key: 'rooms', label: 'Chambres' },
  { key: 'equipment', label: 'Équipements & zones' },
  { key: 'models', label: 'Listes des équipements' },
];

type Point = { category: string; label: string };

/** Ready-made starting points for a new equipment checklist. */
const STARTERS: Record<string, { interval: number; groups: Record<string, string[]> }> = {
  Pompe: {
    interval: 30,
    groups: {
      Fonctionnement: ['Démarrage / arrêt', 'Bruit et vibrations', 'Pression d’aspiration et de refoulement', 'Débit normal'],
      Mécanique: ['Garniture / presse-étoupe (fuites)', 'Roulements (température, bruit)', 'Accouplement', 'Fixations et socle'],
      Électricité: ['Intensité moteur', 'Serrage des bornes', 'Protection thermique', 'Voyants / armoire'],
      'Circuit hydraulique': ['Vannes d’isolement', 'Clapet anti-retour', 'Filtre / crépine nettoyé', 'Manomètres'],
    },
  },
  'Chaudière / brûleur': {
    interval: 30,
    groups: {
      Combustion: ['Flamme (couleur, stabilité)', 'Allumage', 'Analyse des fumées'],
      Sécurités: ['Thermostat de sécurité', 'Pressostat', 'Soupape de sécurité', 'Détection gaz / fuite fioul'],
      Circuit: ['Pression d’eau', 'Vase d’expansion', 'Purge d’air', 'Fuites'],
      Divers: ['Conduit de fumée', 'Ventilation du local', 'Propreté de la chaufferie'],
    },
  },
  Vide: { interval: 30, groups: { Contrôles: [''] } },
};

/** Settings of the inspections: the rooms' checklist, the followed equipment and their checklists. */
export default function SettingsPage({ tab = 'rooms', editId, notify }: { tab?: string; editId?: number; notify: Notify }) {
  const current = (TABS.find((t) => t.key === tab)?.key ?? 'rooms') as Tab;
  return (
    <>
      <PageHeader title="Réglages de l’inspection" />
      <div className="flex gap-1 border-b border-line mb-5 overflow-x-auto overflow-y-hidden [scrollbar-width:none]">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => go(t.key === 'rooms' ? 'settings' : `settings/${t.key}`)}
            className={`px-3.5 py-2.5 text-sm font-semibold border-b-2 -mb-px whitespace-nowrap ${current === t.key ? 'border-brand-600 text-brand-600 dark:text-brand-400' : 'border-transparent text-ink-soft hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {current === 'rooms' && <RoomsTab notify={notify} />}
      {current === 'equipment' && <EquipmentTab editId={editId} notify={notify} />}
      {current === 'models' && <ModelsTab notify={notify} />}
    </>
  );
}

/* ---------- rooms ---------------------------------------------------------- */

function RoomsTab({ notify }: { notify: Notify }) {
  const { settings, refresh } = useInspSettings();
  const [days, setDays] = useState(String(settings.interval_days));
  const [items, setItems] = useState<Point[] | null>(null);
  useEffect(() => setDays(String(settings.interval_days)), [settings.interval_days]);
  useEffect(() => {
    insp.checklist().then((l) => setItems(l.map(({ category, label }) => ({ category, label })))).catch((e) => notify(e.message, 'error'));
  }, [notify]);

  async function saveDays() {
    try {
      await insp.saveSettings({ interval_days: Number(days) });
      await refresh();
      notify('Fréquence enregistrée.', 'success');
    } catch (e: any) {
      notify(e.message, 'error');
    }
  }

  return (
    <>
      <div className="card p-4 mb-6 max-w-md">
        <label className="label">Fréquence d’inspection des chambres (jours)</label>
        <div className="flex gap-2">
          <input className="input" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
          <button disabled={days === String(settings.interval_days)} onClick={saveDays} className="btn-primary btn-md shrink-0">Enregistrer</button>
        </div>
        <p className="field-hint">Une chambre passe « en retard » quand son dernier rapport est plus ancien. 90 = une fois par trimestre.</p>
      </div>
      <h2 className="font-bold mb-1">Liste de contrôle des chambres</h2>
      <p className="text-sm text-ink-soft mb-4">
        Les points vérifiés dans chaque chambre. Les changements valent pour les prochains rapports ; les anciens restent tels quels.
      </p>
      {!items ? (
        <Loading />
      ) : (
        <ChecklistEditor
          initial={items}
          saveLabel="Enregistrer la liste"
          onSave={async (points) => {
            await insp.saveChecklist(points);
            notify('Liste de contrôle enregistrée. Elle s’applique aux prochains rapports.', 'success');
          }}
          notify={notify}
        />
      )}
    </>
  );
}

/* ---------- equipment & zones ------------------------------------------------ */

function EquipmentTab({ editId, notify }: { editId?: number; notify: Notify }) {
  const { data, error, reload } = useLoad(() => Promise.all([insp.equipmentList(), insp.zones(), insp.templates()]));
  const [zoneModal, setZoneModal] = useState<Partial<InspZone> | null>(null);
  const [eqModal, setEqModal] = useState<Partial<InspEquipmentSummary> | null>(null);

  // /settings/equipment/12 opens that equipment's form (from its page's "Modifier")
  useEffect(() => {
    if (!data || !editId) return;
    const e = data[0].find((x) => x.id === editId);
    if (e) setEqModal(e);
  }, [data, editId]);

  if (error) return <ErrorBox message={error} retry={reload} />;
  if (!data) return <Loading />;
  const [equipment, { zones, buildings }, templates] = data;
  const closeEq = () => {
    setEqModal(null);
    if (editId) go('settings/equipment');
  };

  return (
    <>
      <section className="mb-7">
        <div className="flex items-center gap-2 mb-2">
          <h2 className="font-bold flex-1">Zones techniques</h2>
          <button onClick={() => setZoneModal({ name: '', building_id: buildings[0]?.id ?? null })} className="btn-secondary btn-sm"><IconPlus size={14} /> Zone</button>
        </div>
        <p className="text-sm text-ink-soft mb-3">Les locaux où se trouvent les équipements : Chaufferie, Local piscine, Toiture…</p>
        {zones.length === 0 ? (
          <div className="card p-4 text-sm text-ink-soft">Aucune zone. Créez par exemple « Chaufferie ».</div>
        ) : (
          <div className="card divide-y divide-line">
            {zones.map((z) => (
              <div key={z.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="font-semibold flex-1">{z.name}</span>
                <span className="text-ink-faint">{z.building_name ?? ''}</span>
                <span className="text-ink-faint w-24 text-right">{z.equipment_count} équip.</span>
                <button onClick={() => setZoneModal(z)} className="btn-ghost btn-xs !px-1.5" title="Modifier"><IconEdit size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="flex items-center gap-2 mb-2">
          <h2 className="font-bold flex-1">Équipements suivis</h2>
          <button
            disabled={templates.length === 0}
            onClick={() => setEqModal({ name: '', area_id: zones[0]?.id ?? null, template_id: templates[0]?.id, category: 'pump' })}
            className="btn-primary btn-sm"
          >
            <IconPlus size={14} /> Équipement
          </button>
        </div>
        {templates.length === 0 && (
          <div className="card p-4 mb-3 text-sm text-ink-soft">
            Créez d’abord une liste de contrôle dans{' '}
            <button onClick={() => go('settings/models')} className="underline font-semibold">Listes des équipements</button>{' '}
            (ex. « Pompe de circulation »).
          </div>
        )}
        {equipment.length === 0 ? (
          <div className="card p-4 text-sm text-ink-soft">Aucun équipement suivi.</div>
        ) : (
          <div className="card divide-y divide-line">
            {equipment.map((e) => (
              <div key={e.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <div className="flex-1 min-w-0">
                  <div className="font-semibold truncate">{e.name}</div>
                  <div className="text-xs text-ink-faint truncate">{[e.code, e.area_name ?? 'Sans zone'].join(' · ')}</div>
                </div>
                <span className="badge-neutral hidden sm:inline-flex">{e.template_name}</span>
                <button onClick={() => setEqModal(e)} className="btn-ghost btn-xs !px-1.5" title="Modifier"><IconEdit size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </section>

      {zoneModal && (
        <ZoneModal zone={zoneModal} buildings={buildings} onClose={() => setZoneModal(null)} onSaved={() => { setZoneModal(null); reload(); }} notify={notify} />
      )}
      {eqModal && (
        <EquipmentModal
          eq={eqModal}
          zones={zones}
          templates={templates}
          onClose={closeEq}
          onSaved={(msg) => { closeEq(); reload(); notify(msg, 'success'); }}
          notify={notify}
        />
      )}
    </>
  );
}

function ZoneModal({ zone, buildings, onClose, onSaved, notify }: {
  zone: Partial<InspZone>; buildings: { id: number; name: string }[]; onClose: () => void; onSaved: () => void; notify: Notify;
}) {
  const [name, setName] = useState(zone.name ?? '');
  const [buildingId, setBuildingId] = useState<number | null>(zone.building_id ?? null);
  async function save() {
    try {
      await insp.saveZone({ id: zone.id, name, building_id: buildingId });
      onSaved();
    } catch (e: any) {
      notify(e.message, 'error');
    }
  }
  return (
    <Modal
      title={zone.id ? 'Modifier la zone' : 'Nouvelle zone'}
      onClose={onClose}
      footer={<div className="flex justify-end gap-2"><button onClick={onClose} className="btn-secondary btn-md">Annuler</button><button disabled={!name.trim()} onClick={save} className="btn-primary btn-md">Enregistrer</button></div>}
    >
      <label className="label">Nom</label>
      <input autoFocus className="input mb-3" placeholder="ex. Chaufferie" value={name} onChange={(e) => setName(e.target.value)} />
      {buildings.length > 0 && (
        <>
          <label className="label">Bâtiment</label>
          <select className="select" value={buildingId ?? ''} onChange={(e) => setBuildingId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">—</option>
            {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </>
      )}
    </Modal>
  );
}

function EquipmentModal({ eq, zones, templates, onClose, onSaved, notify }: {
  eq: Partial<InspEquipmentSummary>; zones: InspZone[]; templates: InspTemplate[]; onClose: () => void; onSaved: (msg: string) => void; notify: Notify;
}) {
  const [f, setF] = useState({
    name: eq.name ?? '', area_id: eq.area_id ?? null, template_id: eq.template_id ?? templates[0]?.id, category: eq.category ?? 'pump',
    brand: eq.brand ?? '', model: eq.model ?? '', serial_number: eq.serial_number ?? '', notes: eq.notes ?? '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: any) => setF({ ...f, [k]: v });

  async function save() {
    setBusy(true);
    try {
      await insp.saveEquipment({ id: eq.id, ...f });
      onSaved(eq.id ? 'Équipement modifié.' : 'Équipement ajouté au suivi.');
    } catch (e: any) {
      notify(e.message, 'error');
      setBusy(false);
    }
  }
  async function unfollow() {
    setBusy(true);
    try {
      await insp.unfollowEquipment(eq.id!);
      onSaved('Équipement retiré du suivi.');
    } catch (e: any) {
      notify(e.message, 'error');
      setBusy(false);
    }
  }

  return (
    <Modal
      title={eq.id ? `Modifier — ${eq.name}` : 'Nouvel équipement'}
      subtitle={eq.code}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          {eq.id && !eq.report_count && (
            <button disabled={busy} onClick={unfollow} className="btn-danger-soft btn-md" title="L’équipement reste dans la liste de l’hôtel">Retirer du suivi</button>
          )}
          <div className="flex-1" />
          <button onClick={onClose} className="btn-secondary btn-md">Annuler</button>
          <button disabled={busy || !f.name.trim() || !f.template_id} onClick={save} className="btn-primary btn-md">Enregistrer</button>
        </div>
      }
    >
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <label className="label">Nom</label>
          <input autoFocus className="input" placeholder="ex. Pompe de circulation P1" value={f.name} onChange={(e) => set('name', e.target.value)} />
        </div>
        <div>
          <label className="label">Zone</label>
          <select className="select" value={f.area_id ?? ''} onChange={(e) => set('area_id', e.target.value ? Number(e.target.value) : null)}>
            <option value="">Sans zone</option>
            {zones.map((z) => <option key={z.id} value={z.id}>{z.name}{z.building_name ? ` (${z.building_name})` : ''}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Liste de contrôle</label>
          <select className="select" value={f.template_id ?? ''} onChange={(e) => set('template_id', Number(e.target.value))}>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name} — tous les {t.interval_days} j</option>)}
          </select>
        </div>
        <div>
          <label className="label">Type</label>
          <select className="select" value={f.category} onChange={(e) => set('category', e.target.value)}>
            {Object.entries(EQUIPMENT_CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label className="label">N° de série</label>
          <input className="input" value={f.serial_number} onChange={(e) => set('serial_number', e.target.value)} />
        </div>
        <div>
          <label className="label">Marque</label>
          <input className="input" value={f.brand} onChange={(e) => set('brand', e.target.value)} />
        </div>
        <div>
          <label className="label">Modèle</label>
          <input className="input" value={f.model} onChange={(e) => set('model', e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Notes</label>
          <input className="input" placeholder="ex. Circuit chauffage bâtiment A" value={f.notes} onChange={(e) => set('notes', e.target.value)} />
        </div>
      </div>
      {!eq.id && <p className="field-hint mt-3">L’équipement est aussi ajouté à la liste des équipements de l’hôtel, avec un code EQ-…</p>}
    </Modal>
  );
}

/* ---------- checklist models for equipment ---------------------------------- */

function ModelsTab({ notify }: { notify: Notify }) {
  const { data, error, reload } = useLoad(() => insp.templates());
  const [open, setOpen] = useState<number | 'new' | null>(null);
  const [starter, setStarter] = useState<string | null>(null);

  if (error) return <ErrorBox message={error} retry={reload} />;
  if (!data) return <Loading />;

  return (
    <>
      <p className="text-sm text-ink-soft mb-4">
        Chaque équipement suit une de ces listes, qui fixe aussi la fréquence de contrôle. Plusieurs pompes identiques peuvent partager une liste ;
        une pompe particulière peut avoir la sienne.
      </p>
      <div className="space-y-2.5 mb-4">
        {data.map((t) =>
          open === t.id ? (
            <TemplateEditor key={t.id} template={t} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} notify={notify} />
          ) : (
            <button key={t.id} onClick={() => setOpen(t.id)} className="card w-full text-left px-4 py-3 flex items-center gap-3 hover:shadow-panel">
              <div className="flex-1 min-w-0">
                <div className="font-semibold">{t.name}</div>
                <div className="text-xs text-ink-faint">{t.items.length} points · tous les {t.interval_days} jours · {t.equipment_count} équipement(s)</div>
              </div>
              <IconChevronRight size={18} className="text-ink-faint" />
            </button>
          )
        )}
        {open === 'new' && starter && (
          <TemplateEditor
            template={{
              name: starter === 'Vide' ? '' : starter,
              interval_days: STARTERS[starter].interval,
              items: Object.entries(STARTERS[starter].groups).flatMap(([category, labels]) => labels.map((label) => ({ category, label }))),
            }}
            onClose={() => setOpen(null)}
            onSaved={() => { setOpen(null); reload(); }}
            notify={notify}
          />
        )}
      </div>
      {open !== 'new' && (
        <div className="card p-4">
          <div className="label">Nouvelle liste — partir de :</div>
          <div className="flex flex-wrap gap-2">
            {Object.keys(STARTERS).map((k) => (
              <button key={k} onClick={() => { setStarter(k); setOpen('new'); }} className="btn-secondary btn-sm"><IconPlus size={14} /> {k === 'Vide' ? 'Liste vide' : k}</button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function TemplateEditor({ template, onClose, onSaved, notify }: {
  template: Partial<InspTemplate> & { items: Point[] }; onClose: () => void; onSaved: () => void; notify: Notify;
}) {
  const [name, setName] = useState(template.name ?? '');
  const [days, setDays] = useState(String(template.interval_days ?? 30));
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function remove() {
    try {
      await insp.deleteTemplate(template.id!);
      notify('Liste supprimée.', 'info');
      onSaved();
    } catch (e: any) {
      notify(e.message, 'error');
      setConfirmDelete(false);
    }
  }

  return (
    <div className="card p-4 border-brand-500/40">
      <div className="grid sm:grid-cols-[1fr_10rem] gap-3 mb-4">
        <div>
          <label className="label">Nom de la liste</label>
          <input autoFocus={!template.id} className="input" placeholder="ex. Pompe de circulation" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="label">Contrôle tous les (jours)</label>
          <input className="input" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
        </div>
      </div>
      <ChecklistEditor
        initial={template.items}
        alwaysDirty={!template.id || name !== template.name || days !== String(template.interval_days)}
        saveLabel={template.id ? 'Enregistrer' : 'Créer la liste'}
        onSave={async (items) => {
          await insp.saveTemplate({ id: template.id, name, interval_days: Number(days), items });
          notify(template.id ? 'Liste enregistrée. Elle s’applique aux prochains rapports.' : 'Liste créée.', 'success');
          onSaved();
        }}
        extra={
          <>
            <button onClick={onClose} className="btn-ghost btn-sm">Fermer</button>
            {template.id && (
              <button onClick={() => setConfirmDelete(true)} className="btn-danger-soft btn-sm" title="Supprimer la liste"><IconTrash size={14} /></button>
            )}
          </>
        }
        notify={notify}
      />
      {confirmDelete && (
        <Modal
          title={`Supprimer la liste « ${template.name} » ?`}
          subtitle="Les rapports déjà faits gardent leurs points."
          onClose={() => setConfirmDelete(false)}
          footer={<div className="flex justify-end gap-2"><button onClick={() => setConfirmDelete(false)} className="btn-secondary btn-md">Annuler</button><button onClick={remove} className="btn-danger btn-md"><IconTrash size={16} /> Supprimer</button></div>}
        >
          <p className="text-sm text-ink-soft">Possible seulement si aucun équipement ne l’utilise.</p>
        </Modal>
      )}
    </div>
  );
}

/* ---------- checklist editor (categories → points) ---------------------------- */

function ChecklistEditor({ initial, onSave, saveLabel, extra, alwaysDirty, notify }: {
  initial: Point[];
  onSave: (items: Point[]) => Promise<void>;
  saveLabel: string;
  extra?: React.ReactNode;
  alwaysDirty?: boolean;
  notify: Notify;
}) {
  const [groups, setGroups] = useState(() => {
    const map = new Map<string, string[]>();
    for (const i of initial) {
      if (!map.has(i.category)) map.set(i.category, []);
      map.get(i.category)!.push(i.label);
    }
    return [...map.entries()].map(([category, labels]) => ({ category, labels }));
  });
  const [dirty, setDirty] = useState(false);
  const [openCat, setOpenCat] = useState<number | null>(0);
  const [busy, setBusy] = useState(false);
  const change = (g: typeof groups) => { setGroups(g); setDirty(true); };

  async function save() {
    setBusy(true);
    try {
      await onSave(groups.flatMap((g) => g.labels.map((label) => ({ category: g.category, label }))));
      setDirty(false);
    } catch (e: any) {
      notify(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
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
                      placeholder="Point à vérifier"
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
      <div className="flex flex-wrap gap-2">
        <button onClick={() => { change([...groups, { category: 'Nouvelle catégorie', labels: [''] }]); setOpenCat(groups.length); }} className="btn-secondary btn-sm"><IconPlus size={14} /> Catégorie</button>
        <div className="flex-1" />
        {extra}
        <button disabled={!(dirty || alwaysDirty) || busy} onClick={save} className="btn-primary btn-sm">{saveLabel}</button>
      </div>
    </>
  );
}
