import { useState, useEffect, useRef, useCallback, useMemo } from "react"
import { useSearchParams } from "react-router-dom"
import io from "socket.io-client"
import { FileText, Calendar, Package } from "lucide-react"
import { adminAPI } from "@food/api"
import { API_BASE_URL } from "@food/api/config"
import { toast } from "sonner"
import OrdersTopbar from "@food/components/admin/orders/OrdersTopbar"
import OrdersTable from "@food/components/admin/orders/OrdersTable"
import FilterPanel from "@food/components/admin/orders/FilterPanel"
import ViewOrderDialog from "@food/components/admin/orders/ViewOrderDialog"
import SettingsDialog from "@food/components/admin/orders/SettingsDialog"
import RefundModal from "@food/components/admin/orders/RefundModal"
import AssignDeliveryPartnerModal from "@food/components/admin/orders/AssignDeliveryPartnerModal"
import { useOrdersManagement } from "@food/components/admin/orders/useOrdersManagement"
import { Loader2 } from "lucide-react"
import { OrdersDashboardSkeleton } from "@food/components/ui/loading-skeletons"
import { useDelayedLoading } from "@food/hooks/useDelayedLoading"
import { adminAlertSound } from "@food/utils/adminAlertSound"
import { canCurrentAdminManageOrders } from "@food/utils/adminRbac"
const debugLog = (...args) => {}
const debugWarn = (...args) => {}
const debugError = (...args) => {}


// Status configuration with titles, colors, and icons
const statusConfig = {
  "all": { title: "All Orders", color: "emerald", icon: FileText },
  "pending": { title: "Pending Orders", color: "amber", icon: Package },
  "accepted": { title: "Accepted Orders", color: "green", icon: Package },
  "processing": { title: "Processing Orders", color: "orange", icon: Package },
  "out-for-delivery": { title: "Out For Delivery", color: "blue", icon: Package },
  "delivered": { title: "Delivered Orders", color: "emerald", icon: Package },
  "canceled": { title: "Canceled Orders", color: "rose", icon: Package },
}

