import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { GoogleMap, Marker, OverlayViewF, PolylineF, OVERLAY_MOUSE_TARGET } from "@react-google-maps/api"
import { Bike, Loader2, MapPinOff, Maximize2, Minimize2, Navigation, LocateFixed, Map as MapIcon } from "lucide-react"
import { useGoogleMapsLoader } from "@food/utils/googleMapsLoader"
import { RESTAURANT_PIN_SVG, CUSTOMER_PIN_SVG } from "@food/constants/mapIcons"

const svgUrl = (svg) => `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`

/** [lng, lat] (GeoJSON) or {lat,lng} -> {lat,lng} | null */
const toLatLng = (value) => {
  if (!value) return null
  if (Array.isArray(value) && value.length >= 2) {
    const [lng, lat] = value.map(Number)
    return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0) ? { lat, lng } : null
  }
  const lat = Number(value.lat ?? value.latitude)
  const lng = Number(value.lng ?? value.longitude)
  return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0) ? { lat, lng } : null
}

const toRad = (d) => (d * Math.PI) / 180
const distanceKm = (a, b) => {
  const R = 6371
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}
/** Compass bearing (0 = north) from a to b */
const bearing = (a, b) => {
  const y = Math.sin(toRad(b.lng - a.lng)) * Math.cos(toRad(b.lat))
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lng - a.lng))
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}
const formatKm = (km) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`)

const MAP_OPTIONS = {
  disableDefaultUI: true,
  zoomControl: false,
  clickableIcons: false,
  gestureHandling: "greedy",
  styles: [
    { featureType: "poi", stylers: [{ visibility: "off" }] },
    { featureType: "transit", stylers: [{ visibility: "off" }] },
    { featureType: "road", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  ],
}

const ROUTE_REFRESH_METERS = 150
const ROUTE_REFRESH_MS = 45000
// Glide lasts about as long as the gap between GPS fixes (rider app sends every ~7s / 25m),
// so the scooter keeps moving continuously instead of jump-and-wait.
const GLIDE_MIN_MS = 1000
const GLIDE_MAX_MS = 6500

/**
 * Smoothly tween the rider between GPS fixes (like Zomato/Swiggy) instead of jumping.
 */
function useGlidingPosition(target) {
  const [pos, setPos] = useState(target)
  const fromRef = useRef(target)
  const rafRef = useRef(null)
  const lastFixAtRef = useRef(0)

  useEffect(() => {
    if (!target) return
    const from = fromRef.current
    // First fix, or a teleport (> 2 km): snap instead of gliding across the city
    if (!from || distanceKm(from, target) > 2) {
      fromRef.current = target
      setPos(target)
      return
    }
    cancelAnimationFrame(rafRef.current)
    const start = performance.now()
    const gap = lastFixAtRef.current ? start - lastFixAtRef.current : GLIDE_MIN_MS
    lastFixAtRef.current = start
    const duration = Math.min(GLIDE_MAX_MS, Math.max(GLIDE_MIN_MS, gap * 0.9))
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration)
      const e = 1 - (1 - t) ** 2 // easeOutQuad: natural deceleration into the new fix
      const next = { lat: from.lat + (target.lat - from.lat) * e, lng: from.lng + (target.lng - from.lng) * e }
      fromRef.current = next
      setPos(next)
      if (t < 1) rafRef.current = requestAnimationFrame(step)
    }
    rafRef.current = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafRef.current)
  }, [target?.lat, target?.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  return pos
}

/** Rider pin: upright scooter badge + pulsing ring + a direction arrow that rotates with heading */
function RiderPin({ heading }) {
  return (
    <div style={{ transform: "translate(-50%, -50%)", position: "relative", width: 64, height: 64, pointerEvents: "none" }}>
      <span className="absolute inset-0 rounded-full bg-[#5C381E]/25 animate-ping" style={{ animationDuration: "2s" }} />
      <span className="absolute inset-[10px] rounded-full bg-[#5C381E]/15" />
      {/* heading arrow */}
      <div
        className="absolute inset-0"
        style={{ transform: `rotate(${heading}deg)`, transition: "transform 0.8s ease-out" }}
      >
        <svg width="64" height="64" viewBox="0 0 64 64" className="absolute inset-0">
          <path d="M32 2 L40 16 L32 12 L24 16 Z" fill="#5C381E" stroke="white" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      </div>
      <div className="absolute inset-[14px] rounded-full bg-white shadow-lg border-[3px] border-[#5C381E] flex items-center justify-center text-[18px]">
        🛵
      </div>
    </div>
  )
}

/**
 * Customer-side live tracking map (Zomato style):
 * - rider glides smoothly between GPS updates with a heading arrow
 * - real driving route (Google Directions) from rider -> restaurant (before pickup) or -> customer
 * - ETA & distance from the route
 * - "Driving mode" camera follows the rider; Overview fits everything; fullscreen toggle
 */
export default function LiveRiderMap({ restaurantCoords, customerCoords, riderPosition, heading = 0, towardsCustomer = false }) {
  const { isLoaded, loadError } = useGoogleMapsLoader()
  const mapRef = useRef(null)
  const [now, setNow] = useState(Date.now())
  const [follow, setFollow] = useState(true)
  const [fullscreen, setFullscreen] = useState(false)
  const [route, setRoute] = useState(null) // { path, durationSec, distanceM }
  const lastRouteRef = useRef({ origin: null, at: 0, targetKey: "" })

  const restaurant = useMemo(() => toLatLng(restaurantCoords), [restaurantCoords])
  const customer = useMemo(() => toLatLng(customerCoords), [customerCoords])
  const riderTarget = useMemo(() => toLatLng(riderPosition), [riderPosition?.lat, riderPosition?.lng, riderPosition?.latitude, riderPosition?.longitude]) // eslint-disable-line react-hooks/exhaustive-deps
  const rider = useGlidingPosition(riderTarget)
  const destination = towardsCustomer ? customer : restaurant

  // Heading: use GPS heading when sent, else derive it from movement
  const prevTargetRef = useRef(null)
  const [derivedHeading, setDerivedHeading] = useState(heading || 0)
  useEffect(() => {
    if (!riderTarget) return
    const prev = prevTargetRef.current
    if (Number(heading) > 0) setDerivedHeading(Number(heading))
    else if (prev && distanceKm(prev, riderTarget) > 0.008) setDerivedHeading(bearing(prev, riderTarget))
    else if (!prev && destination) setDerivedHeading(bearing(riderTarget, destination))
    prevTargetRef.current = riderTarget
  }, [riderTarget, heading]) // eslint-disable-line react-hooks/exhaustive-deps

  // Keep "updated Xs ago" fresh
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 10000)
    return () => clearInterval(t)
  }, [])

  // ---------- Driving route (throttled) ----------
  useEffect(() => {
    if (!isLoaded || !window.google?.maps?.DirectionsService) return
    const origin = riderTarget || (towardsCustomer ? restaurant : null)
    if (!origin || !destination) { setRoute(null); return }
    const targetKey = `${destination.lat},${destination.lng}`
    const last = lastRouteRef.current
    const movedM = last.origin ? distanceKm(last.origin, origin) * 1000 : Infinity
    if (last.targetKey === targetKey && movedM < ROUTE_REFRESH_METERS && Date.now() - last.at < ROUTE_REFRESH_MS) return
    lastRouteRef.current = { origin, at: Date.now(), targetKey }

    let cancelled = false
    new window.google.maps.DirectionsService().route(
      { origin, destination, travelMode: window.google.maps.TravelMode.DRIVING },
      (result, status) => {
        if (cancelled) return
        const leg = result?.routes?.[0]?.legs?.[0]
        if (status === "OK" && leg) {
          setRoute({
            path: result.routes[0].overview_path.map((p) => ({ lat: p.lat(), lng: p.lng() })),
            durationSec: leg.duration?.value || 0,
            distanceM: leg.distance?.value || 0,
          })
        } else {
          setRoute(null) // falls back to straight dashed line
        }
      },
    )
    return () => { cancelled = true }
  }, [isLoaded, riderTarget, destination, towardsCustomer, restaurant])

  // ---------- Camera ----------
  const fitAll = useCallback(() => {
    const map = mapRef.current
    if (!map || !window.google?.maps) return
    const pts = [rider, destination, ...(route?.path || [])].filter(Boolean)
    if (pts.length === 0) {
      const p = customer || restaurant
      if (p) { map.setCenter(p); map.setZoom(15) }
      return
    }
    if (pts.length === 1) { map.setCenter(pts[0]); map.setZoom(16); return }
    const bounds = new window.google.maps.LatLngBounds()
    pts.forEach((p) => bounds.extend(p))
    map.fitBounds(bounds, { top: 70, bottom: 90, left: 40, right: 40 })
  }, [rider, destination, route, customer, restaurant])

  const onLoad = useCallback((map) => {
    mapRef.current = map
    map.addListener("dragstart", () => setFollow(false))
    setTimeout(() => {
      if (followRef.current && riderRef.current) {
        map.setZoom(16)
        map.panTo(riderRef.current)
      } else {
        fitAllRef.current?.()
      }
    }, 0)
  }, [])

  // Latest values for map callbacks bound once
  const followRef = useRef(follow)
  const riderRef = useRef(rider)
  const fitAllRef = useRef(fitAll)
  followRef.current = follow
  riderRef.current = rider
  fitAllRef.current = fitAll

  // Driving mode: keep the rider centred as it moves
  useEffect(() => {
    if (!follow || !rider || !mapRef.current) return
    // setCenter (not panTo) because this runs every animation frame while gliding
    mapRef.current.setCenter(rider)
  }, [follow, rider?.lat, rider?.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  // Enter driving mode zoom when following starts / rider first appears
  const hadRiderRef = useRef(false)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !rider) return
    if (!hadRiderRef.current || follow) {
      if (follow && (map.getZoom() || 0) < 16) map.setZoom(16)
      if (!hadRiderRef.current && !follow) fitAll()
      hadRiderRef.current = true
    }
  }, [follow, Boolean(rider)]) // eslint-disable-line react-hooks/exhaustive-deps

  // Map container size changes on fullscreen toggle
  useEffect(() => {
    const map = mapRef.current
    if (!map || !window.google?.maps) return
    const t = setTimeout(() => {
      window.google.maps.event.trigger(map, "resize")
      follow && rider ? map.panTo(rider) : fitAll()
    }, 250)
    return () => clearTimeout(t)
  }, [fullscreen]) // eslint-disable-line react-hooks/exhaustive-deps

  const icons = useMemo(() => {
    if (!isLoaded || !window.google?.maps) return {}
    const { Size, Point } = window.google.maps
    return {
      restaurant: { url: svgUrl(RESTAURANT_PIN_SVG), scaledSize: new Size(42, 42), anchor: new Point(21, 42) },
      customer: { url: svgUrl(CUSTOMER_PIN_SVG), scaledSize: new Size(42, 42), anchor: new Point(21, 42) },
    }
  }, [isLoaded])

  // ---------- ETA / info ----------
  const straightKm = rider && destination ? distanceKm(rider, destination) : null
  const remainingKm = route ? route.distanceM / 1000 : straightKm
  // Fallback ETA ~ 20 km/h city riding
  const etaMin = route ? Math.max(1, Math.round(route.durationSec / 60)) : straightKm != null ? Math.max(1, Math.round((straightKm / 20) * 60)) : null
  const updatedAt = riderPosition?.updatedAt || riderPosition?.timestamp
  const secondsAgo = updatedAt ? Math.max(0, Math.round((now - new Date(updatedAt).getTime()) / 1000)) : null
  const isLive = secondsAgo != null && secondsAgo < 30
  const nearby = remainingKm != null && remainingKm < 0.15

  const headline = !rider
    ? "Waiting for rider's location…"
    : nearby
      ? towardsCustomer ? "Your rider is almost there!" : "Rider is at the restaurant"
      : towardsCustomer
        ? `Arriving in ${etaMin} min`
        : `Reaching restaurant in ${etaMin} min`

  const fallbackLine = !route && rider && destination ? [rider, destination] : null
  // Stable initial centre: passing a new object each render would make the map jump back
  const initialCenterRef = useRef(null)
  const knownCenter = rider || destination || customer || restaurant
  if (knownCenter && !initialCenterRef.current) initialCenterRef.current = knownCenter
  const center = initialCenterRef.current || { lat: 22.7196, lng: 75.8577 }

  const body = (
    <div
      className={
        fullscreen
          ? "fixed inset-0 z-[10050] bg-white dark:bg-zinc-950 flex flex-col"
          : "bg-white dark:bg-zinc-900 rounded-3xl shadow-sm border border-gray-100 dark:border-zinc-800 overflow-hidden"
      }
    >
      {/* Header: ETA */}
      <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className={`absolute inline-flex h-full w-full rounded-full ${isLive ? "bg-emerald-400 animate-ping" : "bg-amber-300"} opacity-75`} />
              <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${isLive ? "bg-emerald-500" : "bg-amber-400"}`} />
            </span>
            <h3 className="font-extrabold text-gray-900 dark:text-white text-base truncate">{headline}</h3>
          </div>
          <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400 mt-0.5 pl-[18px]">
            {rider
              ? [
                  remainingKm != null ? `${formatKm(remainingKm)} ${towardsCustomer ? "away" : "to restaurant"}` : null,
                  secondsAgo != null ? (isLive ? "Live" : `updated ${secondsAgo < 120 ? `${secondsAgo}s` : `${Math.round(secondsAgo / 60)} min`} ago`) : null,
                ].filter(Boolean).join(" · ")
              : "Location appears once the rider starts moving"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFullscreen((v) => !v)}
          className="shrink-0 w-9 h-9 rounded-full bg-gray-100 dark:bg-zinc-800 flex items-center justify-center text-gray-700 dark:text-gray-200"
          aria-label={fullscreen ? "Exit full screen" : "Full screen map"}
        >
          {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

      <div className={`relative w-full bg-gray-100 dark:bg-zinc-800 ${fullscreen ? "flex-1" : "h-[340px]"}`}>
        {loadError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-gray-500 text-xs">
            <MapPinOff className="w-6 h-6" />
            Map could not be loaded
          </div>
        ) : !isLoaded ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#5C381E]" />
          </div>
        ) : (
          <GoogleMap
            mapContainerStyle={{ width: "100%", height: "100%" }}
            center={center}
            zoom={15}
            options={MAP_OPTIONS}
            onLoad={onLoad}
          >
            {/* Route: white casing + brand line */}
            {route?.path && (
              <>
                <PolylineF path={route.path} options={{ strokeColor: "#ffffff", strokeOpacity: 1, strokeWeight: 9, zIndex: 1 }} />
                <PolylineF path={route.path} options={{ strokeColor: "#5C381E", strokeOpacity: 1, strokeWeight: 5, zIndex: 2 }} />
              </>
            )}
            {fallbackLine && (
              <PolylineF
                path={fallbackLine}
                options={{
                  strokeOpacity: 0,
                  zIndex: 2,
                  icons: [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 1, strokeColor: "#5C381E", scale: 3 }, offset: "0", repeat: "14px" }],
                }}
              />
            )}

            {restaurant && <Marker position={restaurant} icon={icons.restaurant} title="Restaurant" zIndex={3} />}
            {customer && <Marker position={customer} icon={icons.customer} title="Your location" zIndex={3} />}

            {rider && (
              <OverlayViewF position={rider} mapPaneName={OVERLAY_MOUSE_TARGET}>
                <RiderPin heading={derivedHeading} />
              </OverlayViewF>
            )}
          </GoogleMap>
        )}

        {/* Camera controls */}
        {isLoaded && !loadError && (
          <div className="absolute right-3 bottom-3 flex flex-col gap-2">
            {rider && (
              <button
                type="button"
                onClick={() => { setFollow(true); mapRef.current?.setZoom(17); mapRef.current?.panTo(rider) }}
                className={`h-10 px-3 rounded-full shadow-lg flex items-center gap-1.5 text-xs font-bold ${follow ? "bg-[#5C381E] text-white" : "bg-white text-gray-800"}`}
              >
                {follow ? <Navigation className="w-4 h-4" /> : <LocateFixed className="w-4 h-4" />}
                {follow ? "Driving mode" : "Re-center"}
              </button>
            )}
            <button
              type="button"
              onClick={() => { setFollow(false); fitAll() }}
              className="h-10 px-3 rounded-full bg-white shadow-lg flex items-center gap-1.5 text-xs font-bold text-gray-800"
            >
              <MapIcon className="w-4 h-4" />
              Overview
            </button>
          </div>
        )}

        {isLoaded && !rider && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/95 dark:bg-zinc-900/95 shadow text-[11px] font-semibold text-gray-700 dark:text-gray-200">
            <Bike className="w-3.5 h-3.5 text-[#5C381E]" />
            Rider location will appear once they start moving
          </div>
        )}
      </div>
    </div>
  )

  return fullscreen && typeof document !== "undefined" ? (
    <>
      {/* keep layout height while the map is fullscreen */}
      <div className="h-[400px]" />
      {createPortal(body, document.body)}
    </>
  ) : body
}
