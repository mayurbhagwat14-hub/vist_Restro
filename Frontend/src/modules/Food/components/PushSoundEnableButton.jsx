import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { BellRing, Volume2, X } from "lucide-react";
import { Button } from "@food/components/ui/button";
import { enablePushNotificationSound, isPushSoundEnabled, registerWebPushForCurrentModule } from "@food/utils/firebaseMessaging";

function isMobileDevice() {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;

  const userAgent = navigator.userAgent || "";
  const isMobileUserAgent = /Android|iPhone|iPad|iPod|Mobile|IEMobile|Opera Mini/i.test(userAgent);
  const isSmallViewport = window.matchMedia?.("(max-width: 768px)")?.matches;
  const isWebView =
    Boolean(window.ReactNativeWebView) ||
    Boolean(window.flutter_inappwebview) ||
    /\bwv\b|WebView/i.test(userAgent);

  return Boolean(isMobileUserAgent || isSmallViewport || isWebView);
}

export default function PushSoundEnableButton() {
  const location = useLocation();
  const [enabled, setEnabled] = useState(() => isPushSoundEnabled());
  const [permission, setPermission] = useState(() =>
    typeof Notification === "undefined" ? "unsupported" : Notification.permission,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isMobile, setIsMobile] = useState(() => isMobileDevice());
  const [dismissed, setDismissed] = useState(false);
  const isAdminRoute = location.pathname.startsWith("/admin");
  const isCustomerLoggedIn = Boolean(localStorage.getItem("user_accessToken"));
  const shouldShowPrompt = useMemo(() => {
    if (isAdminRoute || dismissed) return false;
    // On phones only ask for the permission; without it no order update reaches a closed app.
    if (isMobile) return permission === "default" && isCustomerLoggedIn;
    if (permission === "denied") return false;
    return permission !== "granted" || !enabled;
  }, [dismissed, enabled, isAdminRoute, isCustomerLoggedIn, isMobile, permission]);

  useEffect(() => {
    const syncState = () => {
      setEnabled(isPushSoundEnabled());
      setIsMobile(isMobileDevice());
      setPermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    };

    window.addEventListener("push-sound-enabled", syncState);
    window.addEventListener("resize", syncState);

    return () => {
      window.removeEventListener("push-sound-enabled", syncState);
      window.removeEventListener("resize", syncState);
    };
  }, []);

  const handleEnable = async () => {
    setIsSubmitting(true);
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      const requestedPermission = await Notification.requestPermission();
      setPermission(requestedPermission);
      if (requestedPermission !== "granted") {
        setIsSubmitting(false);
        return;
      }
      registerWebPushForCurrentModule().catch(() => {});
    }

    const success = await enablePushNotificationSound();
    setEnabled(success || isPushSoundEnabled());
    setPermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    setIsSubmitting(false);
  };

  if (!shouldShowPrompt) return null;

  const title = permission === "granted" ? "Enable push sound" : "Enable notifications";
  const description =
    permission === "granted"
      ? "Click once to allow notification sound in this browser."
      : "Get order updates even when the app is closed or your phone is locked.";
  const buttonLabel =
    permission === "granted"
      ? "Enable Sound"
      : "Allow Notifications";

  return (
    <div className="fixed bottom-24 right-4 z-[100] max-w-[calc(100vw-2rem)] md:bottom-4">
      <div className="rounded-2xl border border-amber-200 bg-white/95 p-3 shadow-lg backdrop-blur">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
          <BellRing className="h-4 w-4 text-amber-600" />
          <span className="flex-1">{title}</span>
          <button type="button" aria-label="Not now" onClick={() => setDismissed(true)} className="p-1 text-slate-500">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-3 text-xs text-slate-600">
          {description}
        </p>
        <Button
          type="button"
          onClick={handleEnable}
          disabled={isSubmitting}
          className="h-9 w-full bg-slate-900 text-white hover:bg-slate-800"
        >
          <Volume2 className="mr-2 h-4 w-4" />
          {isSubmitting ? "Enabling..." : buttonLabel}
        </Button>
      </div>
    </div>
  );
}
