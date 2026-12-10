import { useEffect } from 'react';
import { useToast, ToastHost } from '../../components/Toast';
import { IconBed, IconAlertTriangle, IconLayoutDashboard, IconSettings, IconWrench } from '../../components/icons';
import { useInspSettings } from './api';
import { useInspRoute, go, clearInspRoute } from './nav';
import RoomsPage from './RoomsPage';
import RoomPage from './RoomPage';
import ReportFormPage from './ReportFormPage';
import ReportPage from './ReportPage';
import IssuesPage from './IssuesPage';
import FollowUpPage from './FollowUpPage';
import SettingsPage from './SettingsPage';
import EquipmentListPage from './EquipmentListPage';
import EquipmentPage from './EquipmentPage';

const TABS = [
  { key: 'rooms', label: 'Chambres', icon: IconBed },
  { key: 'equipment', label: 'Équipements', icon: IconWrench },
  { key: 'issues', label: 'À réparer', icon: IconAlertTriangle },
  { key: 'suivi', label: 'Suivi', icon: IconLayoutDashboard },
  { key: 'settings', label: 'Réglages', icon: IconSettings },
];

/**
 * Entretien des chambres: the maintenance chief's preventive room inspections
 * (shown only with the 'inspection.manage' permission; the server checks it too).
 */
export default function InspectionsPage() {
  const route = useInspRoute();
  const { toast, show } = useToast();
  const refreshSettings = useInspSettings((s) => s.refresh);

  useEffect(() => {
    refreshSettings().catch((e) => show(e.message, 'error'));
    return clearInspRoute;
  }, [refreshSettings, show]);

  // back to the top when the page changes
  useEffect(() => {
    document.getElementById('insp-page')?.scrollTo(0, 0);
  }, [route.join('/')]);

  const [section = 'rooms', id, sub] = route;
  let page: JSX.Element;
  if (section === 'room' && id && sub === 'new') page = <ReportFormPage target={{ kind: 'room', id: Number(id) }} notify={show} />;
  else if (section === 'eq' && id && sub === 'new') page = <ReportFormPage target={{ kind: 'eq', id: Number(id) }} notify={show} />;
  else if (section === 'eq' && id) page = <EquipmentPage equipmentId={Number(id)} notify={show} />;
  else if (section === 'equipment') page = <EquipmentListPage />;
  else if (section === 'room' && id) page = <RoomPage roomId={Number(id)} notify={show} />;
  else if (section === 'report' && id) page = <ReportPage reportId={Number(id)} notify={show} />;
  else if (section === 'issues') page = <IssuesPage notify={show} />;
  else if (section === 'suivi') page = <FollowUpPage />;
  else if (section === 'settings') page = <SettingsPage tab={id} editId={sub ? Number(sub) : undefined} notify={show} />;
  else page = <RoomsPage />;

  const active = section === 'room' || section === 'report' ? 'rooms' : section === 'eq' ? 'equipment' : section;

  return (
    <div className="h-full flex flex-col print-plain">
      <div className="shrink-0 border-b border-line bg-surface px-2 md:px-5 flex gap-1 overflow-x-auto [scrollbar-width:none] no-print">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => go(t.key)}
            className={`flex items-center gap-1.5 px-3 py-2.5 text-sm font-semibold border-b-2 -mb-px whitespace-nowrap ${
              active === t.key ? 'border-brand-600 text-brand-600 dark:text-brand-400' : 'border-transparent text-ink-soft hover:text-ink'
            }`}
          >
            <t.icon size={16} /> {t.label}
          </button>
        ))}
      </div>
      <div id="insp-page" className="flex-1 overflow-y-auto scrollbar-thin print-plain">
        <div className="max-w-5xl mx-auto px-4 md:px-8 pt-5 md:pt-8">
          {page}
          <div className="h-6" />
        </div>
      </div>
      <ToastHost toast={toast} />
    </div>
  );
}
