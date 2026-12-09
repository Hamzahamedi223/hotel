import { all, get, run, transaction } from './db.js';
import { audit, settingsMap } from './services.js';
import { storePhoto, isStoredPhotoUrl, deletePhotoFiles } from './photos.js';
import { hasPermission } from '../shared/types.js';
import type { UserRole } from '../shared/types.js';
import type { ItemResult, NewReport, InspSettings } from '../shared/inspections.js';
import type { Handler } from './handlers.js';

/**
 * Entretien des chambres: preventive room inspections, for the maintenance
 * chief only ('inspection.manage'). Each visit to a room is a report — a
 * checklist with a result per point, notes and photos. Points found
 * "à réparer" stay open on the room until someone marks them repaired, or a
 * later report finds the same point OK.
 *
 * Uses the hotel's own rooms and users; its data is in the insp_* tables.
 */

const DEFAULT_CHECKLIST: Record<string, string[]> = {
  Climatisation: ['Filtre nettoyé', 'Froid / chaud fonctionne', 'Télécommande / thermostat', 'Écoulement des condensats'],
  Électricité: ['Éclairage et ampoules', 'Prises et interrupteurs', 'Lampes de chevet / liseuses'],
  Plomberie: ['Robinetterie (fuites, pression)', 'Chasse d’eau', 'Évacuations lavabo / douche / baignoire', 'Eau chaude'],
  'Salle de bain': ['Joints silicone', 'Carrelage / faïence', 'Miroir et accessoires', 'Extracteur / ventilation'],
  'Menuiserie & serrurerie': ['Porte d’entrée et serrure', 'Fenêtres / baie vitrée', 'Placards et tiroirs', 'Rideaux / volets'],
  'Murs, sols, plafond': ['Peinture', 'Sol / moquette', 'Plafond (humidité, fissures)'],
  Équipements: ['TV et télécommande', 'Téléphone', 'Minibar / réfrigérateur', 'Coffre-fort', 'Sèche-cheveux'],
  Sécurité: ['Détecteur de fumée', 'Plan d’évacuation affiché', 'Judas / chaîne de porte'],
};

const INTERVAL_KEY = 'inspection_interval_days';
const RESULTS: ItemResult[] = ['ok', 'fixed', 'todo', 'na'];
const MAX_ITEM_PHOTOS = 3;
const MAX_REPORT_PHOTOS = 8;

const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const nowIso = () => new Date().toISOString();

async function requireInspector(actorId: number | null) {
  const user = actorId == null ? undefined : await get<{ role: UserRole; active: number }>('SELECT role, active FROM users WHERE id = ?', [actorId]);
  if (!user || !user.active) throw new Error('Utilisateur invalide ou désactivé.');
  if (!hasPermission(user.role, 'inspection.manage')) throw new Error('Réservé au responsable maintenance.');
  return actorId!;
}

async function inspSettings(): Promise<InspSettings> {
  const s = await settingsMap();
  return { hotel_name: s.hotel_name || s.company_name || 'Hôtel', interval_days: Number(s[INTERVAL_KEY]) || 90 };
}

async function ensureChecklist() {
  if ((await get<{ c: number }>('SELECT COUNT(*) c FROM insp_checklist'))!.c > 0) return;
  await transaction(async () => {
    await run('SELECT pg_advisory_xact_lock(hashtext(?))', ['insp_checklist']);
    if ((await get<{ c: number }>('SELECT COUNT(*) c FROM insp_checklist'))!.c > 0) return;
    let sort = 0;
    for (const [category, labels] of Object.entries(DEFAULT_CHECKLIST)) {
      for (const label of labels) await run('INSERT INTO insp_checklist (category, label, sort) VALUES (?,?,?)', [category, label, sort++]);
    }
  });
}

async function photosFor(where: string, params: any[]) {
  return (await all<{ id: number; file_path: string; item_id: number | null }>(
    `SELECT id, file_path, item_id FROM insp_photos WHERE ${where} ORDER BY id`, params
  )).map((p) => ({ id: p.id, url: p.file_path, item_id: p.item_id }));
}

async function withPhotos<T extends { id: number }>(issues: T[]) {
  if (!issues.length) return [];
  const photos = await photosFor(`item_id IN (${issues.map(() => '?').join(',')})`, issues.map((i) => i.id));
  return issues.map((i) => ({ ...i, photos: photos.filter((p) => p.item_id === i.id) }));
}

/** A photo the client already sent through inspections:uploadPhoto (or, without storage, the data URL itself). */
async function acceptPhoto(p: unknown): Promise<string> {
  if (typeof p === 'string' && p.startsWith('data:')) return storePhoto(p);
  if (isStoredPhotoUrl(p)) return p as string;
  throw new Error('Photo invalide : renvoyez-la.');
}

