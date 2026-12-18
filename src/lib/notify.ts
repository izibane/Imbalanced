/**
 * Tell the person the export finished.
 *
 * Android uses a local notification, which the system can show while the
 * activity is in the background, as long as this process is still alive to
 * post it. Windows and Linux use the desktop notification service. A denied
 * permission or a missing notification daemon does not fail the export.
 */

export type ExportNotice = {
  title: string;
  body: string;
};

const EXPORT_CHANNEL = "exports";

export function exportNotice(count: number, name: string): ExportNotice {
  const songs = count === 1 ? "1 song" : `${Math.max(0, count)} songs`;
  const file = name.trim() || "the export";
  return {
    title: "Imbalanced",
    body: `${songs} finished. ${file}`,
  };
}

type AndroidCap = {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
};

export function isAndroidApp(): boolean {
  const cap = (globalThis as { Capacitor?: AndroidCap }).Capacitor;
  return Boolean(cap?.isNativePlatform?.() && cap.getPlatform?.() === "android");
}

export type NoticeRoute = {
  android: boolean;
  notifyAndroid: (notice: ExportNotice) => Promise<boolean>;
  notifyDesktop: (notice: ExportNotice) => Promise<boolean>;
};

export async function routeExportNotice(
  notice: ExportNotice,
  route: NoticeRoute,
): Promise<"android" | "desktop" | "skipped"> {
  try {
    if (route.android) {
      return (await route.notifyAndroid(notice)) ? "android" : "skipped";
    }
    return (await route.notifyDesktop(notice)) ? "desktop" : "skipped";
  } catch {
    return "skipped";
  }
}

async function androidPermission(): Promise<boolean> {
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  let status = await LocalNotifications.checkPermissions();
  if (status.display !== "granted") {
    status = await LocalNotifications.requestPermissions();
  }
  return status.display === "granted";
}

async function notifyAndroid(notice: ExportNotice): Promise<boolean> {
  if (!(await androidPermission())) return false;
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  await LocalNotifications.createChannel({
    id: EXPORT_CHANNEL,
    name: "Finished exports",
    description: "Shown when songs finish compressing.",
    importance: 4,
    visibility: 1,
  });
  // No schedule time: the plugin posts immediately and does not ask for an
  // exact-alarm permission. isExactNotification stays false so a future
  // plugin change cannot open the Alarms settings screen.
  await LocalNotifications.schedule({
    notifications: [
      {
        id: Math.max(1, Date.now() % 1_000_000_000),
        title: notice.title,
        body: notice.body,
        channelId: EXPORT_CHANNEL,
        isExactNotification: false,
        foreground: true,
      },
    ],
  });
  return true;
}

async function desktopPermission(): Promise<boolean> {
  if (typeof Notification === "undefined") return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  const next = await Notification.requestPermission();
  return next === "granted";
}

async function notifyDesktop(notice: ExportNotice): Promise<boolean> {
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("notify_done", { title: notice.title, body: notice.body });
    return true;
  }
  if (!(await desktopPermission())) return false;
  new Notification(notice.title, { body: notice.body, tag: "imbalanced-export" });
  return true;
}

/** Ask while the window is still in front, so the finish call can post later. */
export async function prepareExportNotice(): Promise<void> {
  try {
    if (isAndroidApp()) {
      await androidPermission();
      return;
    }
    await desktopPermission();
  } catch {
    // The export still runs if the platform will not notify.
  }
}

/** Post after the files are saved. Cancel and failure do not call this. */
export async function notifyExportFinished(count: number, name: string): Promise<void> {
  const notice = exportNotice(count, name);
  await routeExportNotice(notice, {
    android: isAndroidApp(),
    notifyAndroid,
    notifyDesktop,
  });
}
