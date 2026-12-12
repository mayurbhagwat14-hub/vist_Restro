import { useState, useEffect, useMemo } from "react"
import { Eye, Printer, ArrowUpDown, Loader2, Check, X, Trash2, RefreshCw, Volume2, Package, Truck, CheckCircle2, Phone, ChevronDown, ChevronUp } from "lucide-react"

const getStatusColor = (orderStatus) => {
  const colors = {
    "Delivered": "bg-emerald-100 text-emerald-700",
    "Pending": "bg-amber-100 text-amber-700",
    "Accepted": "bg-blue-100 text-blue-700",
    "Processing": "bg-orange-100 text-orange-700",
    "Out For Delivery": "bg-purple-100 text-purple-700",
    "Canceled": "bg-rose-100 text-rose-700",
  }
  return colors[orderStatus] || "bg-slate-100 text-slate-700"
}

const getPaymentStatusColor = (paymentStatus) => {
  if (paymentStatus === "Paid" || paymentStatus === "Collected") return "text-emerald-600"
  if (paymentStatus === "Refunded") return "text-sky-600"
  if (paymentStatus === "Unpaid" || paymentStatus === "Failed") return "text-red-600"
  return "text-slate-600"
}

const getPaymentTypeDisplay = (order) => {
  let paymentTypeDisplay = order.paymentType
  if (!paymentTypeDisplay) {
    const paymentMethod = order.payment?.method || order.paymentMethod
    if (paymentMethod === "cash" || paymentMethod === "cod") {
      paymentTypeDisplay = "Cash on Delivery"
    } else if (paymentMethod === "wallet") {
      paymentTypeDisplay = "Wallet"
    } else {
      paymentTypeDisplay = "Online"
    }
  }
  const paymentMethod = order.payment?.method || order.paymentMethod
  if (paymentMethod === "wallet" && paymentTypeDisplay !== "Wallet") {
    paymentTypeDisplay = "Wallet"
  }
  return paymentTypeDisplay
}

const isRefundEligible = (order) => {
  const isCancelled =
    order.orderStatus === "Cancelled by Restaurant" ||
    order.orderStatus === "Cancelled" ||
    order.orderStatus === "Cancelled by User" ||
    order.orderStatus === "Canceled" ||
    (order.status === "cancelled" && (order.cancelledBy === "user" || order.cancelledBy === "restaurant"))

  const paymentMethod = order.payment?.method || order.paymentMethod
  const isOnlinePayment =
    order.paymentType === "Online" ||
    (order.paymentType !== "Cash on Delivery" &&
      order.payment?.method !== "cash" &&
      order.payment?.method !== "cod" &&
      (order.paymentMethod === "razorpay" ||
        order.paymentMethod === "online" ||
        order.payment?.paymentMethod === "razorpay" ||
        order.payment?.method === "razorpay" ||
        order.payment?.method === "online"))

  const isWalletPayment = order.paymentType === "Wallet" || paymentMethod === "wallet"

  return isCancelled && (isOnlinePayment || isWalletPayment)
}

// Older orders had admin status messages written into the customer delivery note.
// Hide those so only real customer instructions are shown.
const SYSTEM_NOTE_RE = /^(status updated( to [\w\s-]+)? by (admin|restaurant)|order (accepted|rejected|cancelled) by (admin|restaurant))\.?$/i
const cleanNote = (value) => {
  const text = String(value || "").trim()
  return text && !SYSTEM_NOTE_RE.test(text) ? text : ""
}