const REPORT_SUMMARY_SQL = `
  SELECT rp.id, rp.room_id, r.room_number, r.floor, b.name AS building_name, rp.created_at, rp.description,
         u.full_name AS technician_name,
         (SELECT COUNT(*) FROM insp_items i WHERE i.report_id = rp.id AND i.result = 'ok') AS count_ok,
         (SELECT COUNT(*) FROM insp_items i WHERE i.report_id = rp.id AND i.result = 'fixed') AS count_fixed,
         (SELECT COUNT(*) FROM insp_items i WHERE i.report_id = rp.id AND i.result = 'todo') AS count_todo,
         (SELECT COUNT(*) FROM insp_items i WHERE i.report_id = rp.id AND i.result = 'na') AS count_na,
         (SELECT COUNT(*) FROM insp_photos p WHERE p.report_id = rp.id) AS photo_count
  FROM insp_reports rp
  JOIN rooms r ON r.id = rp.room_id
  LEFT JOIN buildings b ON b.id = r.building_id
  JOIN users u ON u.id = rp.technician_id`;

const ISSUE_SQL = `
  SELECT i.id, i.report_id, rp.room_id, r.room_number, r.floor, i.category, i.label, i.note, i.urgent,
         rp.created_at, u.full_name AS technician_name,
         i.resolved_at, ru.full_name AS resolved_by_name, i.resolved_note
  FROM insp_items i
  JOIN insp_reports rp ON rp.id = i.report_id
  JOIN rooms r ON r.id = rp.room_id
  JOIN users u ON u.id = rp.technician_id
  LEFT JOIN users ru ON ru.id = i.resolved_by
  WHERE i.result = 'todo'`;