export default function OrdersPage({ statusKey = "all" }) {
  const config = statusConfig[statusKey] || statusConfig["all"]
  const canEdit = canCurrentAdminManageOrders("edit")
  const canDelete = canCurrentAdminManageOrders("delete")
  const [orders, setOrders] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [processingRefund, setProcessingRefund] = useState(null)
  const [processingActionOrderId, setProcessingActionOrderId] = useState(null)
  const [deletingOrderId, setDeletingOrderId] = useState(null)
  const [refundModalOpen, setRefundModalOpen] = useState(false)
  const [selectedOrderForRefund, setSelectedOrderForRefund] = useState(null)
  const [assignPartnerModalOpen, setAssignPartnerModalOpen] = useState(false)
  const [selectedOrderForAssign, setSelectedOrderForAssign] = useState(null)
  const showLoadingSkeleton = useDelayedLoading(isLoading, { delay: 120, minDuration: 360 })
  const socketRef = useRef(null)

  const fetchOrders = useCallback(async (options = {}) => {
    const { silent = false } = options

    try {
      if (!silent) setIsLoading(true)
      const params = {
        page: 1,
        limit: 1000,
        moduleType: "food",
        status:
          statusKey === "all"
            ? undefined
            : statusKey === "restaurant-cancelled"
              ? "cancelled"
              : statusKey,
        cancelledBy: statusKey === "restaurant-cancelled" ? "restaurant" : undefined,
      }

      const response = await adminAPI.getOrders(params)

      const rawOrders =
        response?.data?.data?.orders ??
        response?.data?.orders ??
        response?.data?.data?.docs ??
        response?.data?.data
      const nextOrders = Array.isArray(rawOrders) ? rawOrders : []

      if (response.data?.success) {
        setOrders(nextOrders)
      } else {
        debugError("Failed to fetch orders:", response.data)
        if (!silent) toast.error("Failed to fetch orders")
        setOrders([])
      }
    } catch (error) {
      debugError("Error fetching orders:", error)
      if (!silent) {
        toast.error(error.response?.data?.message || "Failed to fetch orders")
      }
      setOrders([])
    } finally {
      if (!silent) setIsLoading(false)
    }
  }, [statusKey])

  const normalizedOrders = useMemo(() => {
    const safeOrders = Array.isArray(orders) ? orders : []

    return safeOrders.filter(Boolean).map((order) => {
      const createdAtRaw = order.createdAt || order.created_at || order.orderDate || null
      const createdAtCandidate = createdAtRaw ? new Date(createdAtRaw) : null
      const createdAt =
        createdAtCandidate && !Number.isNaN(createdAtCandidate.getTime())
          ? createdAtCandidate
          : null
      const date = createdAt
        ? createdAt.toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }).toUpperCase()
        : ""
      const time = createdAt
        ? createdAt.toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
          }).toUpperCase()
        : ""

      const pricing = order.pricing || {}
      const subtotal = Number(pricing.subtotal || 0)
      const deliveryFee = Number(pricing.deliveryFee || 0)
      const platformFee = Number(pricing.platformFee || 0)
      const taxAmount = Number(pricing.tax || 0)
      const discountAmount = Number(pricing.discount || 0)
      const computedTotal = subtotal + deliveryFee + platformFee + taxAmount - discountAmount
      const totalAmount = Number(
        pricing.total != null ? pricing.total : computedTotal
      )

      const paymentMethod = order.payment?.method || order.paymentMethod || ""
      let paymentType = order.paymentType
      if (!paymentType) {
        if (paymentMethod === "cash" || paymentMethod === "cod") paymentType = "Cash on Delivery"
        else if (paymentMethod === "wallet") paymentType = "Wallet"
        else if (paymentMethod) paymentType = "Online"
        else paymentType = "N/A"
      }

      const backendStatus = String(order.orderStatus || "").toLowerCase()

      const paymentStatusRaw = order.payment?.status || ""
      let paymentStatus = order.paymentStatus
      if (!paymentStatus) {
        const s = String(paymentStatusRaw || "").toLowerCase()
        
        if (s === "refunded") {
          paymentStatus = "Refunded"
        } else if (s === "paid" || s === "authorized" || s === "captured" || s === "settled") {
          paymentStatus = (paymentType === "Cash on Delivery") ? "Collected" : "Paid"
        } else if (paymentType === "Cash on Delivery" && backendStatus === "delivered") {
          paymentStatus = "Collected"
        } else if (s === "failed") {
          paymentStatus = "Failed"
        } else {
          paymentStatus = "Pending"
        }
      }

      let displayStatus = order.orderStatus
      if (!backendStatus || backendStatus === "created") {
        displayStatus = "Pending"
      } else if (backendStatus === "pending_payment") {
        displayStatus = "Payment Pending"
      } else if (backendStatus === "confirmed") {
        displayStatus = "Accepted"
      } else if (backendStatus === "preparing") {
        displayStatus = "Processing"
      } else if (backendStatus === "ready_for_pickup" || backendStatus === "ready") {
        displayStatus = "Ready"
      } else if (backendStatus === "picked_up") {
        displayStatus = "Out For Delivery"
      } else if (backendStatus === "delivered") {
        displayStatus = "Delivered"
      } else if (backendStatus.includes("cancel")) {
        displayStatus = "Canceled"
      }

      const dp = order.dispatch?.deliveryPartnerId
      const deliveryPartnerName =
        order.deliveryPartnerName ||
        dp?.name ||
        ""
      const deliveryPartnerPhone =
        order.deliveryPartnerPhone ||
        dp?.phone ||
        ""

      const items = Array.isArray(order.items)
        ? order.items.map((item) => ({
            quantity: item.quantity || 1,
            name: item.name || item.foodName || item.title || "Item",
            price: item.price || 0,
            restaurantName: item.restaurantName
              ? item.restaurantName
              : (order.restaurant && !order.restaurant.includes(",")
                  ? order.restaurant
                  : (order.restaurantName && !order.restaurantName.includes(",")
                      ? order.restaurantName
                      : "")),
            restaurantId: item.restaurantId || order.restaurantId || ""
          }))
        : []

      const customerName = order.customerName || order.userId?.name || "N/A"
      const customerPhone = order.customerPhone || order.userId?.phone || "N/A"
      const restaurant =
        order.restaurant ||
        order.restaurantName ||
        order.restaurantId?.restaurantName ||
        ""

      return {
        ...order,
        id: order._id || order.id,
        orderId: order.orderId || order.id,
        date,
        time,
        customerName,
        customerPhone,
        restaurant,
        items,
        subtotal,
        totalItemAmount: subtotal,
        couponDiscount: discountAmount,
        itemDiscount: 0,
        deliveryCharge: deliveryFee,
        vatTax: taxAmount,
        platformFee,
        totalAmount,
        paymentType,
        paymentStatus,
        orderStatus: displayStatus,
        deliveryPartnerName,
        deliveryPartnerPhone,
        deliveryType: order.deliveryType || "Home Delivery",
        orderOtp: order.deliveryOtp,
        address: order.address || order.customerAddress || order.deliveryAddress,
        refundStatus: order.payment?.refund?.status || (order.payment?.status === 'refunded' ? 'processed' : null)
      }
    })
  }, [orders])

  const {
    searchQuery,
    setSearchQuery,
    isFilterOpen,
    setIsFilterOpen,
    isSettingsOpen,
    setIsSettingsOpen,
    isViewOrderOpen,
    setIsViewOrderOpen,
    selectedOrder,
    filters,
    setFilters,
    visibleColumns,
    filteredOrders,
    count,
    activeFiltersCount,
    restaurants,
    handleApplyFilters,
    handleResetFilters,
    handleExport,
    handleViewOrder,
    handlePrintOrder,
    toggleColumn,
    resetColumns,
  } = useOrdersManagement(normalizedOrders, statusKey, config.title, "food")

  useEffect(() => {
    fetchOrders({ silent: false })
  }, [fetchOrders])

  useEffect(() => {
    if (statusKey !== "all") return undefined

    const pollId = setInterval(() => {
      fetchOrders({ silent: true })
    }, 5000)

    return () => clearInterval(pollId)
  }, [statusKey, fetchOrders])

  useEffect(() => {
    if (statusKey !== "all") return undefined

    const backendUrl = import.meta.env?.VITE_SOCKET_URL || API_BASE_URL.replace(/\/api(\/v\d+)?\/?$/, "")
    // Backend disconnected - do not open Socket.IO (new backend in progress)
    if ((!import.meta.env?.VITE_SOCKET_URL && !API_BASE_URL) || !backendUrl || !backendUrl.startsWith("http")) {
      return undefined
    }

    const token = localStorage.getItem("admin_accessToken") || localStorage.getItem("accessToken") || ""
    const socket = io(backendUrl, {
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
      auth: { token },
      query: { token },
    })
    socketRef.current = socket

    // The new-order popup and its sound come from AdminNotificationManager; here only refresh.
    const refreshOrders = () => fetchOrders({ silent: true })

    socket.on("connect", () => {
      socket.emit("join-admin-orders")
    })
    socket.on("admin_new_order", refreshOrders)
    socket.on("admin_order_update", refreshOrders)

    return () => {
      socket.off("admin_new_order", refreshOrders)
      socket.off("admin_order_update", refreshOrders)
      socket.disconnect()
      socketRef.current = null
    }
  }, [statusKey, fetchOrders])

  const [searchParams] = useSearchParams()
  const orderIdFromUrl = searchParams.get("orderId")

  useEffect(() => {
    if (isViewOrderOpen) {
      adminAlertSound.stopAlert()
    }
  }, [isViewOrderOpen])

  useEffect(() => {
    if (orderIdFromUrl && normalizedOrders.length > 0) {
      const order = normalizedOrders.find(o => o.id === orderIdFromUrl || o._id === orderIdFromUrl || o.orderId === orderIdFromUrl)
      if (order) {
        handleViewOrder(order)
      }
    }
  }, [orderIdFromUrl, normalizedOrders, handleViewOrder])

  const handleAcceptOrder = async (order) => {
    adminAlertSound.stopAlert()
    const orderIdToUse = order.id || order._id || order.orderId
    if (!orderIdToUse) {
      toast.error("Order ID not found")
      return
    }

    try {
      setProcessingActionOrderId(order.id || order.orderId)
      const response = await adminAPI.acceptOrder(orderIdToUse)
      if (response.data?.success) {
        toast.success(response.data?.message || `Order ${order.orderId} accepted`)
        await fetchOrders({ silent: true })
      } else {
        toast.error(response.data?.message || "Failed to accept order")
      }
    } catch (error) {
      debugError("Error accepting order:", error)
      toast.error(error.response?.data?.message || "Failed to accept order")
    } finally {
      setProcessingActionOrderId(null)
    }
  }

  const handleUpdateStatus = async (order, status) => {
    adminAlertSound.stopAlert()
    const orderIdToUse = order.id || order._id || order.orderId
    if (!orderIdToUse) {
      toast.error("Order ID not found")
      return
    }

    try {
      setProcessingActionOrderId(order.id || order.orderId)
      const response = await adminAPI.updateOrderStatus(orderIdToUse, { orderStatus: status })
      if (response.data?.success || response.status === 200) {
        toast.success(`Order status updated`)
        await fetchOrders({ silent: true })
      } else {
        toast.error(response.data?.message || "Failed to update order status")
      }
    } catch (error) {
      debugError("Error updating order status:", error)
      toast.error(error.response?.data?.message || "Failed to update order status")
    } finally {
      setProcessingActionOrderId(null)
    }
  }

  const handleRejectOrder = async (order) => {
    const orderIdToUse = order.id || order._id || order.orderId
    if (!orderIdToUse) {
      toast.error("Order ID not found")
      return
    }

    const reason = prompt(
      `Enter rejection reason for order ${order.orderId}:`,
      "Order rejected by admin",
    )

    if (reason === null) return

    try {
      setProcessingActionOrderId(order.id || order.orderId)
      const response = await adminAPI.rejectOrder(orderIdToUse, reason)
      if (response.data?.success) {
        toast.success(response.data?.message || `Order ${order.orderId} rejected`)
        await fetchOrders({ silent: true })
      } else {
        toast.error(response.data?.message || "Failed to reject order")
      }
    } catch (error) {
      debugError("Error rejecting order:", error)
      toast.error(error.response?.data?.message || "Failed to reject order")
    } finally {
      setProcessingActionOrderId(null)
    }
  }

  const handleCancelOrder = async (order) => {
    const orderIdToUse = order.id || order._id || order.orderId
    if (!orderIdToUse) {
      toast.error("Order ID not found")
      return
    }

    const isWithRider = ["out for delivery", "picked_up", "reached_drop"].includes(
      String(order.orderStatus || "").trim().toLowerCase(),
    )
    const reason = prompt(
      `${isWithRider ? "This order is already out for delivery. Online or wallet payment will be refunded.\n\n" : ""}Enter cancellation reason for order ${order.orderId}:`,
      "Order cancelled by admin",
    )

    if (reason === null) return

    try {
      setProcessingActionOrderId(order.id || order.orderId)
      const response = await adminAPI.rejectOrder(orderIdToUse, reason)
      if (response.data?.success) {
        toast.success(`Order ${order.orderId} cancelled`)
        if (response.data?.data?.order?.payment?.refund?.status === "failed") {
          toast.warning("Automatic refund failed. Please process the refund manually.", { duration: 10000 })
        }
        await fetchOrders({ silent: true })
      } else {
        toast.error(response.data?.message || "Failed to cancel order")
      }
    } catch (error) {
      debugError("Error cancelling order:", error)
      toast.error(error.response?.data?.message || "Failed to cancel order")
    } finally {
      setProcessingActionOrderId(null)
    }
  }

  const handleDeassignAndResend = async (order) => {
    const orderIdToUse = order.id || order._id || order.orderId
    if (!orderIdToUse) {
      toast.error("Order ID not found")
      return
    }

    const confirmed = window.confirm(
      `Deassign the current delivery partner from order ${order.orderId} and resend it to other eligible delivery partners?`,
    )
    if (!confirmed) return

    try {
      setProcessingActionOrderId(order.id || order.orderId)
      const response = await adminAPI.deassignAndResendOrder(orderIdToUse)
      toast.success(
        response?.data?.message ||
          "Delivery partner deassigned and order dispatch restarted",
      )
      await fetchOrders({ silent: true })
    } catch (error) {
      debugError("Error reassigning order:", error)
      toast.error(
        error?.response?.data?.message || "Failed to deassign and resend order",
      )
      await fetchOrders({ silent: true })
    } finally {
      setProcessingActionOrderId(null)
    }
  }

  const handleResendNotification = async (order) => {
    const orderIdToUse = order.id || order._id || order.orderId
    if (!orderIdToUse) {
      toast.error("Order ID not found")
      return
    }

    try {
      setProcessingActionOrderId(order.id || order.orderId)
      const response = await adminAPI.resendDeliveryNotification(orderIdToUse)
      toast.success(
        response?.data?.message ||
          "Notification resent to delivery partners successfully",
      )
      await fetchOrders({ silent: true })
    } catch (error) {
      debugError("Error resending notification:", error)
      toast.error(
        error?.response?.data?.message || "Failed to resend notification",
      )
      await fetchOrders({ silent: true })
    } finally {
      setProcessingActionOrderId(null)
    }
  }

  const handleDeleteOrder = async (order) => {
    const orderIdToUse = order.id || order._id || order.orderId
    if (!orderIdToUse) {
      toast.error("Order ID not found")
      return
    }

    const shouldDelete = confirm(
      `Delete order ${order.orderId} permanently?\n\nThis will remove it from customer and delivery apps as well.`,
    )

    if (!shouldDelete) return

    try {
      setDeletingOrderId(order.id || order.orderId)
      const response = await adminAPI.deleteOrder(orderIdToUse)
      if (response.data?.success) {
        toast.success(response.data?.message || `Order ${order.orderId} deleted`)
        await fetchOrders({ silent: true })
      } else {
        toast.error(response.data?.message || "Failed to delete order")
      }
    } catch (error) {
      debugError("Error deleting order:", error)
      toast.error(error.response?.data?.message || "Failed to delete order")
    } finally {
      setDeletingOrderId(null)
    }
  }

  // Handle refund button click - show modal for wallet payments, confirm dialog for others
  const handleRefund = (order) => {
    const isWalletPayment = order.paymentType === "Wallet" || order.payment?.method === "wallet";
    
    if (isWalletPayment) {
      // Show modal for wallet refunds
      setSelectedOrderForRefund(order)
      setRefundModalOpen(true)
    } else {
      // For non-wallet payments, use the old confirm dialog flow
      const confirmMessage = `Are you sure you want to process refund for order ${order.orderId}?\n\nThis will initiate a Razorpay refund to the customer's original payment method.`;
      
      if (!confirm(confirmMessage)) {
        return
      }
      
      processRefund(order, null) // null amount means use default
    }
  }

  // Process refund with amount
  const processRefund = async (order, refundAmount = null) => {
    // Try using MongoDB _id first (more reliable for route matching), then fallback to orderId string
    // Backend accepts either MongoDB ObjectId (24 chars) or orderId string
    // Using MongoDB _id is more reliable for route matching (no dashes/special chars)
    const orderIdToUse = order.id || order._id || order.orderId
    
    if (!orderIdToUse) {
      debugError('? No orderId found in order object:', order)
      toast.error('Order ID not found. Please refresh the page and try again.')
      return
    }
    
    debugLog('?? Order details for refund:', {
      orderIdString: order.orderId,
      mongoId: order.id,
      orderIdToUse,
      willUse: order.orderId ? 'orderId string' : 'MongoDB _id',
      refundAmount
    })

    try {
      setProcessingRefund(orderIdToUse)
      
      debugLog('?? Processing refund for order:', {
        orderId: order.orderId,
        id: order.id,
        _id: order._id,
        orderIdToUse,
        refundAmount,
        url: `/api/admin/orders/${orderIdToUse}/refund`
      })
      
      // Include refundAmount in request body if provided (ensure it's a number)
      const requestData = refundAmount !== null ? { refundAmount: parseFloat(refundAmount) } : {}
      debugLog('?? Request data being sent:', requestData)
      const response = await adminAPI.processRefund(orderIdToUse, requestData)
      
      if (response.data?.success) {
        const isWalletPayment = order.paymentType === "Wallet" || order.payment?.method === "wallet";
        toast.success(response.data?.message || (isWalletPayment 
          ? `Wallet refund of \u20B9${refundAmount || order.totalAmount} processed successfully for order ${order.orderId}`
          : `Refund sent to the original payment method for order ${order.orderId}`))
        // Update the order in the local state immediately to show "Refunded" status
        setOrders(prevOrders => 
          prevOrders.map(o => 
            (o.id === order.id || o.orderId === order.orderId)
              ? { ...o, refundStatus: 'processed' } // Wallet refunds are instant, so mark as processed
              : o
          )
        )
        // Refresh the orders list to get updated data
        await fetchOrders({ silent: true })
      } else {
        toast.error(response.data?.message || "Failed to process refund")
      }
    } catch (error) {
      debugError("? Error processing refund:", error)
      
      // Log full error details for debugging
      const errorDetails = {
        message: error.message,
        status: error.response?.status,
        statusText: error.response?.statusText,
        data: error.response?.data,
        url: error.config?.url,
        baseURL: error.config?.baseURL,
        fullURL: error.config?.baseURL + error.config?.url,
        orderId: orderIdToUse,
        refundAmount: refundAmount,
        order: {
          id: order.id,
          orderId: order.orderId,
          _id: order._id
        },
        stack: error.stack
      }
      debugError("? Error details:", JSON.stringify(errorDetails, null, 2))
      
      // Show more specific error message
      let errorMessage = "Failed to process refund"
      
      if (error.response) {
        // Server responded with error
        if (error.response.status === 404) {
          errorMessage = `Order not found (ID: ${orderIdToUse}). Please check if the order exists.`
        } else if (error.response.status === 400) {
          errorMessage = error.response.data?.message || "Invalid request. Please check the refund amount."
        } else if (error.response.status === 500) {
          errorMessage = error.response.data?.message || "Server error. Please try again later."
        } else if (error.response.data?.message) {
          errorMessage = error.response.data.message
        } else {
          errorMessage = `Error ${error.response.status}: ${error.response.statusText || "Unknown error"}`
        }
      } else if (error.request) {
        // Request was made but no response received
        errorMessage = "Network error. Please check your internet connection and try again."
      } else {
        // Error in setting up the request
        errorMessage = error.message || "Failed to process refund"
      }
      
      debugError("? Final error message:", errorMessage)
      toast.error(errorMessage)
    } finally {
      setProcessingRefund(null)
      setRefundModalOpen(false)
      setSelectedOrderForRefund(null)
    }
  }

  // Handle refund confirmation from modal
  const handleRefundConfirm = (amount) => {
    if (selectedOrderForRefund) {
      processRefund(selectedOrderForRefund, amount)
    }
  }

  // Manual delivery partner assignment (admin picks the rider)
  const handleOpenAssignModal = useCallback((order) => {
    setSelectedOrderForAssign(order)
    setAssignPartnerModalOpen(true)
  }, [])

  const handleOrderAssigned = useCallback(() => {
    fetchOrders({ silent: true })
  }, [fetchOrders])

  // Refresh when a rider is assigned, accepts or rejects.
  useEffect(() => {
    window.addEventListener("adminDispatchUpdated", handleOrderAssigned)
    return () => window.removeEventListener("adminDispatchUpdated", handleOrderAssigned)
  }, [handleOrderAssigned])

  if (showLoadingSkeleton) {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-slate-50 p-4 lg:p-6">
        <OrdersDashboardSkeleton />
      </div>
    )
  }

  return (
    <div className="p-4 lg:p-6 bg-slate-50 min-h-screen w-full max-w-full overflow-x-hidden">
      <OrdersTopbar 
        title={config.title} 
        count={count} 
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        onFilterClick={() => setIsFilterOpen(true)}
        activeFiltersCount={activeFiltersCount}
        onExport={handleExport}
        onSettingsClick={() => setIsSettingsOpen(true)}
      />
      <FilterPanel
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        filters={filters}
        setFilters={setFilters}
        onApply={handleApplyFilters}
        onReset={handleResetFilters}
        restaurants={restaurants}
      />
      <SettingsDialog
        isOpen={isSettingsOpen}
        onOpenChange={setIsSettingsOpen}
        visibleColumns={visibleColumns}
        toggleColumn={toggleColumn}
        resetColumns={resetColumns}
        columnsConfig={{
          si: "Serial Number",
          orderId: "Order ID",
          orderDate: "Order Date",
          customer: "Customer Information",
          foodItems: "Food Items",
          totalAmount: "Total Amount",
          paymentType: "Payment Type",
          paymentCollectionStatus: "Payment Status",
          orderStatus: "Order Status",
          actions: "Actions",
        }}
      />
      <ViewOrderDialog
        isOpen={isViewOrderOpen}
        onOpenChange={setIsViewOrderOpen}
        order={selectedOrder}
      />
      <RefundModal
        isOpen={refundModalOpen}
        onOpenChange={setRefundModalOpen}
        order={selectedOrderForRefund}
        onConfirm={handleRefundConfirm}
        isProcessing={processingRefund !== null}
      />
      <AssignDeliveryPartnerModal
        isOpen={assignPartnerModalOpen}
        onOpenChange={setAssignPartnerModalOpen}
        order={selectedOrderForAssign}
        onAssigned={handleOrderAssigned}
      />
      <OrdersTable
        orders={filteredOrders} 
        visibleColumns={visibleColumns}
        onViewOrder={handleViewOrder}
        onPrintOrder={handlePrintOrder}
        onRefund={canEdit ? handleRefund : undefined}
        onDeleteOrder={canDelete ? handleDeleteOrder : undefined}
        onAcceptOrder={canEdit ? handleAcceptOrder : undefined}
        onUpdateStatus={canEdit ? handleUpdateStatus : undefined}
        onRejectOrder={canEdit ? handleRejectOrder : undefined}
        onDeassignAndResend={canEdit ? handleDeassignAndResend : undefined}
        onResendNotification={canEdit ? handleResendNotification : undefined}
        onCancelOrder={canEdit ? handleCancelOrder : undefined}
        actionLoadingOrderId={processingActionOrderId}
        deletingOrderId={deletingOrderId}
        showAssignedDeliveryPartner={statusKey === "all"}
        onAssignDeliveryPartner={canEdit ? handleOpenAssignModal : undefined}
      />
    </div>
  )
}
