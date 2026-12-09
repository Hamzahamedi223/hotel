import { useEffect, useState } from 'react';
import { useAuthStore } from './store/authStore';
import { useLookups } from './store/lookupsStore';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import PannesPage from './pages/PannesPage';
import HotelPage from './pages/HotelPage';
import EquipmentPage from './pages/EquipmentPage';
import MaintenancePage from './pages/MaintenancePage';
import InventoryPage from './pages/InventoryPage';
import ContractorsPage from './pages/ContractorsPage';
import ReportsPage from './pages/ReportsPage';
import UsersPage from './pages/UsersPage';
import AuditLogPage from './pages/AuditLogPage';
import ArchivesPage from './pages/ArchivesPage';
import SettingsPage from './pages/SettingsPage';
import KioskPage from './pages/KioskPage';
import SimpleStaffApp from './pages/SimpleStaffApp';
import InspectionsPage from './pages/inspections/InspectionsPage';
import Modal from './components/Modal';
import ChangePasswordModal from './components/ChangePasswordModal';
import { useToast, ToastHost } from './components/Toast';
import { loadKioskToken, saveKioskToken } from './lib/api';
import Drawer, { ADVANCED_VIEWS, type View } from './components/Drawer';
import { useSimpleMode } from './lib/mode';
import { IconClipboardList, IconMenu, IconSun, IconMoon, IconLogOut, IconArrowLeft, IconLayoutDashboard, IconWrench, IconKey, IconBed } from './components/icons';
import { applyTheme, getPreferredTheme, type Theme } from './lib/theme';
import { startLiveSync, stopLiveSync, useLiveTick } from './lib/live';
import { ROLE_LABELS, hasPermission } from '../shared/types';

/** Floor staff: big-button phone screen (src/pages/SimpleStaffApp.tsx) instead of the full app. */
const SIMPLE_ROLES: string[] = ['housekeeping', 'technician', 'it'];

