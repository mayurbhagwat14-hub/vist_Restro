/**
 * Bottom safe-area handling for the Android app (Flutter InAppWebView).
 *
 * The app WebView is edge-to-edge: page content is drawn behind the Android system
 * navigation bar, but env(safe-area-inset-bottom) reports 0 there. Fixed bottom bars
 * (bottom nav, checkout bar, "View cart", order-details buttons...) then get cut off.
 *
 * All those bars use the CSS variable --app-safe-bottom (defined in global.css).
 * This sets it to a sensible value when the browser can't tell us the real inset.
 *
 * The native app can pass the exact inset (in CSS px) in any of these ways:
 *   - call window.setAppSafeBottom(<px>) via evaluateJavascript
 *   - set window.__APP_SAFE_BOTTOM__ = <px> before the page loads
 *   - open the page with ?safeBottom=<px> (remembered in localStorage)
 * Best fix on the native side: wrap the WebView in Flutter's SafeArea(bottom: true),
 * then call window.setAppSafeBottom(0).
 */

const STORAGE_KEY = "appSafeBottom"
const ANDROID_NAV_BAR_FALLBACK_PX = 48

const setVar = (px) => {
  const value = Math.max(0, Math.round(Number(px) || 0))
  document.documentElement.style.setProperty("--app-safe-bottom", `${value}px`)
}

/** Read the real env(safe-area-inset-bottom) in px (0 when unsupported) */
const measureEnvInset = () => {
  const probe = document.createElement("div")
  probe.style.cssText =
    "position:fixed;bottom:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom, 0px)"
  document.body.appendChild(probe)
  const px = parseFloat(getComputedStyle(probe).paddingBottom) || 0
  probe.remove()
  return px
}

const isAndroidAppWebView = () => {
  const ua = String(navigator.userAgent || "").toLowerCase()
  const isAndroid = ua.includes("android")
  const isWebView =
    Boolean(window.flutter_inappwebview) ||
    Boolean(window.ReactNativeWebView) ||
    ua.includes("; wv") ||
    ua.includes(" wv)") ||
    window.location.protocol === "file:"
  return isAndroid && isWebView
}

const readNativeOverride = () => {
  try {
    const fromQuery = new URLSearchParams(window.location.search).get("safeBottom")
    if (fromQuery !== null && fromQuery !== "" && Number.isFinite(Number(fromQuery))) {
      localStorage.setItem(STORAGE_KEY, String(Number(fromQuery)))
      return Number(fromQuery)
    }
  } catch { /* ignore */ }
  if (Number.isFinite(Number(window.__APP_SAFE_BOTTOM__))) return Number(window.__APP_SAFE_BOTTOM__)
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored !== null && Number.isFinite(Number(stored))) return Number(stored)
  } catch { /* ignore */ }
  return null
}

export function setupSafeArea() {
  if (typeof window === "undefined" || typeof document === "undefined") return

  // Native app can push the exact inset at any time
  window.setAppSafeBottom = (px) => {
    try { localStorage.setItem(STORAGE_KEY, String(Number(px) || 0)) } catch { /* ignore */ }
    setVar(px)
  }

  const apply = () => {
    const override = readNativeOverride()
    if (override !== null) return setVar(override)
    if (measureEnvInset() > 0) {
      // Browser reports a real inset -> keep the CSS default (env value)
      document.documentElement.style.removeProperty("--app-safe-bottom")
      return
    }
    if (isAndroidAppWebView()) setVar(ANDROID_NAV_BAR_FALLBACK_PX)
  }

  if (document.body) apply()
  else document.addEventListener("DOMContentLoaded", apply, { once: true })
}
