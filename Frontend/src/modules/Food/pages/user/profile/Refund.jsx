import CMSPage from "@food/components/user/CMSPage"
import { API_ENDPOINTS } from "@food/api/config"

// Uses the shared CMS page so it reads the USER-module content (admin: Pages & Social Media → Refund Policy).
export default function Refund() {
  return (
    <CMSPage
      endpoint={API_ENDPOINTS.ADMIN.REFUND_PUBLIC}
      title="Refund Policy"
      module="USER"
    />
  )
}
