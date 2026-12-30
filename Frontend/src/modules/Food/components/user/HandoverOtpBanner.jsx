import { useEffect, useState } from "react";
import { ShieldCheck, X } from "lucide-react";

const FINISHED_STATUS = /^(delivered|cancelled)/;

/**
 * Shows the handover OTP on every customer page from the moment the rider reaches the
 * customer until the OTP is verified. The events come from useUserNotifications, which
 * also asks the server for a waiting OTP each time the app is opened again.
 */
export default function HandoverOtpBanner() {
  const [otps, setOtps] = useState([]);

  useEffect(() => {
    const handleOtp = ({ detail = {} }) => {
      const id = String(detail.orderMongoId || detail.orderId || "");
      if (!id || !detail.otp) return;
      setOtps((prev) => [
        ...prev.filter((item) => item.id !== id),
        { id, orderId: detail.orderId, otp: String(detail.otp) },
      ]);
    };
    const handleStatus = ({ detail = {} }) => {
      const isDone =
        detail.deliveryVerification?.dropOtp?.verified || FINISHED_STATUS.test(String(detail.orderStatus || ""));
      if (!isDone) return;
      const ids = [detail.orderMongoId, detail.orderId].map(String);
      setOtps((prev) => prev.filter((item) => !ids.includes(item.id)));
    };

    window.addEventListener("deliveryDropOtp", handleOtp);
    window.addEventListener("orderStatusNotification", handleStatus);
    return () => {
      window.removeEventListener("deliveryDropOtp", handleOtp);
      window.removeEventListener("orderStatusNotification", handleStatus);
    };
  }, []);

  if (otps.length === 0) return null;

  return (
    <div
      role="alert"
      className="fixed left-4 right-4 z-[9990] mx-auto max-w-md space-y-2"
      style={{ bottom: "calc(5.25rem + var(--app-safe-bottom, 0px))" }}
    >
      {otps.map((item) => (
        <div key={item.id} className="flex items-center gap-3 rounded-2xl border border-orange-200 bg-white p-4 shadow-2xl">
          <ShieldCheck className="h-8 w-8 shrink-0 text-[#5C381E]" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-gray-900">Arrived at your doorstep</p>
            <p className="truncate text-xs text-gray-600">Share this OTP to receive order #{item.orderId}</p>
          </div>
          <p className="text-2xl font-black tracking-[0.2em] text-[#5C381E]">{item.otp}</p>
          <button
            type="button"
            aria-label="Hide OTP"
            onClick={() => setOtps((prev) => prev.filter((other) => other.id !== item.id))}
            className="shrink-0 p-1 text-gray-400"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
