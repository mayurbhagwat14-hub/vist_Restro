import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Bell, BellOff, ChevronLeft, ChevronRight, Loader2, Minus, Plus, Printer, UtensilsCrossed, X } from "lucide-react";
import { adminAPI } from "@food/api";
import { adminAlertSound } from "@food/utils/adminAlertSound";
import { canCurrentAdminManageOrders } from "@food/utils/adminRbac";
import { printKot } from "@food/utils/printKot";
import { useOrdersManagement } from "@food/components/admin/orders/useOrdersManagement";

const POLL_MS = 10000;
const LOOKBACK_MS = 6 * 60 * 60 * 1000;
const DEFAULT_WINDOW_SECONDS = 240;
const DEFAULT_PREP_MINUTES = 16;
const MIN_PREP_MINUTES = 5;
const MAX_PREP_MINUTES = 120;
const DISMISSED_KEY = "adminDismissedNewOrders";
const REJECT_REASONS = ["Item out of stock", "Kitchen is closed", "Too many orders right now", "Cannot deliver to this address"];
const NO_ORDERS = [];

const orderKey = (order) => String(order?.orderMongoId || order?._id || "");
const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const ordinal = (n) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"}`;
};

// An online order reaches the restaurant when it is paid, which can be later than createdAt.
const getArrivedAt = (order) => {
  const entry = (order.statusHistory || []).filter((item) => item?.to === "created").pop();
  return new Date(entry?.at || order.createdAt).getTime() || 0;
};
const getWindowSeconds = (order) => Number(order.acceptanceWindowSeconds) || DEFAULT_WINDOW_SECONDS;
const getSecondsLeft = (order, now) => {
  const total = getWindowSeconds(order);
  return Math.min(total, Math.max(0, Math.ceil(total - (now - getArrivedAt(order)) / 1000)));
};

const getPaymentLabel = (order) => {
  const method = String(order.payment?.method || "cash").toLowerCase();
  if (method === "cash" || method === "cod") return "COD";
  return ["paid", "authorized", "captured", "settled"].includes(String(order.payment?.status || "").toLowerCase())
    ? "PAID"
    : "NOT PAID";
};

const loadDismissed = () => {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(DISMISSED_KEY)) || []);
  } catch {
    return new Set();
  }
};

/**
 * Full popup for orders waiting to be accepted. `ref.current.sync()` reloads the waiting orders
 * and resolves to the ids shown, so the caller can skip its own toast for them.
 */