export function registerInspectionHandlers(handlers: Record<string, Handler>) {
  const handle = (name: string, fn: (actorId: number, ...args: any[]) => Promise<any>) => {
    handlers[`inspections:${name}`] = async (ctx, ...args) => fn(await requireInspector(ctx.actorId), ...args);
  };

  handle('settings', async () => inspSettings());

  handle('saveSettings', async (actorId, input: { interval_days: number }) => {
    const days = Math.floor(Number(input?.interval_days));
    if (!(days >= 1 && days <= 730)) throw new Error('Fréquence entre 1 et 730 jours.');
    await run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [INTERVAL_KEY, String(days)]);
    await audit(actorId, 'inspection.settings', 'settings', null, { interval_days: days });
  });

  /* ---------- rooms ---------- */

  handle('rooms', async () =>
    all(`
      SELECT r.id, r.room_number, r.floor, r.room_type, r.notes, b.name AS building_name,
        last.created_at AS last_report_at, last.full_name AS last_technician,
        (SELECT COUNT(*) FROM insp_reports WHERE room_id = r.id) AS report_count,
        (SELECT COUNT(*) FROM insp_items i JOIN insp_reports rp ON rp.id = i.report_id
          WHERE rp.room_id = r.id AND i.result = 'todo' AND i.resolved_at IS NULL) AS open_issues,
        (SELECT COUNT(*) FROM insp_items i JOIN insp_reports rp ON rp.id = i.report_id
          WHERE rp.room_id = r.id AND i.result = 'todo' AND i.resolved_at IS NULL AND i.urgent = 1) AS urgent_issues
      FROM rooms r
      LEFT JOIN buildings b ON b.id = r.building_id
      LEFT JOIN LATERAL (
        SELECT rp.created_at, u.full_name FROM insp_reports rp JOIN users u ON u.id = rp.technician_id
        WHERE rp.room_id = r.id ORDER BY rp.created_at DESC LIMIT 1
      ) last ON TRUE
      ORDER BY b.name NULLS FIRST,
        CASE WHEN r.floor ~ '^[0-9]+$' THEN CAST(r.floor AS INTEGER) END NULLS LAST, r.floor,
        CASE WHEN r.room_number ~ '^[0-9]+$' THEN CAST(r.room_number AS INTEGER) END NULLS LAST, r.room_number`)
  );

  handle('room', async (_actorId, id: number) => {
    const room = await get(
      'SELECT r.id, r.room_number, r.floor, r.room_type, r.notes, b.name AS building_name FROM rooms r LEFT JOIN buildings b ON b.id = r.building_id WHERE r.id = ?',
      [Number(id)]
    );
    if (!room) throw new Error('Chambre introuvable.');
    const reports = await all(`${REPORT_SUMMARY_SQL} WHERE rp.room_id = ? ORDER BY rp.created_at DESC`, [Number(id)]);
    const issues = await withPhotos(await all(`${ISSUE_SQL} AND rp.room_id = ? AND i.resolved_at IS NULL ORDER BY i.urgent DESC, rp.created_at`, [Number(id)]));
    return { room, reports, issues };
  });

  /* ---------- checklist ---------- */

  handle('checklist', async () => {
    await ensureChecklist();
    return all('SELECT * FROM insp_checklist ORDER BY sort, id');
  });

  handle('saveChecklist', async (actorId, items: { category: string; label: string }[]) => {
    const clean = (Array.isArray(items) ? items : [])
      .map((i) => ({ category: str(i?.category, 80) || 'Divers', label: str(i?.label, 200) }))
      .filter((i) => i.label);
    if (!clean.length) throw new Error('La liste de contrôle ne peut pas être vide.');
    if (clean.length > 300) throw new Error('300 points maximum.');
    await transaction(async () => {
      await run('DELETE FROM insp_checklist');
      for (const [sort, i] of clean.entries()) await run('INSERT INTO insp_checklist (category, label, sort) VALUES (?,?,?)', [i.category, i.label, sort]);
    });
    await audit(actorId, 'inspection.checklist', null, null, { points: clean.length });
  });

  /* ---------- reports ---------- */

  /**
   * One photo at a time, before the report itself: a whole report's photos
   * in one request would go over the hosting's request size limit.
   */
  handle('uploadPhoto', async (_actorId, dataUrl: string) => storePhoto(dataUrl));

  handle('create', async (actorId, b: NewReport) => {
    const room = await get<{ id: number; room_number: string }>('SELECT id, room_number FROM rooms WHERE id = ?', [Number(b?.room_id)]);
    if (!room) throw new Error('Chambre introuvable.');
    const items = Array.isArray(b.items) ? b.items : [];
    if (!items.length) throw new Error('Le rapport ne contient aucun point de contrôle.');
    if (items.length > 300) throw new Error('Trop de points dans le rapport.');
    for (const it of items) {
      if (!RESULTS.includes(it?.result)) throw new Error(`Résultat manquant pour « ${str(it?.label, 80)} ».`);
      if (!str(it.label, 200)) throw new Error('Un point de contrôle n’a pas de nom.');
      if (it.result === 'todo' && !str(it.note)) throw new Error(`Décrivez le défaut : « ${str(it.label, 80)} ».`);
    }

    // photos are checked (and, without storage, stored) before anything is written
    const itemPhotos = await Promise.all(
      items.map((it) => (it.result === 'fixed' || it.result === 'todo' ? Promise.all((it.photos ?? []).slice(0, MAX_ITEM_PHOTOS).map(acceptPhoto)) : []))
    );
    const generalPhotos = await Promise.all((b.photos ?? []).slice(0, MAX_REPORT_PHOTOS).map(acceptPhoto));

    const id = await transaction(async () => {
      const at = nowIso();
      const { lastInsertRowid: reportId } = await run(
        'INSERT INTO insp_reports (room_id, technician_id, description, created_at) VALUES (?,?,?,?)',
        [room.id, actorId, str(b.description, 5000), at]
      );
      for (const [sort, it] of items.entries()) {
        const category = str(it.category, 80) || 'Divers';
        const label = str(it.label, 200);
        const note = it.result === 'ok' || it.result === 'na' ? '' : str(it.note);
        const { lastInsertRowid: itemId } = await run(
          'INSERT INTO insp_items (report_id, category, label, result, note, urgent, sort) VALUES (?,?,?,?,?,?,?)',
          [reportId, category, label, it.result, note, it.result === 'todo' && it.urgent ? 1 : 0, sort]
        );
        for (const p of itemPhotos[sort]) {
          await run('INSERT INTO insp_photos (report_id, item_id, file_path, created_at) VALUES (?,?,?,?)', [reportId, itemId, p, at]);
        }
        // the same point found OK (or fixed) today closes what earlier reports left "à réparer"
        if (it.result === 'ok' || it.result === 'fixed') {
          await run(
            `UPDATE insp_items SET resolved_at = ?, resolved_by = ?, resolved_by_report_id = ?, resolved_note = ?
             WHERE result = 'todo' AND resolved_at IS NULL AND category = ? AND label = ?
               AND report_id IN (SELECT id FROM insp_reports WHERE room_id = ? AND id <> ?)`,
            [at, actorId, reportId, `Vérifié ${it.result === 'fixed' ? 'et corrigé ' : ''}lors du rapport n° ${reportId}`, category, label, room.id, reportId]
          );
        }
      }
      for (const p of generalPhotos) {
        await run('INSERT INTO insp_photos (report_id, item_id, file_path, created_at) VALUES (?,?,?,?)', [reportId, null, p, at]);
      }
      return reportId;
    });
    await audit(actorId, 'inspection.create', 'room', room.id, { report: id, room: room.room_number });
    return { id };
  });

  handle('reports', async (_actorId, limit = 30) => all(`${REPORT_SUMMARY_SQL} ORDER BY rp.created_at DESC LIMIT ?`, [Math.min(200, Number(limit) || 30)]));

  handle('report', async (_actorId, id: number) => {
    const report = await get<any>(`${REPORT_SUMMARY_SQL} WHERE rp.id = ?`, [Number(id)]);
    if (!report) throw new Error('Rapport introuvable.');
    const photos = await photosFor('report_id = ?', [report.id]);
    const items = (await all<any>(
      `SELECT i.id, i.category, i.label, i.result, i.note, i.urgent, i.resolved_at, i.resolved_note, i.resolved_by_report_id,
              ru.full_name AS resolved_by_name
       FROM insp_items i LEFT JOIN users ru ON ru.id = i.resolved_by
       WHERE i.report_id = ? ORDER BY i.sort, i.id`,
      [report.id]
    )).map((i) => ({ ...i, photos: photos.filter((p) => p.item_id === i.id) }));
    return { ...report, items, photos: photos.filter((p) => p.item_id == null) };
  });

  /** For a report made by mistake. Points it had closed open again. */
  handle('delete', async (actorId, id: number) => {
    const report = await get<{ id: number; room_id: number }>('SELECT id, room_id FROM insp_reports WHERE id = ?', [Number(id)]);
    if (!report) throw new Error('Rapport introuvable.');
    const files = (await all<{ file_path: string }>('SELECT file_path FROM insp_photos WHERE report_id = ?', [report.id])).map((p) => p.file_path);
    await transaction(async () => {
      await run(
        `UPDATE insp_items SET resolved_at = NULL, resolved_by = NULL, resolved_note = '', resolved_by_report_id = NULL
         WHERE resolved_by_report_id = ?`,
        [report.id]
      );
      await run('DELETE FROM insp_photos WHERE report_id = ?', [report.id]);
      await run('DELETE FROM insp_items WHERE report_id = ?', [report.id]);
      await run('DELETE FROM insp_reports WHERE id = ?', [report.id]);
    });
    await deletePhotoFiles(files);
    await audit(actorId, 'inspection.delete', 'room', report.room_id, { report: report.id });
  });

  /* ---------- issues ("à réparer") ---------- */

  handle('issues', async (_actorId, status: 'open' | 'resolved' = 'open') => {
    const sql = status === 'resolved'
      ? `${ISSUE_SQL} AND i.resolved_at IS NOT NULL ORDER BY i.resolved_at DESC LIMIT 100`
      : `${ISSUE_SQL} AND i.resolved_at IS NULL ORDER BY i.urgent DESC, rp.created_at`;
    return withPhotos(await all(sql));
  });

  handle('resolve', async (actorId, id: number, note: string) => {
    const r = await run(
      `UPDATE insp_items SET resolved_at = ?, resolved_by = ?, resolved_note = ?
       WHERE id = ? AND result = 'todo' AND resolved_at IS NULL`,
      [nowIso(), actorId, str(note, 1000) || 'Réparé', Number(id)]
    );
    if (!r.changes) throw new Error('Ce point est déjà réparé.');
  });

  handle('reopen', async (_actorId, id: number) => {
    await run(
      `UPDATE insp_items SET resolved_at = NULL, resolved_by = NULL, resolved_note = '', resolved_by_report_id = NULL
       WHERE id = ? AND result = 'todo'`,
      [Number(id)]
    );
  });

  /* ---------- follow-up ---------- */

  handle('stats', async () => {
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const since = monthStart.toISOString();
    const count = async (sql: string) => (await get<{ c: number }>(sql, [since]))!.c;
    return {
      reports_this_month: await count('SELECT COUNT(*) c FROM insp_reports WHERE created_at >= ?'),
      rooms_this_month: await count('SELECT COUNT(DISTINCT room_id) c FROM insp_reports WHERE created_at >= ?'),
      resolved_this_month: await count("SELECT COUNT(*) c FROM insp_items WHERE result = 'todo' AND resolved_at >= ?"),
      by_technician: await all(
        `SELECT u.full_name, COUNT(rp.id) AS reports, COUNT(DISTINCT rp.room_id) AS rooms
         FROM insp_reports rp JOIN users u ON u.id = rp.technician_id
         WHERE rp.created_at >= ? GROUP BY u.id, u.full_name ORDER BY reports DESC`,
        [since]
      ),
      open_by_category: await all(
        `SELECT category, COUNT(*) AS count FROM insp_items
         WHERE result = 'todo' AND resolved_at IS NULL GROUP BY category ORDER BY count DESC`
      ),
    };
  });
}
