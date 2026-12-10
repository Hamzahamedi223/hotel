/**
 * Entretien des chambres — preventive room inspections (server/inspections.ts,
 * src/pages/inspections/). Only the maintenance chief uses it ('inspection.manage').
 */

/**
 * Result of one checklist point:
 *  ok    — vérifié, rien à signaler
 *  fixed — un défaut trouvé et corrigé sur place
 *  todo  — un défaut qui reste à réparer (reste ouvert sur la chambre)
 *  na    — sans objet dans cette chambre
 */
export type ItemResult = 'ok' | 'fixed' | 'todo' | 'na';

export const RESULT_LABELS: Record<ItemResult, string> = {
  ok: 'Conforme',
  fixed: 'Corrigé',
  todo: 'À réparer',
  na: 'N/A',
};

export interface InspRoom {
  id: number;
  room_number: string;
  floor: string | null;
  building_name: string | null;
  room_type: string | null;
  notes: string | null;
}

export interface InspRoomSummary extends InspRoom {
  last_report_at: string | null;
  last_technician: string | null;
  report_count: number;
  open_issues: number;
  urgent_issues: number;
}

export interface ChecklistItem {
  id: number;
  category: string;
  label: string;
  sort: number;
}

export interface InspPhoto {
  id: number;
  url: string;
  item_id: number | null;
}

export interface ReportItem {
  id: number;
  category: string;
  label: string;
  result: ItemResult;
  note: string;
  urgent: number;
  resolved_at: string | null;
  resolved_by_name: string | null;
  resolved_note: string;
  resolved_by_report_id: number | null;
  photos: InspPhoto[];
}

/** What a report or a defect is about: a room, or a piece of equipment (room_* or equipment_* is set). */
export interface InspTarget {
  room_id: number | null;
  room_number: string | null;
  equipment_id: number | null;
  equipment_name: string | null;
  area_name: string | null;
}

export interface ReportSummary extends InspTarget {
  id: number;
  floor: string | null;
  building_name: string | null;
  created_at: string;
  technician_name: string;
  description: string;
  count_ok: number;
  count_fixed: number;
  count_todo: number;
  count_na: number;
  photo_count: number;
}

export interface ReportDetail extends ReportSummary {
  items: ReportItem[];
  photos: InspPhoto[];
}

/** An open (or resolved) "à réparer" point, with the room and report it came from. */
export interface Issue extends InspTarget {
  id: number;
  report_id: number;
  floor: string | null;
  category: string;
  label: string;
  note: string;
  urgent: number;
  created_at: string;
  technician_name: string;
  resolved_at: string | null;
  resolved_by_name: string | null;
  resolved_note: string;
  photos: InspPhoto[];
}

export interface InspSettings {
  hotel_name: string;
  /** a room is "en retard" when its last report is older than this */
  interval_days: number;
}

export interface InspStats {
  reports_this_month: number;
  rooms_this_month: number;
  equipment_this_month: number;
  resolved_this_month: number;
  by_technician: { full_name: string; reports: number; rooms: number }[];
  open_by_category: { category: string; count: number }[];
}

export interface NewReportItem {
  category: string;
  label: string;
  result: ItemResult;
  note?: string;
  urgent?: boolean;
  /** what inspections:uploadPhoto returned for each photo */
  photos?: string[];
}

export interface NewReport {
  /** one of the two */
  room_id?: number;
  equipment_id?: number;
  description: string;
  items: NewReportItem[];
  photos?: string[];
}

/** A checklist model for equipment (e.g. « Pompe de circulation »), with its own inspection interval. */
export interface InspTemplate {
  id: number;
  name: string;
  interval_days: number;
  items: { category: string; label: string }[];
  equipment_count: number;
}

/** A piece of equipment followed in Entretien (equipment table + its checklist model). */
export interface InspEquipment {
  id: number;
  code: string;
  name: string;
  category: string;
  area_id: number | null;
  area_name: string | null;
  building_name: string | null;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  notes: string | null;
  template_id: number;
  template_name: string;
  interval_days: number;
}

export interface InspEquipmentSummary extends InspEquipment {
  last_report_at: string | null;
  last_technician: string | null;
  report_count: number;
  open_issues: number;
  urgent_issues: number;
}

/** A technical zone (areas table): Chaufferie, Local piscine… */
export interface InspZone {
  id: number;
  name: string;
  building_id: number | null;
  building_name: string | null;
  equipment_count: number;
}

/** "Ch. 204" or "Pompe P1 · Chaufferie" */
export function targetLabel(t: InspTarget, short = false): string {
  if (t.room_number != null) return short ? `Ch. ${t.room_number}` : `Chambre ${t.room_number}`;
  return [t.equipment_name ?? 'Équipement', short ? null : t.area_name].filter(Boolean).join(' · ');
}

/** Where a report or defect lives in the app: the room's page or the equipment's page. */
export function targetPath(t: InspTarget): string {
  return t.room_id != null ? `room/${t.room_id}` : `eq/${t.equipment_id}`;
}
