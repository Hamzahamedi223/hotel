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

export interface ReportSummary {
  id: number;
  room_id: number;
  room_number: string;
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
export interface Issue {
  id: number;
  report_id: number;
  room_id: number;
  room_number: string;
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
  room_id: number;
  description: string;
  items: NewReportItem[];
  photos?: string[];
}
