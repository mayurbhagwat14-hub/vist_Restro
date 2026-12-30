/* eslint-disable no-undef */
// Shows push notifications while the app is closed or in the background.
// It reads the push itself instead of using the Firebase SDK: the browser starts this file
// without the page, so it must not depend on a config or script that only the page provides.
const normalizeNotificationText = (value = "") => {
  const raw = String(value || "");
  if (!raw) return "";
  const repairMojibake = (input) => {
    const text = String(input || "");
    if (!text) return "";
    if (!/[ðÃÂâ]/.test(text)) return text;
    try {
      const bytes = Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff);
      const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
      if (decoded && !/�/.test(decoded)) return decoded;
      return decoded || text;
    } catch {
      return text;
    }
  };

  const repaired = repairMojibake(raw);

  const withoutModulePrefix = repaired
    .replace(/^\s*(?:[\uD800-\uDBFF][\uDC00-\uDFFF]\s*)*\[(user|shop|restaurant|delivery|admin)\]\s*/i, "")
    .trim();

  const cleaned = withoutModulePrefix
    .replace(/�[A-Za-z0-9{}[\]\\/_.:-]*/g, " ")
    .replace(/[ÂÃâð][^\s]{0,3}/g, " ")
    .replace(/[^\x20-\x7E\n\r\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (/^(notification|new notification|on notification)$/i.test(cleaned)) {
    return "";
  }

  return cleaned;
};
const toReadableStatus = (value = "") =>
  String(value || "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const inferNotificationBodyFromEvent = (payload = {}) => {
  const data = payload?.data && typeof payload.data === "object" ? payload.data : {};
  const eventType = String(
    data.eventType ||
      data.event ||
      data.type ||
      data.action ||
      data.category ||
      "",
  ).toLowerCase();
  const orderId = String(data.orderId || data.order_id || data.orderMongoId || "").trim();
  const status = toReadableStatus(data.orderStatus || data.status || data.deliveryStatus || "");
  const amount = String(data.amount || data.total || data.walletAmount || "").trim();

  if (eventType.includes("order")) {
    if (status && orderId) return `Order #${orderId} is now ${status}.`;
    if (status) return `Your order is now ${status}.`;
    if (orderId) return `Order #${orderId} has a new update.`;
    return "Your order has a new update.";
  }
  if (eventType.includes("delivery")) {
    if (status) return `Delivery status updated to ${status}.`;
    return "Delivery update available.";
  }
  if (
    eventType.includes("wallet") ||
    eventType.includes("payment") ||
    eventType.includes("refund")
  ) {
    if (amount) return `Wallet/payment update for ₹${amount}.`;
    return "Wallet/payment update available.";
  }
  if (eventType.includes("approve") || eventType.includes("reject")) {
    if (status) return `Approval status updated: ${status}.`;
    return "Approval status has been updated.";
  }

  if (status && orderId) return `Order #${orderId} is now ${status}.`;
  if (status) return `Status updated to ${status}.`;
  if (orderId) return `Order #${orderId} has a new update.`;
  return "";
};
const PUSH_DEBUG_PREFIX = "[push-sw]";
const pushDebugLog = () => {};
const getNotificationKey = (payload) =>
  payload?.data?.notificationId ||
  payload?.data?.messageId ||
  payload?.messageId ||
  [
    normalizeNotificationText(payload?.data?.title || payload?.notification?.title || ""),
    normalizeNotificationText(payload?.data?.body || payload?.notification?.body || ""),
    payload?.data?.orderId || "",
    payload?.data?.targetUrl || payload?.data?.link || "",
  ].join("::");

function buildSanitizedNotificationPayload(payload = {}) {
  const titleCandidate = normalizeNotificationText(payload?.data?.title || payload?.notification?.title || "");
  const bodyCandidate = normalizeNotificationText(payload?.data?.body || payload?.notification?.body || "");
  const inferredBody = normalizeNotificationText(inferNotificationBodyFromEvent(payload));
  const title = titleCandidate || bodyCandidate || "New update";
  const body = titleCandidate ? (bodyCandidate || inferredBody) : "";
  return { title, body };
}

function getTargetPathFromPayload(payload = {}) {
  const rawTarget =
    payload?.data?.targetUrl ||
    payload?.data?.link ||
    payload?.data?.click_action ||
    payload?.fcmOptions?.link ||
    "/";

  try {
    const url = new URL(rawTarget, self.location.origin);
    return url.pathname || "/";
  } catch {
    return "/";
  }
}

// Check if there's a visible, focused client for the target module
async function hasFocusedClientForTarget(payload = {}) {
  const windowClients = await clients.matchAll({ type: "window", includeUncontrolled: true });
  const targetPath = getTargetPathFromPayload(payload);
  const targetRoot = `/${String(targetPath).split("/").filter(Boolean)[0] || ""}`;

  // Find a visible and focused client that matches the target module
  const focusedClient = windowClients.find((client) => {
    try {
      const clientUrl = new URL(client.url);
      // Client must be visible AND focused
      const isVisibleAndFocused = client.visibilityState === "visible" && client.focused;
      if (!isVisibleAndFocused) return false;
      // Check if client URL matches target module
      if (targetRoot === "/" || !targetRoot) return true;
      return clientUrl.pathname.startsWith(targetRoot);
    } catch {
      return false;
    }
  });

  pushDebugLog(PUSH_DEBUG_PREFIX, "Focused client check", {
    count: windowClients.length,
    targetPath,
    targetRoot,
    hasFocusedClient: Boolean(focusedClient),
    clients: windowClients.map((client) => ({
      url: client.url,
      visibilityState: client.visibilityState,
      focused: client.focused,
    })),
  });

  return Boolean(focusedClient);
}

// Only notify clients if we have a FOCUSED window (app is in foreground)
async function notifyFocusedClients(payload) {
  const focusedClient = await hasFocusedClientForTarget(payload);
  // Only relay to page if there's a focused client (user is actively using the app)
  if (focusedClient) {
    pushDebugLog(PUSH_DEBUG_PREFIX, "Relaying notification to focused client", { payload });
    const windowClients = await clients.matchAll({ type: "window", includeUncontrolled: true });
    windowClients.forEach((client) => {
      // Only send to visible, focused clients
      if (client.visibilityState === "visible" && client.focused) {
        client.postMessage({
          type: "push-notification-received",
          payload,
        });
      }
    });
  }
}

// Replace an older version of this file at once, on every device that still has it.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

async function handlePush(payload) {
  // The app is open in front of the user: the page shows its own toast.
  if (await hasFocusedClientForTarget(payload)) {
    await notifyFocusedClients(payload);
    return;
  }

  const { title, body } = buildSanitizedNotificationPayload(payload);
  await self.registration.showNotification(title, {
    body,
    icon: payload?.notification?.icon || "/vist-logo-bronze.png",
    image: payload?.data?.image || payload?.data?.imageUrl || payload?.notification?.image || undefined,
    tag: getNotificationKey(payload),
    renotify: true,
    silent: false,
    vibrate: [200, 100, 200, 100, 300],
    data: payload?.data || {},
  });
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data?.json() || {};
  } catch {
    // A push must always end in a notification, so fall through to the generic text.
  }
  event.waitUntil(handlePush(payload));
});

self.addEventListener("notificationclick", (event) => {
  pushDebugLog(PUSH_DEBUG_PREFIX, "Notification click received", {
    data: event?.notification?.data || {},
  });
  event.notification.close();
  const rawLink =
    event?.notification?.data?.link ||
    event?.notification?.data?.click_action ||
    event?.notification?.data?.targetUrl ||
    "/";
  const targetUrl = String(rawLink || "/").startsWith("/") ? String(rawLink || "/") : "/";
  event.waitUntil(
    (async () => {
      const windowClients = await clients.matchAll({ type: "window", includeUncontrolled: true });
      // Never take over an open admin tab with a customer link.
      const isAdminPath = (path) => path.startsWith("/admin");
      const client = windowClients.find(
        (item) => isAdminPath(new URL(item.url).pathname) === isAdminPath(targetUrl),
      );
      if (!client) return clients.openWindow(targetUrl);
      try {
        await client.focus();
        return await client.navigate(targetUrl);
      } catch {
        return clients.openWindow(targetUrl);
      }
    })(),
  );
});