const NewOrderPopup = forwardRef(function NewOrderPopup({ onAssignRider }, ref) {
  const [orders, setOrders] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [prepTimes, setPrepTimes] = useState({});
  const [muted, setMuted] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const shownIdsRef = useRef(new Set());
  const dismissedRef = useRef(null);
  if (!dismissedRef.current) dismissedRef.current = loadDismissed();
  const syncRef = useRef(null);
  const syncAgainRef = useRef(false);
  const { handlePrintOrder } = useOrdersManagement(NO_ORDERS, "all", "Orders", "food");

  const showOrders = useCallback((next) => {
    shownIdsRef.current = new Set(next.map(orderKey));
    setOrders(next);
  }, []);

  const removeOrder = useCallback((id) => {
    dismissedRef.current.add(id);
    try {
      sessionStorage.setItem(DISMISSED_KEY, JSON.stringify([...dismissedRef.current].slice(-200)));
    } catch {
      // Storage can be blocked; the order then stays hidden only until the page reloads.
    }
    shownIdsRef.current.delete(id);
    setOrders((prev) => prev.filter((order) => orderKey(order) !== id));
    setRejecting(false);
  }, []);

  const sync = useCallback(() => {
    if (!canCurrentAdminManageOrders("edit")) return Promise.resolve(shownIdsRef.current);
    if (syncRef.current) {
      // The running request may have started before the newest order was saved.
      syncAgainRef.current = true;
      return syncRef.current;
    }
    const load = async () => {
      try {
        do {
          syncAgainRef.current = false;
          const res = await adminAPI.getOrders({
            status: "pending",
            moduleType: "food",
            forPopup: true,
            page: 1,
            limit: 20,
            startDate: new Date(Date.now() - LOOKBACK_MS).toISOString(),
          });
          const waiting = res?.data?.data?.orders || [];
          const loadedAt = Date.now();
          showOrders(
            waiting
              .filter((order) => {
                const id = orderKey(order);
                if (!id || dismissedRef.current.has(id)) return false;
                // Orders whose time ran out are not reopened after a page reload.
                return shownIdsRef.current.has(id) || getSecondsLeft(order, loadedAt) > 0;
              })
              .sort((a, b) => getArrivedAt(a) - getArrivedAt(b)),
          );
        } while (syncAgainRef.current);
      } catch {
        // Keep what is on screen; the next poll retries.
      } finally {
        syncRef.current = null;
      }
      return shownIdsRef.current;
    };
    syncRef.current = load();
    return syncRef.current;
  }, [showOrders]);

  useImperativeHandle(ref, () => ({ sync }), [sync]);

  useEffect(() => {
    sync();
    const poll = setInterval(sync, POLL_MS);
    // Fired on every order change, so an order handled elsewhere leaves the popup at once.
    window.addEventListener("adminNotificationsUpdated", sync);
    window.addEventListener("adminDispatchUpdated", sync);
    return () => {
      clearInterval(poll);
      window.removeEventListener("adminNotificationsUpdated", sync);
      window.removeEventListener("adminDispatchUpdated", sync);
    };
  }, [sync]);

  const isOpen = orders.length > 0;

  useEffect(() => {
    if (!isOpen) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isOpen]);

  // Ring for every newly shown order, until all are handled or the admin mutes it.
  const idsKey = orders.map(orderKey).join(",");
  const rungIdsRef = useRef(new Set());
  useEffect(() => {
    const ids = idsKey ? idsKey.split(",") : [];
    const hasNew = ids.some((id) => !rungIdsRef.current.has(id));
    const hadOrders = rungIdsRef.current.size > 0;
    rungIdsRef.current = new Set(ids);
    if (hasNew) {
      setMuted(false);
      adminAlertSound.playAlert({ id: "new-order-popup", loop: true, maxDurationMs: DEFAULT_WINDOW_SECONDS * 1000, force: true });
    } else if (!ids.length && hadOrders) {
      adminAlertSound.stopAlert();
    }
  }, [idsKey]);

  if (!isOpen) return null;

  const index = Math.max(0, orders.findIndex((order) => orderKey(order) === selectedId));
  const order = orders[index];
  const id = orderKey(order);
  const pricing = order.pricing || {};
  const items = Array.isArray(order.items) ? order.items : [];
  const itemCount = items.reduce((sum, item) => sum + Number(item.quantity || 1), 0);
  const customerName = order.customerName || order.userId?.name || "Customer";
  const paymentLabel = getPaymentLabel(order);
  const prepTime = prepTimes[id] || DEFAULT_PREP_MINUTES;
  const secondsLeft = getSecondsLeft(order, now);
  const countdown = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`;
  const charges = [
    ["Packaging", pricing.packagingFee],
    ["Delivery charge", pricing.deliveryFee],
    ["Platform fee", pricing.platformFee],
  ].filter(([, value]) => Number(value) > 0);

  const selectOrder = (nextIndex) => {
    setRejecting(false);
    setSelectedId(orderKey(orders[nextIndex]));
  };

  const changePrepTime = (step) =>
    setPrepTimes((prev) => ({
      ...prev,
      [id]: Math.min(MAX_PREP_MINUTES, Math.max(MIN_PREP_MINUTES, prepTime + step)),
    }));

  const toggleMute = () => {
    if (muted) {
      adminAlertSound.playAlert({ id: "new-order-popup", loop: true, maxDurationMs: DEFAULT_WINDOW_SECONDS * 1000, force: true });
    } else {
      adminAlertSound.stopAlert();
    }
    setMuted(!muted);
  };

  const runAction = async (action, request, onDone) => {
    setBusy(action);
    try {
      await request();
      removeOrder(id);
      window.dispatchEvent(new CustomEvent("adminDispatchUpdated", { detail: { orderMongoId: id } }));
      onDone();
    } catch (error) {
      toast.error(error?.response?.data?.message || `Could not ${action} this order`);
      sync();
    } finally {
      setBusy("");
    }
  };

  const acceptOrder = () =>
    runAction("accept", () => adminAPI.acceptOrder(id, { prepTimeMinutes: prepTime }), () =>
      toast.success(`Order ${order.orderId} accepted`, {
        duration: 10000,
        action: { label: "Assign Rider", onClick: () => onAssignRider?.(id) },
      }),
    );

  const rejectOrder = (reason) =>
    runAction("reject", () => adminAPI.rejectOrder(id, reason), () => toast.success(`Order ${order.orderId} rejected`));

  const printBill = () =>
    handlePrintOrder({
      ...order,
      id,
      customerName,
      paymentType: paymentLabel === "COD" ? "Cash on Delivery" : order.payment?.method === "wallet" ? "Wallet" : "Online",
    });

  return createPortal(
    <div className="pointer-events-auto fixed inset-0 z-[9998] flex items-center justify-center bg-black/60 p-3">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="New order"
        className="flex max-h-[94vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white text-neutral-900 shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-neutral-200 px-4 py-3">
          <h2 className="flex-1 text-lg font-bold">
            {orders.length} new order{orders.length > 1 ? "s" : ""}
          </h2>
          {orders.length > 1 && (
            <div className="flex items-center text-sm font-semibold">
              <button type="button" aria-label="Previous order" disabled={index === 0 || Boolean(busy)} onClick={() => selectOrder(index - 1)} className="rounded p-1.5 hover:bg-neutral-100 disabled:opacity-30">
                <ChevronLeft className="h-4 w-4" />
              </button>
              {index + 1}/{orders.length}
              <button type="button" aria-label="Next order" disabled={index === orders.length - 1 || Boolean(busy)} onClick={() => selectOrder(index + 1)} className="rounded p-1.5 hover:bg-neutral-100 disabled:opacity-30">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
          <button type="button" onClick={toggleMute} className="flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-semibold hover:bg-neutral-50">
            {muted ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
            {muted ? "Unmute" : "Mute"}
          </button>
          <button type="button" aria-label="Close, keep order pending" title="Close (order stays in Pending)" disabled={Boolean(busy)} onClick={() => removeOrder(id)} className="rounded-lg p-1.5 hover:bg-neutral-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="bg-[#5C381E] px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-white">
          Visit Restaurant Delivery
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="font-bold">ID: {order.orderId}</div>
            <div className="shrink-0 font-semibold text-neutral-600">
              {new Date(getArrivedAt(order)).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase()}
            </div>
          </div>
          <p className="mt-0.5 text-sm text-neutral-600">
            {order.customerOrderNumber ? `${ordinal(order.customerOrderNumber)} order by ` : "Order by "}
            <span className="font-semibold text-neutral-900">{customerName}</span>
          </p>

          <div className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-neutral-100 px-2.5 py-1 text-xs font-semibold">
            <UtensilsCrossed className="h-3.5 w-3.5" />
            {order.sendCutlery === false ? "Don't send cutlery" : "Send cutlery"}
          </div>
          {order.restaurantNote && (
            <p className="mt-2 break-words rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <b>Note:</b> {order.restaurantNote}
            </p>
          )}

          <ul className="mt-3 space-y-2.5 border-t border-dashed border-neutral-300 pt-3">
            {items.map((item, itemIndex) => (
              <li key={`${item.itemId}-${itemIndex}`} className="flex items-start gap-2">
                <span
                  title={item.isVeg === false ? "Non-veg" : "Veg"}
                  className={`mt-1 flex h-3.5 w-3.5 shrink-0 items-center justify-center border-2 ${item.isVeg === false ? "border-red-600" : "border-green-600"}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${item.isVeg === false ? "bg-red-600" : "bg-green-600"}`} />
                </span>
                <div className="min-w-0 flex-1 break-words font-semibold">
                  {item.quantity || 1} x {item.name}
                  {(item.variantName || item.notes) && (
                    <div className="text-xs font-normal text-neutral-500">{[item.variantName, item.notes].filter(Boolean).join(" · ")}</div>
                  )}
                </div>
                <span className="font-semibold">{money(Number(item.price || 0) * Number(item.quantity || 1))}</span>
              </li>
            ))}
          </ul>

          <div className="mt-3 space-y-1 border-t border-dashed border-neutral-300 pt-3 text-sm text-neutral-600">
            <div className="flex justify-between">
              <span>{itemCount} item{itemCount > 1 ? "s" : ""}</span>
              <span>{money(pricing.subtotal)}</span>
            </div>
            {charges.map(([label, value]) => (
              <div key={label} className="flex justify-between">
                <span>{label}</span>
                <span>{money(value)}</span>
              </div>
            ))}
            <div className="flex justify-between">
              <span>Taxes</span>
              <span>{money(pricing.tax)}</span>
            </div>
            {Number(pricing.discount) > 0 && (
              <div className="flex justify-between text-green-700">
                <span>Discount{pricing.couponCode ? ` (${pricing.couponCode})` : ""}</span>
                <span>-{money(pricing.discount)}</span>
              </div>
            )}
            <div className="flex items-center justify-between pt-1 text-base font-bold text-neutral-900">
              <span className="flex items-center gap-2">
                Total Bill
                <span className={`rounded px-1.5 py-0.5 text-[11px] ${paymentLabel === "PAID" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-900"}`}>
                  {paymentLabel}
                </span>
              </span>
              <span>{money(pricing.total)}</span>
            </div>
          </div>
        </div>

        <div className="space-y-3 border-t border-neutral-200 px-4 py-3">
          {rejecting ? (
            <>
              <p className="text-sm font-semibold">
                Why are you rejecting this order?
                <span className="block font-normal text-neutral-600">
                  It will be cancelled{paymentLabel === "PAID" ? " and the payment refunded" : ""}. The customer sees this reason.
                </span>
              </p>
              <div className="grid grid-cols-2 gap-2">
                {REJECT_REASONS.map((reason) => (
                  <button key={reason} type="button" disabled={Boolean(busy)} onClick={() => rejectOrder(reason)} className="rounded-lg border border-red-300 px-2 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                    {reason}
                  </button>
                ))}
              </div>
              <button type="button" disabled={Boolean(busy)} onClick={() => setRejecting(false)} className="flex w-full items-center justify-center gap-2 rounded-lg bg-neutral-100 py-2.5 font-semibold hover:bg-neutral-200">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Go back
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold">Set food preparation time</span>
                <div className="flex items-center rounded-lg border border-neutral-300">
                  <button type="button" aria-label="Less time" disabled={prepTime <= MIN_PREP_MINUTES} onClick={() => changePrepTime(-1)} className="p-2.5 hover:bg-neutral-100 disabled:opacity-30">
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="min-w-[72px] text-center font-bold">{prepTime} mins</span>
                  <button type="button" aria-label="More time" disabled={prepTime >= MAX_PREP_MINUTES} onClick={() => changePrepTime(1)} className="p-2.5 hover:bg-neutral-100 disabled:opacity-30">
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => printKot(order, prepTime)} className="flex items-center justify-center gap-2 rounded-lg border border-neutral-300 py-2 text-sm font-bold hover:bg-neutral-50">
                  <Printer className="h-4 w-4" /> KOT
                </button>
                <button type="button" onClick={printBill} className="flex items-center justify-center gap-2 rounded-lg border border-neutral-300 py-2 text-sm font-bold hover:bg-neutral-50">
                  <Printer className="h-4 w-4" /> ORDER
                </button>
              </div>
              <div className="flex gap-2">
                <button type="button" disabled={Boolean(busy)} onClick={() => setRejecting(true)} className="rounded-lg border-2 border-red-500 px-5 py-3 font-bold text-red-600 hover:bg-red-50 disabled:opacity-50">
                  Reject
                </button>
                <button type="button" disabled={Boolean(busy)} onClick={acceptOrder} className="relative flex-1 overflow-hidden rounded-lg bg-green-800 py-3 font-bold text-white disabled:opacity-70">
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 bg-green-600 transition-[width] duration-1000 ease-linear"
                    style={{ width: `${(secondsLeft / getWindowSeconds(order)) * 100}%` }}
                  />
                  <span className="relative flex items-center justify-center gap-2">
                    {busy === "accept" && <Loader2 className="h-4 w-4 animate-spin" />}
                    Accept order ({secondsLeft > 0 ? countdown : "late"})
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
});

export default NewOrderPopup;