const TITLES: Record<View, string> = {
  dashboard: 'Tableau de bord',
  pannes: 'Livre de panne',
  hotel: 'Bâtiments & chambres',
  equipment: 'Équipements',
  maintenance: 'Maintenance préventive',
  inspections: 'Entretien des chambres',
  inventory: 'Stock & pièces',
  contractors: 'Prestataires',
  reports: 'Rapports',
  audit: "Journal d'audit",
  archives: 'Archives',
  users: 'Utilisateurs',
  settings: 'Réglages',
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

export default function App() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const refreshLookups = useLookups((s) => s.refresh);
  const [view, setView] = useState<View>('pannes');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => getPreferredTheme());
  const [kiosk, setKiosk] = useState(() => loadKioskToken() != null);
  const [kioskConfirm, setKioskConfirm] = useState(false);
  const [kioskError, setKioskError] = useState<string | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const { toast, show } = useToast();

  const tick = useLiveTick();
  const simple = useSimpleMode();
  // an admin switched to Mode simple while someone was on a hidden page
  useEffect(() => {
    if (simple && ADVANCED_VIEWS.includes(view)) setView('pannes');
  }, [simple, view]);
  useEffect(() => {
    if (user) refreshLookups();
    else setView('pannes');
  }, [user, refreshLookups, tick]);
  useEffect(() => {
    if (!user) return;
    startLiveSync();
    return stopLiveSync;
  }, [user]);

  useEffect(() => {
    if (!userMenuOpen) return;
    const close = () => setUserMenuOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [userMenuOpen]);

  function toggleTheme() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
  }

  if (kiosk) {
    return (
      <KioskPage
        onExit={() => {
          saveKioskToken(null);
          setKiosk(false);
          setView('pannes');
        }}
      />
    );
  }
  if (!user) return <LoginPage />;
  // housekeeping and the maintenance / IT teams get the simple phone screen, nothing else
  if (SIMPLE_ROLES.includes(user.role)) return <SimpleStaffApp />;

  /** The staff session is dropped: whoever uses the tablet next only gets the guest screen. */
  async function startKiosk() {
    setKioskError(null);
    try {
      const { token } = await window.api.kiosk.start();
      saveKioskToken(token);
      setKioskConfirm(false);
      setDrawerOpen(false);
      logout();
      setKiosk(true);
    } catch (e: any) {
      setKioskError(e.message);
    }
  }

  function go(v: View) {
    setView(v);
    setDrawerOpen(false);
  }

  const isHome = view === 'pannes';

  return (
    <div className="h-[100dvh] flex flex-col bg-canvas text-ink print-plain">
      <div className="flex-1 min-h-0 flex flex-col md:flex-row print-plain">
        <aside className="no-print order-last md:order-none shrink-0 bg-surface border-t md:border-t-0 md:border-r border-line flex md:flex-col items-center justify-around md:justify-start px-2 md:px-0 py-1.5 md:py-3 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:w-16 gap-1.5 z-30">
          <div className="hidden md:flex w-9 h-9 rounded-lg bg-brand-600 text-white items-center justify-center mb-2 select-none">
            <IconWrench size={18} />
          </div>
          <RailButton active={isHome} onClick={() => setView('pannes')} icon={IconClipboardList} label="Livre de panne" />
          <RailButton active={view === 'dashboard'} onClick={() => setView('dashboard')} icon={IconLayoutDashboard} label="Tableau de bord" />
          {hasPermission(user.role, 'inspection.manage') && (
            <RailButton active={view === 'inspections'} onClick={() => setView('inspections')} icon={IconBed} label="Entretien des chambres" />
          )}
          <RailButton active={!isHome && view !== 'dashboard' && view !== 'inspections'} onClick={() => setDrawerOpen(true)} icon={IconMenu} label="Menu" />
          <div className="hidden md:block flex-1" />
          <RailButton onClick={toggleTheme} icon={theme === 'dark' ? IconSun : IconMoon} label={theme === 'dark' ? 'Mode clair' : 'Mode sombre'} />
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setUserMenuOpen((v) => !v)}
              className="w-10 h-10 rounded-lg bg-surface-alt hover:bg-line-strong/40 flex items-center justify-center text-xs font-bold text-ink-soft mt-1 transition-colors"
              title={user.full_name}
            >
              {initials(user.full_name)}
            </button>
            {userMenuOpen && (
              <div className="absolute bottom-full right-0 mb-2 md:mb-0 md:bottom-0 md:right-auto md:left-full md:ml-2 w-56 card p-1.5 z-50 shadow-float">
                <div className="px-2.5 py-2 border-b border-line mb-1">
                  <div className="text-sm font-semibold truncate">{user.full_name}</div>
                  <div className="text-xs text-ink-faint">{ROLE_LABELS[user.role] ?? user.role}</div>
                </div>
                <button
                  onClick={() => {
                    setUserMenuOpen(false);
                    setPwOpen(true);
                  }}
                  className="nav-item w-full"
                >
                  <IconKey size={16} /> Changer mon mot de passe
                </button>
                <button onClick={logout} className="nav-item w-full !text-red-600 dark:!text-red-400 hover:!bg-red-500/10">
                  <IconLogOut size={16} /> Déconnexion
                </button>
              </div>
            )}
          </div>
        </aside>

        <main className="flex-1 min-w-0 overflow-hidden flex flex-col print-plain">
          {!isHome && (
            <div className="no-print h-14 shrink-0 border-b border-line bg-surface flex items-center gap-3 px-3 md:px-5">
              <button onClick={() => setView('pannes')} className="btn-ghost btn-sm !px-2.5">
                <IconArrowLeft size={16} />
                <span className="hidden sm:inline">Livre de panne</span>
              </button>
              <div className="w-px h-5 bg-line" />
              <h1 className="text-sm font-bold tracking-tight truncate">{TITLES[view]}</h1>
            </div>
          )}
          <div className="flex-1 overflow-hidden print-plain">
            {view === 'pannes' && <PannesPage onOpenMenu={() => setDrawerOpen(true)} onNavigate={go} />}
            {view === 'dashboard' && <DashboardPage onNavigate={go} />}
            {view === 'hotel' && <HotelPage />}
            {view === 'equipment' && <EquipmentPage />}
            {view === 'maintenance' && <MaintenancePage />}
            {view === 'inspections' && hasPermission(user.role, 'inspection.manage') && <InspectionsPage />}
            {view === 'inventory' && <InventoryPage />}
            {view === 'contractors' && <ContractorsPage />}
            {view === 'reports' && <ReportsPage />}
            {view === 'users' && <UsersPage />}
            {view === 'audit' && <AuditLogPage />}
            {view === 'archives' && <ArchivesPage />}
            {view === 'settings' && <SettingsPage />}
          </div>
        </main>

        {drawerOpen && (
          <Drawer
            role={user.role}
            current={view}
            onSelect={go}
            onClose={() => setDrawerOpen(false)}
            onKiosk={() => {
              setDrawerOpen(false);
              setKioskConfirm(true);
            }}
          />
        )}
        {kioskConfirm && (
          <Modal
            title="Passer en borne client ?"
            subtitle="Pour la tablette posée à la réception"
            onClose={() => setKioskConfirm(false)}
            footer={
              <div className="flex justify-end gap-2">
                <button onClick={() => setKioskConfirm(false)} className="btn-ghost btn-md">Annuler</button>
                <button onClick={startKiosk} className="btn-primary btn-md">Activer la borne</button>
              </div>
            }
          >
            <div className="space-y-2 text-sm text-ink-soft">
              <p>Cet appareil affichera uniquement l’écran client : les clients choisissent le problème, leur chambre, et envoient. Le ticket arrive dans le livre de panne et l’équipe est prévenue sur WhatsApp.</p>
              <p>Votre session sera fermée sur cet appareil. Pour revenir à l’application, touchez « Personnel » en bas de l’écran et connectez-vous.</p>
              {kioskError && <p className="text-red-600 dark:text-red-400">{kioskError}</p>}
            </div>
          </Modal>
        )}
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
    </div>
  );
}

function RailButton({
  icon: Icon,
  label,
  active,
  onClick,
}: {
  icon: (p: any) => JSX.Element;
  label: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      className={`w-10 h-10 rounded-lg flex items-center justify-center transition-colors ${
        active ? 'bg-brand-600 text-white' : 'text-ink-soft hover:bg-surface-alt hover:text-ink'
      }`}
    >
      <Icon size={19} />
    </button>
  );
}
