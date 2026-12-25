import { useEffect, useState } from "react"
import { Navigate, useLocation } from "react-router-dom"
import { adminAPI } from "@food/api"
import { clearModuleAuth, getCurrentUser, isModuleAuthenticated, setAuthData } from "@food/utils/auth"
import { canAccessAdminPath, findFirstAllowedAdminPath } from "@food/utils/adminRbac"
import Loader from "@food/components/Loader"

export default function ProtectedRoute({ children }) {
  const location = useLocation()
  const isAuthenticated = isModuleAuthenticated("admin")
  const [checking, setChecking] = useState(() => !isModuleAuthenticated("admin") || !getCurrentUser("admin"))
  const [authError, setAuthError] = useState(false)
  // Re-runs the path check below once fresh permissions are stored.
  const [, setProfileSyncedAt] = useState(0)

  useEffect(() => {
    let isMounted = true

    const syncAdminProfile = async () => {
      if (!isAuthenticated) {
        if (isMounted) setChecking(false)
        return
      }
      try {
        const res = await adminAPI.getCurrentAdmin()
        const user =
          res?.data?.data?.user ??
          res?.data?.user ??
          res?.data?.data ??
          res?.data
        const token = localStorage.getItem("admin_accessToken")
        const refreshToken = localStorage.getItem("admin_refreshToken")
        if (token && user) {
          setAuthData("admin", token, user, refreshToken)
          window.dispatchEvent(new Event("adminAuthChanged"))
        }
        if (isMounted) {
          setAuthError(false)
          setChecking(false)
          setProfileSyncedAt(Date.now())
        }
      } catch (_error) {
        if (_error?.response?.status === 401 || _error?.response?.status === 403) {
          clearModuleAuth("admin");
          if (isMounted) {
            setAuthError(true);
            setChecking(false);
          }
        } else {
          // Network or server error - don't kick user out
          if (isMounted) {
            setChecking(false);
          }
        }
      }
    }

    syncAdminProfile()

    return () => {
      isMounted = false
    }
  }, [isAuthenticated])

  if (!isAuthenticated) {
    return <Navigate to="/admin/login" state={{ from: location.pathname }} replace />
  }
  if (authError) {
    return <Navigate to="/admin/login" state={{ from: location.pathname }} replace />
  }
  if (checking) {
    return (
      <div className="min-h-screen bg-neutral-100 dark:bg-[#121212] flex items-center justify-center">
        <Loader message="Loading Admin Panel..." />
      </div>
    )
  }

  const adminUser = getCurrentUser("admin")
  if (!canAccessAdminPath(location.pathname, "view")) {
    return <Navigate to={findFirstAllowedAdminPath(adminUser)} replace />
  }

  return children
}
