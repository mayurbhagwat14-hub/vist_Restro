import { useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { orderAPI } from "@food/api"
import InvoiceSheet from "@food/components/user/InvoiceSheet"

/** Opens the invoice of one order; closing it goes to the order's details. */
export default function OrderInvoice() {
  const { orderId } = useParams()
  const navigate = useNavigate()
  const [order, setOrder] = useState(null)

  useEffect(() => {
    let isActive = true
    orderAPI
      .getOrderDetails(orderId)
      .then((response) => {
        const found = response?.data?.data?.order || response?.data?.order
        if (!found) throw new Error("Order not found")
        if (isActive) setOrder(found)
      })
      .catch(() => {
        if (!isActive) return
        toast.error("Failed to load invoice")
        navigate("/user/orders", { replace: true })
      })
    return () => {
      isActive = false
    }
  }, [orderId, navigate])

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f5f5f5] dark:bg-[#0a0a0a]">
      {order ? (
        <InvoiceSheet order={order} onClose={() => navigate(`/user/orders/${orderId}`, { replace: true })} />
      ) : (
        <Loader2 className="h-8 w-8 animate-spin text-[#5C381E]" />
      )}
    </div>
  )
}
