import { create } from 'zustand';
import type {
  ChecklistItem, InspRoom, InspRoomSummary, InspSettings, InspStats, Issue, NewReport, ReportDetail, ReportSummary,
  InspEquipment, InspEquipmentSummary, InspTemplate, InspZone,
} from '../../../shared/inspections';

/** Typed calls to the inspections:* API (server/inspections.ts). */
const rpc = () => (window as any).api.inspections;

export const insp = {
  settings: (): Promise<InspSettings> => rpc().settings(),
  saveSettings: (s: { interval_days: number }): Promise<void> => rpc().saveSettings(s),
  rooms: (): Promise<InspRoomSummary[]> => rpc().rooms(),
  room: (id: number): Promise<{ room: InspRoom; reports: ReportSummary[]; issues: Issue[] }> => rpc().room(id),
  checklist: (): Promise<ChecklistItem[]> => rpc().checklist(),
  saveChecklist: (items: { category: string; label: string }[]): Promise<void> => rpc().saveChecklist(items),
  uploadPhoto: (dataUrl: string): Promise<string> => rpc().uploadPhoto(dataUrl),
  create: (r: NewReport): Promise<{ id: number }> => rpc().create(r),
  reports: (limit = 30): Promise<ReportSummary[]> => rpc().reports(limit),
  report: (id: number): Promise<ReportDetail> => rpc().report(id),
  remove: (id: number): Promise<void> => rpc().delete(id),
  issues: (status: 'open' | 'resolved' = 'open'): Promise<Issue[]> => rpc().issues(status),
  resolve: (id: number, note: string): Promise<void> => rpc().resolve(id, note),
  reopen: (id: number): Promise<void> => rpc().reopen(id),
  stats: (): Promise<InspStats> => rpc().stats(),

  equipmentList: (): Promise<InspEquipmentSummary[]> => rpc().equipmentList(),
  equipment: (id: number): Promise<{ equipment: InspEquipment; reports: ReportSummary[]; issues: Issue[] }> => rpc().equipment(id),
  equipmentChecklist: (id: number): Promise<ChecklistItem[]> => rpc().equipmentChecklist(id),
  saveEquipment: (e: Partial<InspEquipment>): Promise<{ id: number }> => rpc().saveEquipment(e),
  unfollowEquipment: (id: number): Promise<void> => rpc().unfollowEquipment(id),
  zones: (): Promise<{ zones: InspZone[]; buildings: { id: number; name: string }[] }> => rpc().zones(),
  saveZone: (z: { id?: number; name: string; building_id: number | null }): Promise<{ id: number }> => rpc().saveZone(z),
  templates: (): Promise<InspTemplate[]> => rpc().templates(),
  saveTemplate: (t: { id?: number; name: string; interval_days: number; items: { category: string; label: string }[] }): Promise<{ id: number }> => rpc().saveTemplate(t),
  deleteTemplate: (id: number): Promise<void> => rpc().deleteTemplate(id),
};

/** The inspection interval and hotel name, loaded once when the module opens. */
export const useInspSettings = create<{ settings: InspSettings; refresh: () => Promise<void> }>((set) => ({
  settings: { hotel_name: 'Hôtel', interval_days: 90 },
  refresh: async () => set({ settings: await insp.settings() }),
}));
