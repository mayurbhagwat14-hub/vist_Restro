import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { GoogleMap, Marker } from "@react-google-maps/api"
import { Bike, Loader2, MapPinOff } from "lucide-react"
import { useGoogleMapsLoader } from "@food/utils/googleMapsLoader"
import { RESTAURANT_PIN_SVG, CUSTOMER_PIN_SVG, RIDER_BIKE_SVG } from "@food/constants/mapIcons"

const svgUrl = (svg) => `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`

/** [lng, lat] (GeoJSON) or {lat,lng} -> {lat,lng} | null */
const toLatLng = (value) => {
  if (!value) return null
  if (Array.isArray(value) && value.length >= 2) {
    const [lng, lat] = value.map(Number)
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null
  }
  const lat = Number(value.lat ?? value.latitude)
  const lng = Number(value.lng ?? value.longitude)
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null
}

const distanceKm = (a, b) => {
  const R = 6371
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}

const MAP_OPTIONS = {
  disableDefaultUI: true,
  zoomControl: true,
  clickableIcons: false,
  gestureHandling: "greedy",
  styles: [{ featureType: "poi", stylers: [{ visibility: "off" }] }],
}

/**
 * Customer-side live tracking map: restaurant, delivery address and the assigned rider's
 * live position (moves as GPS updates arrive over the socket).
 */
export default function LiveRiderMap({ restaurantCoords, customerCoords, riderPosition, heading = 0 }) {
  const { isLoaded, loadError } = useGoogleMapsLoader()
  const mapRef = useRef(null)
  const fittedRef = useRef(false)
  const [now, setNow] = useState(Date.now())

  const restaurant = useMemo(() => toLatLng(restaurantCoords), [restaurantCoords])
  const customer = useMemo(() => toLatLng(customerCoords), [customerCoords])
  const rider = useMemo(() => toLatLng(riderPosition), [riderPosition])

  // Re-render every 15s so "updated Xs ago" stays fresh.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(t)
  }, [])

  const fitAll = useCallback(() => {
    const map = mapRef.current
    if (!map || !window.google?.maps) return
    const pts = [restaurant, customer, rider].filter(Boolean)
    if (pts.length === 0) return
    if (pts.length === 1) {
      map.setCenter(pts[0])
      map.setZoom(15)
      return
    }
    const bounds = new window.google.maps.LatLngBounds()
    pts.forEach((p) => bounds.extend(p))
    map.fitBounds(bounds, 56)
  }, [restaurant, customer, rider])

  const onLoad = useCallback(
    (map) => {
      mapRef.current = map
      fitAll()
      fittedRef.current = true
    },
    [fitAll],
  )

  // Fit once when the rider first appears; afterwards keep the user's pan/zoom.
  const hadRiderRef = useRef(Boolean(rider))
  useEffect(() => {
    if (rider && !hadRiderRef.current) {
      hadRiderRef.current = true
      fitAll()
    }
  }, [rider, fitAll])

  const icons = useMemo(() => {
    if (!isLoaded || !window.google?.maps) return {}
    const { Size, Point } = window.google.maps
    return {
      restaurant: { url: svgUrl(RESTAURANT_PIN_SVG), scaledSize: new Size(40, 40), anchor: new Point(20, 40) },
      customer: { url: svgUrl(CUSTOMER_PIN_SVG), scaledSize: new Size(40, 40), anchor: new Point(20, 40) },
      rider: { url: svgUrl(RIDER_BIKE_SVG), scaledSize: new Size(46, 46), anchor: new Point(23, 23) },
    }
  }, [isLoaded])

  const riderToCustomerKm = rider && customer ? distanceKm(rider, customer) : null
  const updatedAt = riderPosition?.updatedAt || riderPosition?.timestamp
  const secondsAgo = updatedAt ? Math.max(0, Math.round((now - new Date(updatedAt).getTime()) / 1000)) : null
  const center = rider || customer || restaurant || { lat: 30.3763374, lng: 75.5459273 }

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-3xl shadow-sm border border-gray-100 dark:border-zinc-800 overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className={`absolute inline-flex h-full w-full rounded-full ${rider ? "bg-emerald-400 animate-ping" : "bg-amber-300"} opacity-75`} />
            <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${rider ? "bg-emerald-500" : "bg-amber-400"}`} />
          </span>
          <h3 className="font-bold text-gray-900 dark:text-white text-sm truncate">Live tracking</h3>
        </div>
        <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400 text-right">
          {rider
            ? [
                riderToCustomerKm != null ? `Rider ~${riderToCustomerKm < 1 ? `${Math.round(riderToCustomerKm * 1000)} m` : `${riderToCustomerKm.toFixed(1)} km`} away` : null,
                secondsAgo != null ? (secondsAgo < 20 ? "live" : `updated ${secondsAgo < 120 ? `${secondsAgo}s` : `${Math.round(secondsAgo / 60)} min`} ago`) : null,
              ]
                .filter(Boolean)
                .join(" · ")
            : "Waiting for rider's location…"}
        </p>
      </div>

      <div className="relative w-full h-[260px] bg-gray-100 dark:bg-zinc-800">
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
            center={fittedRef.current ? undefined : center}
            zoom={fittedRef.current ? undefined : 14}
            options={MAP_OPTIONS}
            onLoad={onLoad}
          >
            {restaurant && <Marker position={restaurant} icon={icons.restaurant} title="Restaurant" zIndex={1} />}
            {customer && <Marker position={customer} icon={icons.customer} title="Your location" zIndex={1} />}
            {rider && (
              <Marker
                position={rider}
                icon={icons.rider ? { ...icons.rider, rotation: heading } : undefined}
                title="Delivery partner"
                zIndex={3}
              />
            )}
          </GoogleMap>
        )}

        {isLoaded && !rider && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/95 dark:bg-zinc-900/95 shadow text-[11px] font-semibold text-gray-700 dark:text-gray-200">
            <Bike className="w-3.5 h-3.5 text-[#5C381E]" />
            Rider location will appear once they start moving
          </div>
        )}
      </div>
    </div>
  )
}
