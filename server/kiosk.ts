import { all, get, run } from './db.js';
import { handlers } from './handlers.js';
import { issueKioskToken } from './auth.js';
import { storePhoto } from './photos.js';
import { notifyNewPanne } from './whatsapp.js';
import { audit, createPanne, addPannePhoto, settingsMap } from './services.js';
import { GUEST_PROBLEMS, hasPermission, OPEN_PANNE_STATUSES, type GuestProblem, type UserRole } from '../shared/types.js';

/**
 * Guest kiosk ("Borne client"): a tablet at the front desk where hotel guests
 * report a problem themselves. A staff member turns the tablet into a kiosk
 * (kiosk:start); from then on it only holds a kiosk token, which rpc.ts lets
 * through to kiosk:info and kiosk:report and nothing else.
 */

const LANG_LABELS: Record<string, string> = { fr: 'Français', en: 'English', ar: 'العربية', de: 'Deutsch' };

export async function kioskVersion(): Promise<string> {
  return (await get<{ value: string }>("SELECT value FROM settings WHERE key = 'kiosk_version'"))?.value ?? '0';
}

/** Whether the staff account that set the kiosk up may still run one. */
export async function kioskOwnerAllowed(userId: number): Promise<boolean> {
  const u = await get<{ role: UserRole; active: number }>('SELECT role, active FROM users WHERE id = ?', [userId]);
  return !!u?.active && hasPermission(u.role, 'kiosk.setup');
}

export function registerKioskHandlers() {
  /** Staff: turn this device into a kiosk. The browser then drops the staff session and keeps only this token. */
  handlers['kiosk:start'] = async (ctx) => {
    if (ctx.actorId == null || !(await kioskOwnerAllowed(ctx.actorId))) throw new Error('Permission refusée : borne client.');
    await audit(ctx.actorId, 'kiosk.start', null, null);
    return { token: issueKioskToken(ctx.actorId, await kioskVersion()) };
  };

  /** Admin: switch every kiosk tablet off (they show "borne désactivée" until a staff member sets them up again). */
  handlers['kiosk:revokeAll'] = async (ctx) => {
    const u = ctx.actorId == null ? null : await get<{ role: UserRole }>('SELECT role FROM users WHERE id = ?', [ctx.actorId]);
    if (!u || !hasPermission(u.role, 'settings.manage')) throw new Error('Permission refusée.');
    await run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', ['kiosk_version', String(Date.now())]);
    await audit(ctx.actorId, 'kiosk.revokeAll', 'settings', null);
  };

  /** Kiosk: what the guest screen needs — hotel name and the places a guest can pick. Nothing else leaves the server. */
  handlers['kiosk:info'] = async () => {
    const settings = await settingsMap();
    return {
      hotel_name: settings.company_name ?? '',
      rooms: await all('SELECT id, room_number FROM rooms ORDER BY room_number'),
      areas: await all('SELECT id, name FROM areas ORDER BY name'),
    };
  };

  /** Kiosk: a guest's report. Only a problem type and a place are required. */
  handlers['kiosk:report'] = async (ctx, input: any) => {
    const ownerId = ctx.actorId!;
    const problem = String(input?.problem ?? '') as GuestProblem;
    const def = GUEST_PROBLEMS[problem];
    if (!def) throw new Error('Choisissez le type de problème.');

    const roomId = Number(input?.room_id) || null;
    const areaId = roomId ? null : Number(input?.area_id) || null;
    const room = roomId ? await get<{ id: number; building_id: number | null }>('SELECT id, building_id FROM rooms WHERE id = ?', [roomId]) : null;
    const area = areaId ? await get<{ id: number; building_id: number | null }>('SELECT id, building_id FROM areas WHERE id = ?', [areaId]) : null;
    if (!room && !area) throw new Error('Choisissez votre chambre.');

    const details = String(input?.details ?? '').trim().slice(0, 1000);
    const guestName = String(input?.guest_name ?? '').trim().slice(0, 80);
    const lang = LANG_LABELS[String(input?.lang)] ? String(input.lang) : 'fr';

    // A guest who taps "send" twice, or comes back ten minutes later for the same thing,
    // gets the ticket already open instead of a duplicate.
    const placeClause = room ? 'room_id = ?' : 'area_id = ?';
    const dup = await get<{ ticket_number: string }>(
      `SELECT ticket_number FROM pannes
       WHERE ${placeClause} AND category = ? AND reported_by_role = 'guest'
         AND status IN (${OPEN_PANNE_STATUSES.map(() => '?').join(',')}) AND created_at >= now_txt(INTERVAL '-60 minutes')
       ORDER BY id DESC LIMIT 1`,
      [room?.id ?? area!.id, def.category, ...OPEN_PANNE_STATUSES]
    );
    if (dup) return { ticket_number: dup.ticket_number, duplicate: true };

    // a tablet anyone can walk up to: cap how fast it can open tickets
    const recent = (await get<{ c: number }>(
      "SELECT COUNT(*) c FROM pannes WHERE reported_by_role = 'guest' AND created_at >= now_txt(INTERVAL '-10 minutes')"
    ))!.c;
    if (Number(recent) >= 20) throw new Error('Trop de signalements en peu de temps. Merci de vous adresser à la réception.');

    const photoPath = input?.photo ? await storePhoto(String(input.photo)) : null;
    const description = [
      details || def.label,
      `— Client${guestName ? ` : ${guestName}` : ''} · borne réception${lang !== 'fr' ? ` · langue : ${LANG_LABELS[lang]}` : ''}`,
    ].join('\n');

    const created = await createPanne({
      title: `${def.label} (client)`,
      description,
      category: def.category,
      problem_kind: def.kind,
      priority: 'high',
      guest_impact: 'minor',
      location_type: room ? 'room' : 'area',
      room_id: room?.id ?? null,
      area_id: area?.id ?? null,
      building_id: (room ?? area)!.building_id,
      reported_by_role: 'guest',
      user_id: ownerId,
    });
    let panne = created.panne;
    if (photoPath) panne = (await addPannePhoto({ panne_id: panne.id, file_path: photoPath, stage: 'before', user_id: ownerId })).panne;
    await notifyNewPanne(panne, photoPath, ownerId);
    return { ticket_number: panne.ticket_number, duplicate: false };
  };
}
