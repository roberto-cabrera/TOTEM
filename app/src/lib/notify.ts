import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { tNow } from './i18n';
import type { Block } from './types';

const isAndroid = Capacitor.getPlatform() === 'android';

export async function ensureNotificationPermission(): Promise<void> {
  if (!isAndroid) return;
  try {
    const p = await LocalNotifications.checkPermissions();
    if (p.display !== 'granted') await LocalNotifications.requestPermissions();
  } catch { /* sin permiso: la sesión funciona igual, solo sin avisos */ }
}

/** Avisos del sistema al final de cada bloque (Android). En Windows avisa el proceso principal. */
export async function scheduleBlockNotifications(startedAt: number, blocks: Block[]) {
  if (!isAndroid) return;
  await cancelBlockNotifications();
  const t = tNow();
  let at = startedAt;
  const notifications = blocks.flatMap((b, i) => {
    at += b.seconds * 1000;
    if (at <= Date.now()) return [];
    const last = i === blocks.length - 1;
    const next = blocks[i + 1];
    return [{
      id: 1000 + i,
      title: last ? t.notify.sessionDone : b.type === 'STUDY' ? t.notify.studyDone : t.notify.breakDone,
      body: last ? t.notify.openSummary : next ? t.notify.nowNext(next.type === 'STUDY' ? t.block.study : t.block.break, Math.round(next.seconds / 60)) : '',
      schedule: { at: new Date(at), allowWhileIdle: true },
    }];
  });
  if (notifications.length) {
    try { await LocalNotifications.schedule({ notifications }); } catch { /* sin permiso */ }
  }
}

export async function schedulePresenceNotification(at: number) {
  if (!isAndroid) return;
  const t = tNow();
  try {
    await LocalNotifications.cancel({ notifications: [{ id: 999 }] });
    await LocalNotifications.schedule({ notifications: [{
      id: 999, title: t.notify.presenceTitle, body: t.notify.presenceBody,
      schedule: { at: new Date(at), allowWhileIdle: true },
    }] });
  } catch { /* sin permiso */ }
}

/** Manada: aviso al arrancar, por si la app está en segundo plano durante la cuenta atrás. */
export async function schedulePackStart(at: number) {
  if (!isAndroid) return;
  try {
    await LocalNotifications.schedule({ notifications: [{
      id: 998, title: 'TOTEM', body: tNow().notify.packStart, schedule: { at: new Date(at), allowWhileIdle: true },
    }] });
  } catch { /* sin permiso */ }
}

export async function cancelBlockNotifications() {
  if (!isAndroid) return;
  try {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
  } catch { /* nada que cancelar */ }
}
