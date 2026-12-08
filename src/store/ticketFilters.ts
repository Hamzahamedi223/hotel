import { create } from 'zustand';

/**
 * The ticket list's filters. Kept in a store, not in the page, so they survive
 * going to another page and back, and so the dashboard can open the list
 * already filtered (e.g. "tickets of this technician").
 */
export interface TicketFilters {
  scope: string; // 'open' | 'done' | '' (all)
  priority: string;
  department: string;
  fixedBy: string; // user id: assigned to, or marked it resolved
  assignedBy: string; // user id who assigned it
  reportedBy: string; // user id who reported it
  unassigned: boolean;
  dateField: 'created' | 'resolved';
  dateFrom: string; // YYYY-MM-DD
  dateTo: string;
}

export const DEFAULT_TICKET_FILTERS: TicketFilters = {
  scope: 'open',
  priority: '',
  department: '',
  fixedBy: '',
  assignedBy: '',
  reportedBy: '',
  unassigned: false,
  dateField: 'created',
  dateFrom: '',
  dateTo: '',
};

/** How many of the panel's filters (not the scope tabs) are set, for the badge on the "Filtres" button. */
export function activeFilterCount(f: TicketFilters) {
  return [f.priority, f.department, f.fixedBy, f.assignedBy, f.reportedBy, f.unassigned, f.dateFrom || f.dateTo].filter(Boolean).length;
}

interface TicketFilterState {
  filters: TicketFilters;
  set: (patch: Partial<TicketFilters>) => void;
  /** Replace everything with the defaults plus `patch` (used by the dashboard's shortcuts). */
  reset: (patch?: Partial<TicketFilters>) => void;
}

export const useTicketFilters = create<TicketFilterState>((set) => ({
  filters: DEFAULT_TICKET_FILTERS,
  set: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
  reset: (patch = {}) => set({ filters: { ...DEFAULT_TICKET_FILTERS, ...patch } }),
}));
