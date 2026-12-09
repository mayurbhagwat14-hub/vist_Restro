import { deliveryAPI } from "@food/api"

/** Current GPS position, or null if unavailable / denied / timed out. */
export function getCurrentPosition(timeoutMs = 10000) {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) return resolve(null)
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
    )
  })
}

/** Message the backend sent with a failed request (e.g. "You are outside your delivery zone"). */
export function getApiErrorMessage(err, fallback = "Could not update your status. Please try again.") {
  return err?.response?.data?.error || err?.response?.data?.message || err?.message || fallback
}

/**
 * Switch the rider online/offline. Going online sends the current GPS so the backend can check
 * the rider is inside their delivery zone. Throws (with the backend message) if it refuses.
 */
export async function setRiderOnline(next) {
  if (!next) {
    await deliveryAPI.updateOnlineStatus(false)
    return
  }
  const pos = await getCurrentPosition()
  if (pos) {
    await deliveryAPI.updateLocation(pos.lat, pos.lng, true)
  } else {
    // Backend falls back to a recent saved location, otherwise asks the rider to enable GPS.
    await deliveryAPI.updateOnlineStatus(true)
  }
}