export default function OrdersTable({
  orders,
  visibleColumns,
  onViewOrder,
  onPrintOrder,
  onRefund,
  onDeleteOrder,
  onAcceptOrder,
  onUpdateStatus,
  onRejectOrder,
  onCancelOrder,
  onDeassignAndResend,
  onResendNotification,
  actionLoadingOrderId,
  deletingOrderId,
  showAssignedDeliveryPartner = false,
  onAssignDeliveryPartner,
}) {
  // Rider can be (re)assigned until the order is delivered, cancelled or refunded.
  const canAssignRider = (order) => {
    if (!onAssignDeliveryPartner) return false
    const s = String(order?.orderStatus || "").toLowerCase()
    return !(s.includes("deliver") || s.includes("cancel") || s.includes("refund") || s.includes("fail"))
  }
  const renderRiderState = (order) => {
    const dispatchStatus = order?.dispatch?.status
    if (order.deliveryPartnerName && ["assigned", "accepted"].includes(dispatchStatus)) {
      const accepted = dispatchStatus === "accepted"
      return (
        <span className={`text-[11px] font-medium ${accepted ? "text-emerald-600" : "text-amber-600"}`}>
          Rider: {order.deliveryPartnerName} ({accepted ? "Accepted" : "Request sent"})
        </span>
      )
    }
    const offers = order?.dispatch?.offeredTo || []
    if (offers[offers.length - 1]?.action === "rejected") {
      return <span className="text-[11px] font-medium text-rose-600">Rider rejected, assign another</span>
    }
    return <span className="text-[11px] text-slate-400">Rider not assigned</span>
  }
  const [currentPage, setCurrentPage] = useState(1)
  const [expandedItems, setExpandedItems] = useState({})
  const itemsPerPage = 10
  const totalPages = Math.ceil(orders.length / itemsPerPage)

  // Reset to page 1 when orders change
  useEffect(() => {
    setCurrentPage(1)
  }, [orders.length])

  const paginatedOrders = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage
    const end = start + itemsPerPage
    return orders.slice(start, end)
  }, [orders, currentPage])

  const canShowCancelAction = (order) => {
    const currentStatus = String(order?.orderStatus || "").trim().toLowerCase()
    return [
      "pending",
      "accepted",
      "processing",
      "preparing",
      "ready_for_pickup",
      "ready",
      "reached_pickup",
      "picked_up",
      "out for delivery",
      "out_for_delivery",
      "reached_drop",
    ].includes(currentStatus)
  }

  const canDeassignAndResend = (order) => {
    const backendStatus = String(order?.status || "").trim().toLowerCase()
    const phase = String(order?.deliveryState?.currentPhase || "").trim().toLowerCase()
    return (
      ["confirmed", "preparing", "ready_for_pickup", "reached_pickup"].includes(backendStatus) &&
      order?.dispatch?.status === "accepted" &&
      Boolean(order?.dispatch?.deliveryPartnerId) &&
      !order?.deliveryState?.pickedUpAt &&
      !["en_route_to_delivery", "at_drop", "delivered", "completed"].includes(phase)
    )
  }

  const canResendNotification = (order) => {
    const backendStatus = String(order?.status || "").trim().toLowerCase()
    const phase = String(order?.deliveryState?.currentPhase || "").trim().toLowerCase()
    return (
      ["confirmed", "preparing", "ready_for_pickup", "ready"].includes(backendStatus) &&
      (!order?.dispatch?.status || order?.dispatch?.status === "unassigned") &&
      !order?.dispatch?.deliveryPartnerId &&
      !order?.deliveryState?.pickedUpAt &&
      !["en_route_to_delivery", "at_drop", "delivered", "completed"].includes(phase)
    )
  }

  if (orders.length === 0) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200">
        <div className="flex flex-col items-center justify-center py-20">
          <div className="w-32 h-32 bg-gradient-to-br from-slate-100 to-slate-200 rounded-2xl flex items-center justify-center mb-6 shadow-inner">
            <div className="w-20 h-20 bg-white rounded-xl flex items-center justify-center shadow-md">
              <span className="text-5xl text-orange-500 font-bold">!</span>
            </div>
          </div>
          <p className="text-lg font-semibold text-slate-700 mb-1">No Data Found</p>
          <p className="text-sm text-slate-500">There are no orders matching your criteria</p>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden w-full max-w-full">
      {/* Desktop Table View - compact, fits without horizontal scrolling */}
      <div className="hidden lg:block">
        <table className="w-full table-fixed">
          <colgroup>
            <col className="w-[15%]" />
            <col className="w-[13%]" />
            <col className="w-[34%]" />
            <col className="w-[12%]" />
            <col className="w-[12%]" />
            <col className="w-[14%]" />
          </colgroup>
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="px-3 py-3 text-left text-[10px] font-bold text-slate-700 uppercase tracking-wider">Order</th>
              <th className="px-3 py-3 text-left text-[10px] font-bold text-slate-700 uppercase tracking-wider">Customer</th>
              <th className="px-3 py-3 text-left text-[10px] font-bold text-slate-700 uppercase tracking-wider">Items &amp; Instructions</th>
              <th className="px-3 py-3 text-left text-[10px] font-bold text-slate-700 uppercase tracking-wider">Amount</th>
              <th className="px-3 py-3 text-left text-[10px] font-bold text-slate-700 uppercase tracking-wider">Status</th>
              <th className="px-3 py-3 text-left text-[10px] font-bold text-slate-700 uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-slate-100">
            {paginatedOrders.map((order, index) => {
              const statusLower = String(order.orderStatus || "").trim().toLowerCase()
              const isLoading = actionLoadingOrderId === (order.id || order.orderId)
              const isDeleting = deletingOrderId === (order.id || order.orderId)
              const items = Array.isArray(order.items) ? order.items : []
              const isExpanded = expandedItems[order.orderId || order.id]
              const shownItems = isExpanded ? items : items.slice(0, 3)
              const rawAmount = order.totalAmount ?? order.total ?? order.pricing?.total ?? 0
              const amount = Number.isFinite(Number(rawAmount)) ? Number(rawAmount) : 0
              const paymentTypeDisplay = getPaymentTypeDisplay(order)
              const isCod = paymentTypeDisplay === "Cash on Delivery"
              const isWallet = paymentTypeDisplay === "Wallet"
              const nextStep =
                statusLower === "accepted" || statusLower === "confirmed"
                  ? { status: "preparing", label: "Start Processing", Icon: Package, cls: "bg-orange-500 hover:bg-orange-600" }
                  : statusLower === "processing" || statusLower === "preparing"
                    ? { status: "ready_for_pickup", label: "Mark Ready", Icon: Check, cls: "bg-blue-600 hover:bg-blue-700" }
                    : statusLower === "ready_for_pickup" || statusLower === "ready"
                      ? { status: "delivered", label: "Mark Delivered", Icon: CheckCircle2, cls: "bg-emerald-600 hover:bg-emerald-700" }
                      : null
              const refundEligible = isRefundEligible(order)
              const isWalletRefund = order.paymentType === "Wallet" || order.payment?.method === "wallet"
              const kitchenNote = cleanNote(order.restaurantNote)
              const deliveryNote = cleanNote(order.note)
              // A rider is considered assigned once the request is sent/accepted
              const hasRider = Boolean(order.deliveryPartnerName || order.dispatch?.deliveryPartnerId)
              const needsRider = canAssignRider(order) && !hasRider &&
                ["processing", "preparing", "ready_for_pickup", "ready"].includes(statusLower)
              const isReadyStep = nextStep?.status === "delivered"

              return (
                <tr key={order.orderId} className={`align-top transition-colors hover:bg-slate-50 ${statusLower === "pending" ? "bg-amber-50/40" : ""}`}>
                  {/* Order */}
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-400">#{(currentPage - 1) * itemsPerPage + index + 1}</span>
                      <span className="text-sm font-semibold text-slate-900 truncate">{order.orderId}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">{order.date}</div>
                    <div className="text-xs text-slate-500">{order.time}</div>
                  </td>

                  {/* Customer */}
                  <td className="px-3 py-3">
                    <div className="text-sm font-medium text-slate-800 truncate" title={order.customerName}>{order.customerName}</div>
                    {order.customerPhone && order.customerPhone !== "N/A" ? (
                      <a href={`tel:${order.customerPhone}`} className="text-xs text-slate-500 hover:text-emerald-600 inline-flex items-center gap-1 mt-0.5">
                        <Phone className="w-3 h-3" />{order.customerPhone}
                      </a>
                    ) : null}
                    {order.accountName && order.accountName !== order.customerName && (
                      <div className="text-[10px] text-slate-400 font-semibold mt-0.5 truncate">By: {order.accountName}</div>
                    )}
                  </td>

                  {/* Items + Instructions */}
                  <td className="px-3 py-3">
                    {items.length > 0 ? (
                      <div className="space-y-1">
                        {shownItems.map((item, idx) => (
                          <div key={item.itemId || idx} className="flex items-center gap-2 text-sm">
                            {item.image ? (
                              <img
                                src={item.image}
                                alt={item.name || "Item"}
                                className="w-7 h-7 rounded-md object-cover border border-slate-200 flex-shrink-0"
                                onError={(e) => { e.target.style.display = 'none' }}
                              />
                            ) : (
                              <div className="w-7 h-7 rounded-md bg-slate-100 flex items-center justify-center flex-shrink-0">
                                <Package className="w-3.5 h-3.5 text-slate-400" />
                              </div>
                            )}
                            <span className="font-semibold text-slate-500 flex-shrink-0">{item.quantity || 1}x</span>
                            <span className="text-slate-800 font-medium truncate flex-1 min-w-0" title={item.name || item.itemName}>
                              {item.name || item.itemName || item.title || 'Unknown Item'}
                              {item.variantName ? <span className="text-slate-400 font-normal"> ({item.variantName})</span> : null}
                            </span>
                            {item.price ? (
                              <span className="text-slate-600 font-medium whitespace-nowrap flex-shrink-0">₹{item.price}</span>
                            ) : null}
                          </div>
                        ))}
                        {items.length > 3 && (
                          <button
                            type="button"
                            onClick={() => setExpandedItems(prev => ({ ...prev, [order.orderId || order.id]: !isExpanded }))}
                            className="text-[11px] text-blue-600 font-semibold hover:underline flex items-center gap-1"
                          >
                            {isExpanded ? <>Show less <ChevronUp className="w-3 h-3" /></> : <>+{items.length - 3} more <ChevronDown className="w-3 h-3" /></>}
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-sm text-slate-400 italic">No items found</span>
                    )}

                    {(kitchenNote || deliveryNote) && (
                      <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 space-y-0.5">
                        {kitchenNote && (
                          <p className="text-xs text-amber-900 break-words"><span className="font-bold">🍳 Kitchen:</span> {kitchenNote}</p>
                        )}
                        {deliveryNote && (
                          <p className="text-xs text-amber-900 break-words"><span className="font-bold">🛵 Delivery:</span> {deliveryNote}</p>
                        )}
                      </div>
                    )}
                  </td>

                  {/* Amount + payment */}
                  <td className="px-3 py-3">
                    <div className="text-sm font-bold text-slate-900">
                      ₹{amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <div className={`text-xs font-semibold mt-0.5 ${isCod ? 'text-amber-600' : isWallet ? 'text-purple-600' : 'text-emerald-600'}`}>
                      {isCod ? "COD" : paymentTypeDisplay}
                    </div>
                    <div className={`text-[11px] ${getPaymentStatusColor(order.paymentStatus)}`}>{order.paymentStatus || "Pending"}</div>
                  </td>

                  {/* Status */}
                  <td className="px-3 py-3">
                    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${getStatusColor(order.orderStatus)}`}>
                      {order.orderStatus}
                    </span>
                    <div className="mt-1">{canAssignRider(order) && renderRiderState(order)}</div>
                    {order.cancellationReason && (
                      <div className="text-[11px] text-red-600 mt-1 break-words">
                        <span className="font-semibold">
                          {order.cancelledBy === 'user' ? 'By user: ' : order.cancelledBy === 'restaurant' ? 'By restaurant: ' : 'Reason: '}
                        </span>
                        {order.cancellationReason}
                      </div>
                    )}
                  </td>

                  {/* Actions */}
                  <td className="px-3 py-3">
                    <div className="flex flex-col gap-1.5">
                      {statusLower === "pending" && onAcceptOrder && (
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => onAcceptOrder(order)}
                            disabled={isLoading}
                            className="flex-1 px-2 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1 disabled:opacity-50"
                            title="Accept Order"
                          >
                            {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <><Check className="w-3.5 h-3.5" />Accept</>}
                          </button>
                          {(onRejectOrder || onCancelOrder) && (
                            <button
                              onClick={() => (onRejectOrder || onCancelOrder)(order)}
                              disabled={isLoading}
                              className="flex-1 px-2 py-1.5 rounded-md border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center justify-center gap-1 disabled:opacity-50"
                              title="Reject Order"
                            >
                              <X className="w-3.5 h-3.5" />Reject
                            </button>
                          )}
                        </div>
                      )}

                      {needsRider && (
                        <button
                          onClick={() => onAssignDeliveryPartner(order)}
                          className="w-full px-2 py-1.5 rounded-md bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold flex items-center justify-center gap-1"
                          title="Assign a delivery partner"
                        >
                          <Truck className="w-3.5 h-3.5" />Assign Delivery
                        </button>
                      )}

                      {nextStep && onUpdateStatus && (
                        <button
                          onClick={() => onUpdateStatus(order, nextStep.status)}
                          disabled={isLoading}
                          title={isReadyStep && needsRider ? "No rider assigned yet - use only if delivered without a rider" : undefined}
                          className={isReadyStep && needsRider
                            ? "w-full px-2 py-1 rounded-md border border-slate-300 text-slate-500 hover:bg-slate-50 text-[11px] font-medium flex items-center justify-center gap-1 disabled:opacity-50"
                            : `w-full px-2 py-1.5 rounded-md text-white text-xs font-semibold flex items-center justify-center gap-1 disabled:opacity-50 ${nextStep.cls}`}
                        >
                          {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <><nextStep.Icon className="w-3.5 h-3.5" />{nextStep.label}</>}
                        </button>
                      )}

                      {statusLower !== "pending" && onCancelOrder && canShowCancelAction(order) && (
                        <button
                          onClick={() => onCancelOrder(order)}
                          disabled={isLoading}
                          className="w-full px-2 py-1.5 rounded-md border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-semibold flex items-center justify-center gap-1 disabled:opacity-50"
                          title="Cancel Order"
                        >
                          <X className="w-3.5 h-3.5" />Cancel Order
                        </button>
                      )}

                      {refundEligible && (
                        order.refundStatus === 'processed' || order.refundStatus === 'initiated' ? (
                          <span className={`text-center px-2 py-1 rounded-md text-[11px] font-semibold ${isWalletRefund ? "bg-purple-100 text-purple-700" : "bg-emerald-100 text-emerald-700"}`}>
                            {isWalletRefund ? "Wallet Refunded" : "Refunded"}
                          </span>
                        ) : onRefund ? (
                          <button
                            onClick={() => onRefund(order)}
                            className={`w-full px-2 py-1.5 rounded-md text-white text-xs font-semibold ${isWalletRefund ? "bg-purple-600 hover:bg-purple-700" : "bg-blue-600 hover:bg-blue-700"}`}
                            title={isWalletRefund ? "Process Wallet Refund (Add to user wallet)" : "Process Refund via Razorpay"}
                          >
                            ₹ Refund
                          </button>
                        ) : null
                      )}

                      <div className="flex items-center gap-1">
                        <button onClick={() => onViewOrder(order)} className="p-1.5 rounded text-orange-600 hover:bg-orange-50" title="View Details">
                          <Eye className="w-4 h-4" />
                        </button>
                        <button onClick={() => onPrintOrder(order)} className="p-1.5 rounded text-blue-600 hover:bg-blue-50" title="Print Order">
                          <Printer className="w-4 h-4" />
                        </button>
                        {canAssignRider(order) && (
                          <button
                            onClick={() => onAssignDeliveryPartner(order)}
                            className={`p-1.5 rounded ${order.deliveryPartnerName ? "text-emerald-700 hover:bg-emerald-50" : "text-amber-700 hover:bg-amber-50"}`}
                            title={order.deliveryPartnerName ? `Reassign Delivery Partner (Currently: ${order.deliveryPartnerName})` : "Assign Delivery Partner"}
                          >
                            <Truck className="w-4 h-4" />
                          </button>
                        )}
                        {onDeleteOrder && (
                          <button
                            onClick={() => onDeleteOrder(order)}
                            disabled={isDeleting}
                            className="p-1.5 rounded text-rose-600 hover:bg-rose-50 disabled:opacity-60"
                            title="Delete Order"
                          >
                            {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                          </button>
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Card View (visible only on small/mobile screens) */}
      <div className="lg:hidden divide-y divide-slate-100 bg-white">
        {paginatedOrders.map((order, index) => {
          const paymentTypeDisplay = getPaymentTypeDisplay(order)
          const isCod = paymentTypeDisplay === "Cash on Delivery"
          const isWallet = paymentTypeDisplay === "Wallet"
          const isOrderLoading = actionLoadingOrderId === (order.id || order.orderId)
          const isDeleting = deletingOrderId === (order.id || order.orderId)
          const orderStatusLower = String(order.orderStatus || "").trim().toLowerCase()
          const isExpanded = expandedItems[order.orderId || order.id]
          const rawAmount = order.totalAmount ?? order.total ?? order.pricing?.total ?? 0
          const amount = Number.isFinite(Number(rawAmount)) ? Number(rawAmount) : 0
          const items = Array.isArray(order.items) ? order.items : []
          const displayedItems = isExpanded ? items : items.slice(0, 2)

          return (
            <div key={order.orderId || order.id || index} className="p-4 space-y-3 hover:bg-slate-50/60 transition-colors">
              {/* Header: Order ID + Status */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-400">
                      #{((currentPage - 1) * itemsPerPage) + index + 1}
                    </span>
                    <span className="text-sm font-bold text-slate-900 tracking-tight">
                      {order.orderId}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 font-medium">
                    {order.date}, {order.time}
                  </div>
                </div>
                <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 shadow-2xs ${getStatusColor(order.orderStatus)}`}>
                  {order.orderStatus}
                </span>
              </div>

              {/* Customer & Restaurant info */}
              <div className="bg-slate-50 dark:bg-slate-900/40 rounded-xl p-3 border border-slate-100 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-800 truncate">{order.customerName}</p>
                    {order.customerPhone && order.customerPhone !== "N/A" && (
                      <p className="text-[11px] text-slate-500 font-medium">{order.customerPhone}</p>
                    )}
                  </div>
                  {order.customerPhone && order.customerPhone !== "N/A" && (
                    <a
                      href={`tel:${order.customerPhone}`}
                      className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/80 text-xs font-semibold flex items-center gap-1.5 shrink-0 active:scale-95 transition-all"
                      title="Call Customer"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Call</span>
                    </a>
                  )}
                </div>

              </div>

              {(cleanNote(order.restaurantNote) || cleanNote(order.note)) && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 space-y-0.5">
                  {cleanNote(order.restaurantNote) && (
                    <p className="text-xs text-amber-900 break-words"><span className="font-bold">🍳 Kitchen:</span> {cleanNote(order.restaurantNote)}</p>
                  )}
                  {cleanNote(order.note) && (
                    <p className="text-xs text-amber-900 break-words"><span className="font-bold">🛵 Delivery:</span> {cleanNote(order.note)}</p>
                  )}
                </div>
              )}

              {/* Items List */}
              {items.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center justify-between">
                    <span>Items ({items.length})</span>
                  </div>
                  <div className="bg-white rounded-lg border border-slate-100 divide-y divide-slate-100">
                    {displayedItems.map((item, iIdx) => {
                      return (
                        <div key={iIdx} className="p-2.5 flex items-center justify-between text-xs gap-2">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {item.image ? (
                              <img
                                src={item.image}
                                alt={item.name || "Item"}
                                className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                                onError={(e) => { e.target.style.display = 'none' }}
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                                <Package className="w-4 h-4 text-slate-400" />
                              </div>
                            )}
                            <span className="font-bold text-slate-600 dark:text-slate-400 min-w-[1.5rem] shrink-0">
                              {item.quantity || 1}x
                            </span>
                            <div className="flex flex-col min-w-0">
                              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {item.name || item.itemName || item.title || "Item"}
                              </span>
                            </div>
                          </div>
                          {item.price && (
                            <span className="font-bold text-slate-800 dark:text-slate-200 shrink-0 ml-2">
                              ₹{item.price}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                  {items.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setExpandedItems(prev => ({ ...prev, [order.orderId || order.id]: !isExpanded }))}
                      className="text-[11px] text-blue-600 font-semibold hover:underline flex items-center gap-1 py-1"
                    >
                      {isExpanded ? (
                        <>Show less <ChevronUp className="w-3.5 h-3.5" /></>
                      ) : (
                        <>+{items.length - 2} more items <ChevronDown className="w-3.5 h-3.5" /></>
                      )}
                    </button>
                  )}
                </div>
              )}

              {/* Amount & Payment Info */}
              <div className="flex items-center justify-between py-2 border-t border-slate-100">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Total Amount</span>
                  <span className="text-base font-extrabold text-slate-900">
                    ₹{amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="text-right">
                  <span className={`inline-block px-2.5 py-0.5 rounded text-[11px] font-semibold border ${
                    isCod ? "bg-amber-50 text-amber-700 border-amber-200" :
                    isWallet ? "bg-purple-50 text-purple-700 border-purple-200" :
                    "bg-emerald-50 text-emerald-700 border-emerald-200"
                  }`}>
                    {paymentTypeDisplay}
                  </span>
                  <div className={`text-[11px] font-semibold mt-0.5 ${getPaymentStatusColor(order.paymentStatus)}`}>
                    {order.paymentStatus || "Pending"}
                  </div>
                </div>
              </div>

              {/* Action Buttons: Touch-optimized, minimum 44px tap targets */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                {/* Primary Lifecycle Status Button */}
                {orderStatusLower === "pending" && onAcceptOrder && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onAcceptOrder(order)}
                      disabled={isOrderLoading}
                      className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all disabled:opacity-50"
                    >
                      {isOrderLoading ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <>
                          <Check className="w-4 h-4 stroke-[3]" />
                          <span>Accept Order</span>
                        </>
                      )}
                    </button>
                    {canShowCancelAction(order) && onCancelOrder && (
                      <button
                        onClick={() => onCancelOrder(order)}
                        disabled={isOrderLoading}
                        className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-semibold text-xs flex items-center justify-center gap-1 active:scale-[0.98] transition-all disabled:opacity-50"
                      >
                        <X className="w-4 h-4 stroke-[2.5]" />
                        <span>Reject</span>
                      </button>
                    )}
                  </div>
                )}

                {(orderStatusLower === "accepted" || orderStatusLower === "confirmed") && onUpdateStatus && (
                  <button
                    onClick={() => onUpdateStatus(order, "preparing")}
                    disabled={isOrderLoading}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:bg-orange-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all disabled:opacity-50"
                  >
                    {isOrderLoading ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <>
                        <Package className="w-4 h-4" />
                        <span>Start Processing</span>
                      </>
                    )}
                  </button>
                )}

                {(orderStatusLower === "processing" || orderStatusLower === "preparing") && onUpdateStatus && (
                  <button
                    onClick={() => onUpdateStatus(order, "ready_for_pickup")}
                    disabled={isOrderLoading}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all disabled:opacity-50"
                  >
                    {isOrderLoading ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <>
                        <Check className="w-4 h-4 stroke-[3]" />
                        <span>Mark Ready for Pickup</span>
                      </>
                    )}
                  </button>
                )}

                {canAssignRider(order) && !order.deliveryPartnerName && !order.dispatch?.deliveryPartnerId &&
                  ["processing", "preparing", "ready_for_pickup", "ready"].includes(orderStatusLower) && (
                  <button
                    onClick={() => onAssignDeliveryPartner(order)}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all"
                  >
                    <Truck className="w-4 h-4" />
                    <span>Assign Delivery</span>
                  </button>
                )}

                {(orderStatusLower === "ready_for_pickup" || orderStatusLower === "ready") && onUpdateStatus && (
                  <button
                    onClick={() => onUpdateStatus(order, "delivered")}
                    disabled={isOrderLoading}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all disabled:opacity-50"
                  >
                    {isOrderLoading ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Mark Delivered</span>
                      </>
                    )}
                  </button>
                )}

                {/* Refund button if eligible */}
                {isRefundEligible(order) && (
                  order.refundStatus === "processed" || order.refundStatus === "initiated" ? (
                    <div className="w-full text-center py-2 bg-emerald-50 text-emerald-700 rounded-xl text-xs font-bold border border-emerald-200">
                      {order.paymentType === "Wallet" || order.payment?.method === "wallet" ? "Wallet Refunded" : "Refunded"}
                    </div>
                  ) : onRefund ? (
                    <button
                      onClick={() => onRefund(order)}
                      className={`w-full min-h-[42px] px-4 py-2 rounded-xl text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all ${
                        order.paymentType === "Wallet" || order.payment?.method === "wallet"
                          ? "bg-purple-600 hover:bg-purple-700"
                          : "bg-blue-600 hover:bg-blue-700"
                      }`}
                    >
                      <span>₹ Process Refund</span>
                    </button>
                  ) : null
                )}

                {/* Utility Buttons: View Details, Print, Cancel, Delete */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    onClick={() => onViewOrder(order)}
                    className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98] transition-all"
                  >
                    <Eye className="w-4 h-4 text-orange-500" />
                    <span>Details</span>
                  </button>

                  <button
                    onClick={() => onPrintOrder(order)}
                    className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98] transition-all"
                  >
                    <Printer className="w-4 h-4 text-blue-500" />
                    <span>Print</span>
                  </button>

                  {canAssignRider(order) && (
                    <button
                      onClick={() => onAssignDeliveryPartner(order)}
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98] transition-all"
                    >
                      <Truck className={`w-4 h-4 ${order.deliveryPartnerName ? "text-emerald-500" : "text-amber-500"}`} />
                      <span>{order.deliveryPartnerName ? "Reassign" : "Rider"}</span>
                    </button>
                  )}

                  {orderStatusLower !== "pending" && canShowCancelAction(order) && onCancelOrder && (
                    <button
                      onClick={() => onCancelOrder(order)}
                      disabled={isOrderLoading}
                      className="min-h-[42px] px-3 py-2 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-600 font-semibold text-xs flex items-center justify-center gap-1 active:scale-[0.98] transition-all disabled:opacity-50"
                      title="Cancel Order"
                    >
                      <X className="w-4 h-4" />
                      <span>Cancel</span>
                    </button>
                  )}

                  {onDeleteOrder && (
                    <button
                      onClick={() => onDeleteOrder(order)}
                      disabled={isDeleting}
                      className="min-h-[42px] px-3 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 font-semibold text-xs flex items-center justify-center shadow-2xs active:scale-[0.98] transition-all disabled:opacity-50"
                      title="Delete Order"
                    >
                      {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="px-4 sm:px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-slate-600 text-center sm:text-left">
            Showing <span className="font-semibold">{(currentPage - 1) * itemsPerPage + 1}</span> to{" "}
            <span className="font-semibold">{Math.min(currentPage * itemsPerPage, orders.length)}</span> of{" "}
            <span className="font-semibold">{orders.length}</span> orders
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
              className="px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all min-h-[38px]"
            >
              Previous
            </button>
            <div className="flex items-center gap-1">
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum
                if (totalPages <= 5) {
                  pageNum = i + 1
                } else if (currentPage <= 3) {
                  pageNum = i + 1
                } else if (currentPage >= totalPages - 2) {
                  pageNum = totalPages - 4 + i
                } else {
                  pageNum = currentPage - 2 + i
                }
                return (
                  <button
                    key={pageNum}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`px-3 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all min-h-[38px] ${currentPage === pageNum
                        ? "bg-emerald-500 text-white shadow-md"
                        : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                  >
                    {pageNum}
                  </button>
                )
              })}
            </div>
            <button
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all min-h-[38px]"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
