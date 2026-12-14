import { ensureReady, get } from './db.js';
import { initDatabase } from './seed.js';
import { handlers, registerHandlers } from './handlers.js';
import { issueToken, verifyToken, verifyKioskToken, verifyUploadToken } from './auth.js';
import { registerKioskHandlers, kioskOwnerAllowed, kioskVersion } from './kiosk.js';
import { gatewayHandlers, isGatewaySecret } from './whatsapp.js';
import { registerInspectionHandlers } from './inspections.js';

registerHandlers();
registerKioskHandlers();
registerInspectionHandlers(handlers);

/** Called with a kiosk token (the guest tablet), never a staff session. */
const KIOSK_ONLY = new Set(['kiosk:info', 'kiosk:report', 'kiosk:uploadLink', 'kiosk:uploads', 'kiosk:removeUpload']);

/** Channels whose first client argument is the acting user's id — replaced with the token's user. */
const ACTOR_FIRST = new Set([
  'users:create', 'users:update', 'users:setActive', 'users:setWhatsappAlerts', 'users:resetPassword', 'buildings:save', 'buildings:delete', 'rooms:save', 'rooms:delete',
  'areas:save', 'areas:delete', 'equipment:create', 'equipment:update', 'equipment:delete', 'contractors:save', 'contractors:delete',
  'suppliers:save', 'suppliers:delete', 'pannes:create', 'pannes:assign', 'pannes:setStatus', 'pannes:comment', 'pannes:diagnosis', 'pannes:intervention',
  'pannes:costs', 'pannes:addPart', 'pannes:removePart', 'pannes:addPhoto', 'pannes:delete', 'inventory:save', 'inventory:delete', 'inventory:receive',
  'inventory:adjust', 'purchaseOrders:create', 'purchaseOrders:receive', 'maintenanceSchedules:save', 'maintenanceSchedules:delete',
  'maintenanceSchedules:complete', 'handovers:add', 'reports:frequency', 'reports:rooms', 'reports:equipment', 'reports:costs',
  'reports:technicians', 'reports:resolutionTime', 'reports:auditLog', 'settings:set', 'backup:create', 'backup:restore', 'archives:run',
]);

/** Entry point for the weekly cron job: archive finished tickets older than 14 days. */
export async function scheduledArchive() {
  await ensureReady(initDatabase);
  const { runArchive } = await import('./archive.js');
  return runArchive(null);
}

export class RpcError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/** Runs one API call. Throws RpcError for auth problems; other errors are user-facing messages. */
export async function dispatch(method: string, args: unknown, token: string | null): Promise<any> {
  await ensureReady(initDatabase);
  // the WhatsApp gateway process, authenticated with its shared secret instead of a user session
  if (method.startsWith('gateway:')) {
    if (!isGatewaySecret(token)) throw new RpcError('Passerelle non autorisée.', 401);
    if (!gatewayHandlers[method] || !Array.isArray(args)) throw new RpcError('Requête invalide.', 400);
    return gatewayHandlers[method](...args);
  }
  const handler = Object.hasOwn(handlers, method) ? handlers[method] : undefined;
  if (!handler || !Array.isArray(args)) throw new RpcError('Requête invalide.', 400);

  if (KIOSK_ONLY.has(method)) {
    const kiosk = verifyKioskToken(token);
    if (!kiosk) throw new RpcError('Borne non activée.', 401);
    if (!(await kioskOwnerAllowed(kiosk.userId)) || kiosk.version !== (await kioskVersion())) {
      throw new RpcError('Borne désactivée. La réception doit la réactiver.', 401);
    }
    return handler({ actorId: kiosk.userId }, ...args);
  }

  // a guest's phone, from the QR code on the kiosk: may only add photos to that one report
  if (method === 'guest:upload') {
    const up = verifyUploadToken(token);
    if (!up || !(await kioskOwnerAllowed(up.ownerId))) throw new RpcError('EXPIRED', 401);
    return handler({ actorId: up.ownerId }, up.sessionId, args[0]);
  }

  if (method === 'auth:login') {
    const user = await handler({ actorId: null }, ...args);
    return { ...user, token: issueToken(user.id) };
  }

  const actorId = verifyToken(token);
  if (actorId == null) throw new RpcError('Session expirée. Reconnectez-vous.', 401);
  const actor = await get<{ active: number }>('SELECT active FROM users WHERE id = ?', [actorId]);
  if (!actor?.active) throw new RpcError('Compte désactivé. Reconnectez-vous.', 401);

  const callArgs = ACTOR_FIRST.has(method) ? [actorId, ...args.slice(1)] : args;
  return handler({ actorId }, ...callArgs);
}
