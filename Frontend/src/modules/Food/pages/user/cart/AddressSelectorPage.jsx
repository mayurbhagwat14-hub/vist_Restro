import { useMemo, useState, useEffect, useRef, useCallback } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { ChevronLeft, ChevronRight, Plus, MapPin, MoreHorizontal, Navigation, Home, Building2, Briefcase, Phone, X, Crosshair, Search } from "lucide-react"
import { Button } from "@food/components/ui/button"
import { Input } from "@food/components/ui/input"
import { Label } from "@food/components/ui/label"
import { Textarea } from "@food/components/ui/textarea"
import { useLocation as useGeoLocation } from "@food/hooks/useLocation"
import { useProfile } from "@food/context/ProfileContext"
import { toast } from "sonner"
import { locationAPI, userAPI } from "@food/api"
import { getGoogleMapsLoader } from "@food/utils/googleMapsLoader"
import AnimatedPage from "@food/components/user/AnimatedPage"
import useAppBackNavigation from "@food/hooks/useAppBackNavigation"
import { isModuleAuthenticated } from "@food/utils/auth"

const debugLog = (...args) => {}
const debugWarn = (...args) => {}
const debugError = (...args) => {}

// Enable Maps if API Key is available, otherwise fallback to coordinates-only mode
const MAPS_ENABLED = !!import.meta.env.VITE_GOOGLE_MAPS_API_KEY

// Calculate distance between two coordinates using Haversine formula
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371e3 // Earth's radius in meters
  const lat1Rad = lat1 * Math.PI / 180
  const lat2Rad = lat2 * Math.PI / 180
  const deltaLat = (lat2 - lat1) * Math.PI / 180
  const deltaLon = (lon2 - lon1) * Math.PI / 180

  const a = Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.cos(lat1Rad) * Math.cos(lat2Rad) *
    Math.sin(deltaLon / 2) * Math.sin(deltaLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))

  return R * c // Distance in meters
}

// Get icon based on address type/label
const getAddressIcon = (address) => {
  const label = (address.label || address.additionalDetails || "").toLowerCase()
  if (label.includes("home")) return Home
  if (label.includes("work") || label.includes("office")) return Briefcase
  if (label.includes("building") || label.includes("apt")) return Building2
  return Home
}

export default function AddressSelectorPage() {
  const navigate = useNavigate()
  const routerLocation = useLocation()
  const goBack = useAppBackNavigation()
  const { location, loading, requestLocation } = useGeoLocation()
  const { addresses = [], addAddress, updateAddress, deleteAddress, setDefaultAddress, userProfile } = useProfile()
  const [showAddressForm, setShowAddressForm] = useState(false)
  const [editingAddress, setEditingAddress] = useState(null)
  const [deletingAddressId, setDeletingAddressId] = useState(null)
  const skipNextGeocodeRef = useRef(false)
  const [mapPosition, setMapPosition] = useState([
    Number.isFinite(location?.latitude) ? location.latitude : 20.5937,
    Number.isFinite(location?.longitude) ? location.longitude : 78.9629,
  ])
  const [addressFormData, setAddressFormData] = useState({
    street: "",
    city: "",
    state: "",
    zipCode: "",
    additionalDetails: "",
    label: "Home",
    phone: "",
  })
  const [loadingAddress, setLoadingAddress] = useState(false)
  const [mapLoading, setMapLoading] = useState(false)
  const mapContainerRef = useRef(null)
  const googleMapRef = useRef(null) // Google Maps instance
  const greenMarkerRef = useRef(null) // Green marker for address selection
  const userLocationMarkerRef = useRef(null) // Blue dot marker for user location
  const blueDotCircleRef = useRef(null) // Accuracy circle for Google Maps
  const [currentAddress, setCurrentAddress] = useState("")
  const [addressAutocompleteValue, setAddressAutocompleteValue] = useState("")
  const [keywordAddressSuggestions, setKeywordAddressSuggestions] = useState([])
  const [googlePlacesSuggestions, setGooglePlacesSuggestions] = useState([])
  const [isKeywordSearching, setIsKeywordSearching] = useState(false)
  const [lockMapToAutocomplete, setLockMapToAutocomplete] = useState(true)
  const [GOOGLE_MAPS_API_KEY, setGOOGLE_MAPS_API_KEY] = useState(null)
  const [formScrollTop, setFormScrollTop] = useState(0)
  const [keyboardInset, setKeyboardInset] = useState(0)
  const [viewportMetrics, setViewportMetrics] = useState({
    height: null,
    offsetTop: 0,
    keyboardOpen: false,
  })
  const [baseMapHeight, setBaseMapHeight] = useState(320)
  const formBodyRef = useRef(null)
  const manualFieldRefs = useRef({})
  const placesAutocompleteServiceRef = useRef(null)
  const placesDetailsServiceRef = useRef(null)
  const placesSessionTokenRef = useRef(null)
  const suppressSuggestionFetchRef = useRef(false)
  
  const ENABLE_LOCATION_REVERSE_GEOCODE = import.meta.env.VITE_ENABLE_LOCATION_REVERSE_GEOCODE !== "false"
  const ENABLE_NOMINATIM_SEARCH = import.meta.env.VITE_ENABLE_NOMINATIM_SEARCH !== "false"
  const getAddressId = (address) => address?.id || address?._id || null

  const handleBack = () => {
    if (routerLocation.state?.backTo || routerLocation.state?.from) {
      navigate(-1)
    } else {
      goBack()
    }
  }

  const addressAutocompleteSuggestions = useMemo(() => {
    const q = String(addressAutocompleteValue || "").trim().toLowerCase()
    if (!q) return []
    const list = Array.isArray(addresses) ? addresses : []
    return list
      .map((addr) => {
        const text = [
          addr?.label,
          addr?.additionalDetails,
          addr?.street,
          addr?.city,
          addr?.state,
          addr?.zipCode,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
        return { addr, text }
      })
      .filter((x) => x.text.includes(q))
      .slice(0, 6)
      .map((x) => x.addr)
  }, [addresses, addressAutocompleteValue])

  // Load Google Maps API key
  useEffect(() => {
    if (!MAPS_ENABLED) return
    import('@food/utils/googleMapsApiKey.js').then(({ getGoogleMapsApiKey }) => {
      getGoogleMapsApiKey().then(key => {
        setGOOGLE_MAPS_API_KEY(key)
      })
    })
  }, [])

  const ensurePlacesServices = useCallback(async () => {
    if (!GOOGLE_MAPS_API_KEY) return false

    if (!window.google?.maps?.places) {
      const loader = getGoogleMapsLoader(GOOGLE_MAPS_API_KEY)
      await loader.load()
    }

    if (!window.google?.maps?.places) return false

    if (!placesAutocompleteServiceRef.current) {
      placesAutocompleteServiceRef.current =
        new window.google.maps.places.AutocompleteService()
    }
    if (!placesDetailsServiceRef.current) {
      placesDetailsServiceRef.current = new window.google.maps.places.PlacesService(
        document.createElement("div"),
      )
    }
    if (
      !placesSessionTokenRef.current &&
      window.google.maps.places.AutocompleteSessionToken
    ) {
      placesSessionTokenRef.current =
        new window.google.maps.places.AutocompleteSessionToken()
    }

    return true
  }, [GOOGLE_MAPS_API_KEY])

  // Hybrid search: Google Places first, then an India-scoped Nominatim fallback.
  useEffect(() => {
    if (!showAddressForm) return
    if (suppressSuggestionFetchRef.current) {
      suppressSuggestionFetchRef.current = false
      setIsKeywordSearching(false)
      return
    }

    const q = String(addressAutocompleteValue || "").replace(/\s+/g, " ").trim()
    if (q.length < 3) {
      setGooglePlacesSuggestions([])
      setKeywordAddressSuggestions([])
      setIsKeywordSearching(false)
      if (window.google?.maps?.places?.AutocompleteSessionToken) {
        placesSessionTokenRef.current =
          new window.google.maps.places.AutocompleteSessionToken()
      }
      return
    }

    setGooglePlacesSuggestions([])
    setKeywordAddressSuggestions([])
    let cancelled = false
    const t = setTimeout(async () => {
      try {
        setIsKeywordSearching(true)

        const refLat = Number.isFinite(location?.latitude)
          ? Number(location.latitude)
          : (Number.isFinite(mapPosition?.[0]) ? Number(mapPosition[0]) : null)
        const refLng = Number.isFinite(location?.longitude)
          ? Number(location.longitude)
          : (Number.isFinite(mapPosition?.[1]) ? Number(mapPosition[1]) : null)

        const googleReady = await ensurePlacesServices().catch(() => false)
        if (
          googleReady &&
          placesAutocompleteServiceRef.current &&
          window.google?.maps?.places?.PlacesServiceStatus
        ) {
          const predictionRequest = {
            input: q,
            componentRestrictions: { country: "in" },
            sessionToken: placesSessionTokenRef.current || undefined,
          }
          if (Number.isFinite(refLat) && Number.isFinite(refLng) && window.google?.maps?.Circle) {
            predictionRequest.locationBias = new window.google.maps.Circle({
              center: { lat: refLat, lng: refLng },
              radius: 30000,
            })
          }

          const predictions = await new Promise((resolve) => {
            placesAutocompleteServiceRef.current.getPlacePredictions(
              predictionRequest,
              (items, status) => {
                const ok =
                  status === window.google.maps.places.PlacesServiceStatus.OK
                resolve(ok && Array.isArray(items) ? items : [])
              },
            )
          })

          if (cancelled) return
          if (predictions.length > 0) {
            setGooglePlacesSuggestions(
              predictions.slice(0, 6).map((prediction) => ({
                id: prediction.place_id,
                placeId: prediction.place_id,
                display: prediction.description || "",
                mainText:
                  prediction.structured_formatting?.main_text ||
                  prediction.description ||
                  "",
                secondaryText:
                  prediction.structured_formatting?.secondary_text || "",
                source: "google",
              })),
            )
            setKeywordAddressSuggestions([])
            return
          }
        }

        setGooglePlacesSuggestions([])
        if (!ENABLE_NOMINATIM_SEARCH) {
          setKeywordAddressSuggestions([])
          return
        }

        const viewboxParam =
          Number.isFinite(refLat) && Number.isFinite(refLng)
            ? `&viewbox=${(refLng - 0.35).toFixed(4)},${(refLat + 0.35).toFixed(4)},${(refLng + 0.35).toFixed(4)},${(refLat - 0.35).toFixed(4)}`
            : ""
        const userCity = String(location?.city || "").trim()
        const needsCityQuery =
          userCity &&
          !q.toLowerCase().includes(userCity.toLowerCase())

        const primaryUrl =
          `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=12` +
          `&countrycodes=in${viewboxParam}&q=${encodeURIComponent(q)}`

        const fetches = [
          fetch(primaryUrl, { headers: { Accept: "application/json" } }).then((r) => r.json()).catch(() => []),
        ]
        if (needsCityQuery) {
          const cityUrl =
            `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=8` +
            `&countrycodes=in${viewboxParam}&q=${encodeURIComponent(`${q}, ${userCity}`)}`
          fetches.push(
            fetch(cityUrl, { headers: { Accept: "application/json" } }).then((r) => r.json()).catch(() => []),
          )
        }

        const results = await Promise.all(fetches)
        if (cancelled) return

        const combined = results.flat().filter(Boolean)
        const dedupedMap = new Map()
        combined.forEach((result) => {
          const key = String(result.place_id || result.osm_id || `${result.lat},${result.lon}`)
          if (!dedupedMap.has(key)) dedupedMap.set(key, result)
        })

        const suggestions = Array.from(dedupedMap.values())
          .map((result) => ({
            id: `n-${result.place_id || result.osm_id}`,
            display: result.display_name || "",
            lat: Number(result.lat),
            lng: Number(result.lon),
            address: result.address || {},
            source: "nominatim",
          }))
          .filter(
            (result) => Number.isFinite(result.lat) && Number.isFinite(result.lng),
          )
          .map((result) => ({
            ...result,
            distanceMeters: calculateDistance(
              refLat,
              refLng,
              result.lat,
              result.lng,
            ),
          }))
          .sort(
            (a, b) =>
              (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity),
          )
          .slice(0, 6)

        setKeywordAddressSuggestions(suggestions)
      } catch (e) {
        debugError("Google Places error:", e);
        if (!cancelled) {
          setGooglePlacesSuggestions([])
          setKeywordAddressSuggestions([])
        }
      } finally {
        if (!cancelled) setIsKeywordSearching(false)
      }
    }, 400)

    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [
    addressAutocompleteValue,
    showAddressForm,
    location?.latitude,
    location?.longitude,
    ENABLE_NOMINATIM_SEARCH,
    ensurePlacesServices,
  ])

  // Keep map anchored to resolved live location when available (avoids default-city bias on first open).
  useEffect(() => {
    if (showAddressForm) return // never yank the map while the user is choosing a spot
    if (Number.isFinite(location?.latitude) && Number.isFinite(location?.longitude)) {
      setMapPosition([location.latitude, location.longitude])
    }
  }, [location?.latitude, location?.longitude, showAddressForm])

  // Map Initialization logic
  useEffect(() => {
    if (!MAPS_ENABLED || !showAddressForm || !mapContainerRef.current || !GOOGLE_MAPS_API_KEY) return

    let isMounted = true
    setMapLoading(true)

    const initializeGoogleMap = async () => {
      try {
        const loader = getGoogleMapsLoader(GOOGLE_MAPS_API_KEY)
        const google = await loader.load()
        if (!isMounted || !mapContainerRef.current) return

        const initialPos = { lat: mapPosition[0], lng: mapPosition[1] }
        
        const map = new google.maps.Map(mapContainerRef.current, {
          center: initialPos,
          zoom: 16,
          disableDefaultUI: true,
          zoomControl: true,
          gestureHandling: "greedy",
          styles: [
            { featureType: "poi", stylers: [{ visibility: "off" }] },
            { featureType: "transit", stylers: [{ visibility: "off" }] }
          ]
        })
        googleMapRef.current = map

        // Update coordinates on map idle (center of the map is the chosen location)
        map.addListener("idle", () => {
          const center = map.getCenter()
          const lat = center.lat()
          const lng = center.lng()
          setMapPosition([lat, lng])
          if (skipNextGeocodeRef.current) {
            skipNextGeocodeRef.current = false
            return
          }
          handleMapMoveEndRef.current?.(lat, lng)
        })

        setMapLoading(false)
      } catch (err) {
        debugError("Map init error:", err)
        setMapLoading(false)
      }
    }
    initializeGoogleMap()
    return () => { isMounted = false }
  }, [showAddressForm, GOOGLE_MAPS_API_KEY])

  const handleUseCurrentLocation = async () => {
    try {
      toast.loading("Getting location...", { id: "geo" })
      const loc = await requestLocation(true, true)
      if (loc?.latitude) {
        const newPos = [loc.latitude, loc.longitude]
        setMapPosition(newPos)
        
        // Use Google Reverse Geocoding if available for better accuracy
        if (window.google && window.google.maps) {
          const geocoder = new window.google.maps.Geocoder();
          geocoder.geocode({ location: { lat: loc.latitude, lng: loc.longitude } }, (results, status) => {
            if (status === "OK" && results[0]) {
              const res = results[0];
              setCurrentAddress(res.formatted_address);
              
              // Extract address components
              let street = "", city = "", state = "", postcode = "";
              res.address_components.forEach(comp => {
                const types = comp.types;
                if (types.includes("route") || types.includes("sublocality")) {
                  street = street ? `${street}, ${comp.long_name}` : comp.long_name;
                } else if (types.includes("locality")) {
                  city = comp.long_name;
                } else if (types.includes("administrative_area_level_1")) {
                  state = comp.long_name;
                } else if (types.includes("postal_code")) {
                  postcode = comp.long_name;
                }
              });

              setAddressFormData(prev => ({
                ...prev,
                street: street || res.formatted_address.split(",")[0] || prev.street,
                city: city || prev.city,
                state: state || prev.state,
                zipCode: postcode || prev.zipCode,
              }));
            }
          });
        }

        // Explicitly pan the map to center the user location
        if (googleMapRef.current) {
          googleMapRef.current.panTo({ lat: loc.latitude, lng: loc.longitude })
          googleMapRef.current.setZoom(17)
        }
        
        try {
          localStorage.setItem("deliveryAddressMode", "current")
          window.dispatchEvent(new Event("deliveryAddressModeChanged"))
        } catch {}
        toast.success("Location updated", { id: "geo" })
      }
    } catch (e) {
      toast.error("Failed to get location", { id: "geo" })
    }
  }

  const handleSelectSavedAddress = async (address) => {
    const id = getAddressId(address)
    if (id) {
      await setDefaultAddress(id)
      try {
        const coords = address?.location?.coordinates
        const lng =
          Array.isArray(coords) && coords.length >= 2
            ? Number(coords[0])
            : Number(address?.longitude || address?.lng)
        const lat =
          Array.isArray(coords) && coords.length >= 2
            ? Number(coords[1])
            : Number(address?.latitude || address?.lat)

        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          const locationData = {
            latitude: lat,
            longitude: lng,
            address: address?.street || address?.address || "",
            city: address?.city || "",
            state: address?.state || "",
            area: address?.additionalDetails || "",
            formattedAddress:
              address?.formattedAddress ||
              [
                address?.additionalDetails,
                address?.street,
                address?.city,
                address?.state,
                address?.zipCode,
              ]
                .filter(Boolean)
                .join(", "),
          }
          localStorage.setItem("userLocation", JSON.stringify(locationData))
          window.dispatchEvent(new Event("userLocationChanged"))
        }

        localStorage.setItem("deliveryAddressMode", "saved")
        window.dispatchEvent(new Event("deliveryAddressModeChanged"))
      } catch {}
      toast.success("Address selected")
      handleBack()
    }
  }

  const handleAddAddressClick = () => {
    if (!isModuleAuthenticated("user")) {
      navigate("/food/user/auth/login", { state: { from: routerLocation.pathname } })
      return
    }
    setEditingAddress(null)
    setAddressFormData({ street: "", city: "", state: "", zipCode: "", additionalDetails: "", label: "Home", phone: "" })
    setShowAddressForm(true)
  }

  const handleEditAddressClick = (addr) => {
    const coords = addr?.location?.coordinates || []
    const lat = Number(coords[1] ?? addr?.latitude)
    const lng = Number(coords[0] ?? addr?.longitude)
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0) {
      setMapPosition([lat, lng])
      // Don't overwrite the saved street/city with reverse-geocode on first map idle
      skipNextGeocodeRef.current = true
    }
    setAddressFormData({
      street: addr.street || "",
      city: addr.city || "",
      state: addr.state || "",
      zipCode: addr.zipCode || "",
      additionalDetails: addr.additionalDetails || "",
      label: addr.label === "Office" ? "Work" : (addr.label || "Home"),
      phone: addr.phone || "",
    })
    setCurrentAddress([addr.additionalDetails, addr.street, addr.city, addr.state].filter(Boolean).join(", "))
    setEditingAddress(addr)
    setShowAddressForm(true)
  }

  const handleDeleteAddressClick = async (addr) => {
    const id = getAddressId(addr)
    if (!id || !window.confirm(`Delete your "${addr.label || "saved"}" address?`)) return
    setDeletingAddressId(id)
    try {
      await deleteAddress(id)
      if (addr.isDefault) {
        const remaining = addresses.filter((a) => String(getAddressId(a)) !== String(id))
        const next = remaining[remaining.length - 1]
        if (next && getAddressId(next)) await setDefaultAddress(getAddressId(next))
      }
      toast.success("Address deleted")
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to delete address")
    } finally {
      setDeletingAddressId(null)
    }
  }

  const handleCancelAddressForm = () => {
    setEditingAddress(null)
    setShowAddressForm(false)
  }

  const scrollFieldIntoView = useCallback((fieldName) => {
    const el = manualFieldRefs.current?.[fieldName]
    if (!el) return
    const doScroll = () => {
      try {
        el.scrollIntoView({ behavior: "smooth", block: "center" })
      } catch {
        // Ignore scrolling errors.
      }
    }
    setTimeout(doScroll, 130)
    setTimeout(doScroll, 330)
  }, [])

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

  const handleMapMoveEnd = async (lat, lng) => {
    if (!ENABLE_LOCATION_REVERSE_GEOCODE) return
    try {
      // Use Nominatim for free reverse geocoding on the client side
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`
      const response = await fetch(url, { 
        headers: { 
          "Accept-Language": "en",
          "User-Agent": "VIST-Restaurant-App" 
        } 
      })
      const json = await response.json()
      
      if (json && json.address) {
        const addr = json.address
        const formatted = json.display_name
        
        // Extract meaningful street/area info
        const street = [
          addr.road,
          addr.suburb,
          addr.neighbourhood,
          addr.house_number
        ].filter(Boolean).slice(0, 2).join(", ") || addr.amenity || addr.industrial || ""

        const city = addr.city || addr.town || addr.village || addr.municipality || addr.county || ""
        const state = addr.state || ""
        const postcode = addr.postcode || ""

        setCurrentAddress(formatted)
        setAddressFormData(prev => ({
          ...prev,
          street: street || formatted.split(",")[0] || prev.street,
          city: city || prev.city,
          state: state || prev.state,
          zipCode: postcode || prev.zipCode,
        }))
      }
    } catch (e) {
      debugError("Reverse geocode error:", e)
    }
  }

  const handleMapMoveEndRef = useRef(null)
  handleMapMoveEndRef.current = handleMapMoveEnd

  const selectGooglePlace = async (suggestion) => {
    if (!suggestion?.placeId) return

    try {
      const ready = await ensurePlacesServices()
      if (!ready || !placesDetailsServiceRef.current) {
        throw new Error("Google Places is unavailable")
      }

      const place = await new Promise((resolve, reject) => {
        placesDetailsServiceRef.current.getDetails(
          {
            placeId: suggestion.placeId,
            fields: ["formatted_address", "address_components", "geometry"],
            sessionToken: placesSessionTokenRef.current || undefined,
          },
          (result, status) => {
            if (
              status === window.google.maps.places.PlacesServiceStatus.OK &&
              result
            ) {
              resolve(result)
              return
            }
            reject(new Error(String(status || "Failed to fetch place details")))
          },
        )
      })

      const lat = place?.geometry?.location?.lat?.()
      const lng = place?.geometry?.location?.lng?.()
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        throw new Error("Selected place has no coordinates")
      }

      const components = Array.isArray(place.address_components)
        ? place.address_components
        : []
      const getComponent = (types) =>
        components.find((component) =>
          types.some((type) => component.types?.includes(type)),
        )?.long_name || ""
      const streetParts = [
        getComponent(["street_number"]),
        getComponent(["premise"]),
        getComponent(["route"]),
        getComponent(["sublocality_level_1", "sublocality", "neighborhood"]),
      ].filter(Boolean)
      const formattedAddress =
        place.formatted_address || suggestion.display || streetParts.join(", ")
      const city =
        getComponent(["locality"]) ||
        getComponent(["administrative_area_level_2"])
      const state = getComponent(["administrative_area_level_1"])
      const zipCode = getComponent(["postal_code"])

      setMapPosition([lat, lng])
      googleMapRef.current?.panTo({ lat, lng })
      googleMapRef.current?.setZoom(17)
      suppressSuggestionFetchRef.current = true
      setAddressAutocompleteValue(formattedAddress)
      setCurrentAddress(formattedAddress)
      setAddressFormData((prev) => ({
        ...prev,
        street:
          streetParts.join(", ") ||
          suggestion.mainText ||
          formattedAddress ||
          prev.street,
        city: city || prev.city,
        state: state || prev.state,
        zipCode: zipCode || prev.zipCode,
      }))
      setGooglePlacesSuggestions([])
      setKeywordAddressSuggestions([])

      if (window.google?.maps?.places?.AutocompleteSessionToken) {
        placesSessionTokenRef.current =
          new window.google.maps.places.AutocompleteSessionToken()
      }
    } catch (error) {
      debugError("Google place details error:", error)
      toast.error("Unable to select this location. Please try another result.")
    }
  }

  const selectFallbackPlace = (suggestion) => {
    const { lat, lng, display, address = {} } = suggestion || {}
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return

    const street = [
      address.house_number,
      address.road,
      address.suburb || address.neighbourhood || address.city_district,
    ]
      .filter(Boolean)
      .join(", ")
    const city =
      address.city ||
      address.town ||
      address.village ||
      address.municipality ||
      address.county ||
      ""

    setMapPosition([lat, lng])
    googleMapRef.current?.panTo({ lat, lng })
    googleMapRef.current?.setZoom(17)
    suppressSuggestionFetchRef.current = true
    setAddressAutocompleteValue(display || "")
    setCurrentAddress(display || "")
    setAddressFormData((prev) => ({
      ...prev,
      street: street || display || prev.street,
      city: city || prev.city,
      state: address.state || prev.state,
      zipCode: address.postcode || prev.zipCode,
    }))
    setGooglePlacesSuggestions([])
    setKeywordAddressSuggestions([])
  }

  const handleAddressFormSubmit = async (e) => {
    e.preventDefault()
    if (!addressFormData.street || !addressFormData.city) {
      toast.error("Please fill required fields")
      return
    }
    setLoadingAddress(true)
    try {
      const payload = {
        ...addressFormData,
        label: addressFormData.label === "Work" ? "Office" : addressFormData.label,
        location: { type: "Point", coordinates: [mapPosition[1], mapPosition[0]] },
        latitude: mapPosition[0],
        longitude: mapPosition[1]
      }
      const editingId = getAddressId(editingAddress)
      const created = editingId
        ? await updateAddress(editingId, payload)
        : await addAddress(payload)
      if (created) {
        const id = getAddressId(created) || editingId
        if (id) await setDefaultAddress(id)
        setEditingAddress(null)
        try {
          localStorage.setItem("deliveryAddressMode", "saved")
          window.dispatchEvent(new Event("deliveryAddressModeChanged"))
        } catch {}
        toast.success(editingId ? "Address updated" : "Address saved")
        handleBack()
      }
    } catch (error) {
      toast.error("Failed to save address")
    } finally {
      setLoadingAddress(false)
    }
  }

  useEffect(() => {
    if (!showAddressForm) return
    const updateBaseMapHeight = () => {
      const vh = typeof window !== "undefined" ? window.innerHeight : 800
      const target = Math.round(vh * 0.45)
      setBaseMapHeight(Math.max(260, Math.min(420, target)))
    }
    updateBaseMapHeight()
    window.addEventListener("resize", updateBaseMapHeight)
    return () => window.removeEventListener("resize", updateBaseMapHeight)
  }, [showAddressForm])

  useEffect(() => {
    if (!showAddressForm) return
    setFormScrollTop(0)
  }, [showAddressForm])

  useEffect(() => {
    if (!showAddressForm || typeof window === "undefined") return
    const viewport = window.visualViewport
    const updateKeyboardInset = () => {
      const isInputFocused =
        document.activeElement &&
        (document.activeElement.tagName === "INPUT" ||
          document.activeElement.tagName === "TEXTAREA")
      if (viewport) {
        const inset = Math.max(0, window.innerHeight - viewport.height - (viewport.offsetTop || 0))
        setKeyboardInset(inset > 0 ? inset : 0)
        setViewportMetrics({
          height: viewport.height,
          offsetTop: viewport.offsetTop || 0,
          keyboardOpen: inset > 100 || Boolean(isInputFocused),
        })
      } else {
        setKeyboardInset(0)
        setViewportMetrics({
          height: null,
          offsetTop: 0,
          keyboardOpen: Boolean(isInputFocused),
        })
      }
    }

    const handleFocusIn = (e) => {
      const tag = e.target?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA") {
        setViewportMetrics((prev) => ({ ...prev, keyboardOpen: true }))
        setTimeout(updateKeyboardInset, 120)
        setTimeout(updateKeyboardInset, 320)
      }
    }

    const handleFocusOut = () => {
      setTimeout(() => {
        const activeTag = document.activeElement?.tagName
        if (activeTag !== "INPUT" && activeTag !== "TEXTAREA") {
          updateKeyboardInset()
        }
      }, 150)
    }

    updateKeyboardInset()
    viewport?.addEventListener("resize", updateKeyboardInset)
    viewport?.addEventListener("scroll", updateKeyboardInset)
    document.addEventListener("focusin", handleFocusIn)
    document.addEventListener("focusout", handleFocusOut)
    return () => {
      viewport?.removeEventListener("resize", updateKeyboardInset)
      viewport?.removeEventListener("scroll", updateKeyboardInset)
      document.removeEventListener("focusin", handleFocusIn)
      document.removeEventListener("focusout", handleFocusOut)
    }
  }, [showAddressForm])

  if (showAddressForm) {
    const isKeyboardOpen = viewportMetrics.keyboardOpen || keyboardInset > 0
    // Shrink map while keyboard is open so the form fields stay visible
    const mapHeight = isKeyboardOpen ? 110 : baseMapHeight
    const containerStyle = viewportMetrics.height
      ? {
          top: `${viewportMetrics.offsetTop}px`,
          height: `${viewportMetrics.height}px`,
          maxHeight: `${viewportMetrics.height}px`,
        }
      : undefined

    return (
      <AnimatedPage
        style={containerStyle}
        className="fixed left-0 right-0 top-0 bottom-0 z-50 bg-white dark:bg-[#0a0a0a] flex flex-col h-[100dvh] overflow-hidden"
      >
        <div className="flex-shrink-0 bg-white dark:bg-[#1a1a1a] border-b border-gray-100 dark:border-gray-800 px-4 py-3 flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={handleCancelAddressForm} className="rounded-full">
            <ChevronLeft className="h-6 w-6" />
          </Button>
          <h1 className="text-lg font-bold">{editingAddress ? "Edit delivery location" : "Add delivery location"}</h1>
        </div>

        {/* Map Section - no parallax: translating the map while scrolling made it slide down */}
        <div
          className="flex-shrink-0 relative"
          style={{
            height: `${mapHeight}px`,
            zIndex: googlePlacesSuggestions.length > 0 || keywordAddressSuggestions.length > 0 ? 30 : 0,
          }}
        >
          <div className="absolute top-4 left-4 right-4 z-20">
            <div className="relative group shadow-2xl">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Search className="h-5 w-5 text-gray-400" />
              </div>
              <Input
                value={addressAutocompleteValue}
                onChange={(e) => setAddressAutocompleteValue(e.target.value)}
                placeholder="Search area, street, landmark..."
                className="pl-10 h-12 bg-white/95 dark:bg-[#1a1a1a]/95 backdrop-blur-md border-none rounded-xl shadow-lg focus:ring-2 focus:ring-[#5C381E] transition-all"
              />
              {isKeywordSearching && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                   <div className="animate-spin rounded-full h-4 w-4 border-2 border-[#5C381E] border-t-transparent" />
                </div>
              )}

              {googlePlacesSuggestions.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-white dark:bg-[#1a1a1a] rounded-xl shadow-2xl border border-gray-100 dark:border-gray-800 overflow-hidden z-30 animate-in fade-in slide-in-from-top-2 duration-200">
                  <p className="px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-gray-400 bg-gray-50 dark:bg-gray-800/50">Google Suggestions</p>
                  {googlePlacesSuggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => void selectGooglePlace(s)}
                      className="w-full px-4 py-3 flex items-start gap-3 hover:bg-orange-50 dark:hover:bg-orange-900/10 transition-colors text-left border-b border-gray-50 dark:border-gray-800 last:border-none"
                    >
                      <MapPin className="h-4 w-4 text-gray-400 mt-1 flex-shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{s.mainText}</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{s.secondaryText}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {keywordAddressSuggestions.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-white dark:bg-[#1a1a1a] rounded-xl shadow-2xl border border-gray-100 dark:border-gray-800 overflow-hidden z-30 animate-in fade-in slide-in-from-top-2 duration-200">
                  <p className="px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-gray-400 bg-gray-50 dark:bg-gray-800/50">Suggestions</p>
                  {keywordAddressSuggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => selectFallbackPlace(s)}
                      className="w-full px-4 py-3 flex items-start gap-3 hover:bg-orange-50 dark:hover:bg-orange-900/10 transition-colors text-left border-b border-gray-50 dark:border-gray-800 last:border-none"
                    >
                      <MapPin className="h-4 w-4 text-gray-400 mt-1 flex-shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{s.display}</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{s.address?.city || s.address?.state}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div ref={mapContainerRef} className="w-full h-full bg-gray-100 dark:bg-gray-800" style={{ touchAction: "none" }} />
          
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
             <div className="relative mb-8 flex flex-col items-center">
                <div className="w-10 h-10 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center p-2 mb-[-6px] shadow-sm animate-bounce-short">
                   <div className="w-6 h-6 rounded-full bg-green-600 flex items-center justify-center border-2 border-white">
                      <div className="w-2 h-2 rounded-full bg-white animate-pulse" />
                   </div>
                </div>
                <div className="w-1.5 h-6 bg-green-600 border-x border-white shadow-xl rounded-b-full shadow-green-900/40" />
                <div className="w-3 h-1.5 bg-black/20 rounded-full blur-[1px] transform scale-x-150 absolute bottom-[-4px]" />
             </div>
          </div>

          {mapLoading && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/50 backdrop-blur-sm z-10">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#5C381E]" />
            </div>
          )}
          
          {!isKeyboardOpen && (
            <div className="absolute bottom-10 right-4 z-10">
              <Button 
                  onClick={handleUseCurrentLocation} 
                  className="bg-white text-black hover:bg-gray-100 shadow-xl border border-gray-200 rounded-full h-12 px-6"
              >
                <Navigation className="h-4 w-4 mr-2 text-[#5C381E]" /> Use My Location
              </Button>
            </div>
          )}
        </div>

        <div
          ref={formBodyRef}
          onScroll={(e) => {
            setFormScrollTop(e.currentTarget.scrollTop)
          }}
          className="flex-1 min-h-0 overflow-y-auto relative z-10 overscroll-contain -mt-8"
          style={{ paddingBottom: "16px" }}
        >
          <div className="relative bg-white dark:bg-[#0a0a0a] rounded-t-[32px] z-10 p-4 space-y-6 shadow-[0_-12px_24px_-10px_rgba(0,0,0,0.1)]">
            <div className="bg-orange-50/50 dark:bg-orange-900/10 border border-orange-100 dark:border-orange-900/20 rounded-xl p-4 flex gap-3">
               <MapPin className="h-5 w-5 text-[#5C381E] mt-0.5" />
               <div className="min-w-0">
                  <p className="text-xs font-bold text-orange-800 dark:text-orange-200 uppercase mb-1">Pinnned Location</p>
                  <p className="text-sm text-gray-700 dark:text-gray-300 line-clamp-2">{currentAddress || "Select a location on map"}</p>
               </div>
            </div>

            <div>
              <Label className="text-sm font-bold mb-2 block">Primary Address (Street / Area / Landmark)</Label>
              <Input 
                placeholder="Search or drag to update street/area" 
                value={addressFormData.street} 
                onChange={e => setAddressFormData({...addressFormData, street: e.target.value})}
                onFocus={() => scrollFieldIntoView("street")}
                ref={(el) => { manualFieldRefs.current.street = el }}
                className="mb-4 h-12 rounded-xl bg-gray-50 dark:bg-gray-800/50"
                required
              />

              <Label className="text-sm font-bold mb-2 block text-orange-600 dark:text-orange-400">Secondary Address (House No. / Flat / Floor)</Label>
              <Input 
                placeholder="E.g. Flat 402, 4th Floor, VIST Residency" 
                value={addressFormData.additionalDetails} 
                onChange={e => setAddressFormData({...addressFormData, additionalDetails: e.target.value})}
                onFocus={() => scrollFieldIntoView("additionalDetails")}
                ref={(el) => { manualFieldRefs.current.additionalDetails = el }}
                className="h-12 rounded-xl border-orange-200 dark:border-orange-900/40 focus:ring-orange-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-xs mb-1 block">City</Label>
                <Input 
                  value={addressFormData.city} 
                  onChange={e => setAddressFormData({...addressFormData, city: e.target.value})} 
                  onFocus={() => scrollFieldIntoView("city")}
                  ref={(el) => { manualFieldRefs.current.city = el }}
                  className="h-12 rounded-xl"
                  required 
                />
              </div>
              <div>
                <Label className="text-xs mb-1 block">State</Label>
                <Input 
                  value={addressFormData.state} 
                  onChange={e => setAddressFormData({...addressFormData, state: e.target.value})} 
                  onFocus={() => scrollFieldIntoView("state")}
                  ref={(el) => { manualFieldRefs.current.state = el }}
                  className="h-12 rounded-xl"
                  required 
                />
              </div>
            </div>

            <div>
              <Label className="text-xs mb-1 block">Pincode / ZIP</Label>
              <Input 
                placeholder="Pincode" 
                value={addressFormData.zipCode || ""} 
                onChange={e => setAddressFormData({...addressFormData, zipCode: e.target.value})} 
                onFocus={() => scrollFieldIntoView("zipCode")}
                ref={(el) => { manualFieldRefs.current.zipCode = el }}
                className="h-12 rounded-xl"
              />
            </div>

            <div>
               <Label className="text-sm font-bold mb-2 block">Save address as</Label>
               <div className="flex gap-2">
                 {["Home", "Work", "Other"].map(l => (
                   <Button 
                     key={l}
                     variant={addressFormData.label === l ? "default" : "outline"}
                     onClick={() => setAddressFormData({...addressFormData, label: l})}
                     className="flex-1"
                     style={addressFormData.label === l ? {backgroundColor: '#5C381E', color: 'white'} : {}}
                   >
                     {l}
                   </Button>
                 ))}
               </div>
            </div>

            {isKeyboardOpen && (
              <div className="pt-2 pb-4">
                <Button
                  className="w-full h-12 text-white font-bold text-lg"
                  style={{ backgroundColor: '#5C381E' }}
                  onClick={handleAddressFormSubmit}
                  disabled={loadingAddress}
                >
                  {loadingAddress ? "Saving..." : "Save Address \u0026 Proceed"}
                </Button>
              </div>
            )}
          </div>
        </div>

        {!isKeyboardOpen && (
          <div
            className="sticky bottom-0 left-0 right-0 z-[80] flex-shrink-0 px-4 pt-3 bg-white dark:bg-[#1a1a1a] border-t dark:border-gray-800 shadow-[0_-12px_30px_rgba(0,0,0,0.12)] hide-on-keyboard"
            style={{
              paddingBottom: "calc(1rem + var(--app-safe-bottom, 0px))",
            }}
          >
            <Button 
              className="w-full h-12 text-white font-bold text-lg" 
              style={{backgroundColor: '#5C381E'}}
              onClick={handleAddressFormSubmit}
              disabled={loadingAddress}
            >
              {loadingAddress ? "Saving..." : "Save Address \u0026 Proceed"}
            </Button>
          </div>
        )}
      </AnimatedPage>
    )
  }

  return (
    <AnimatedPage className="min-h-screen bg-white dark:bg-[#0a0a0a] flex flex-col">
      <div className="flex-shrink-0 bg-white dark:bg-[#1a1a1a] border-b border-gray-100 dark:border-gray-800 px-4 py-4 flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={handleBack} className="rounded-full">
          <ChevronLeft className="h-6 w-6" />
        </Button>
        <h1 className="text-xl font-bold">Select Location</h1>
      </div>

      <div className="flex-1 overflow-y-auto pb-10">
        <div className="p-4 bg-gray-50 dark:bg-gray-900 border-b dark:border-gray-800">
          <button 
            onClick={handleUseCurrentLocation}
            className="w-full flex items-center gap-4 p-4 bg-white dark:bg-[#1a1a1a] rounded-xl shadow-sm hover:shadow-md transition-all group"
          >
            <div className="h-10 w-10 rounded-full bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center">
              <Navigation className="h-5 w-5 text-[#5C381E]" />
            </div>
            <div className="text-left flex-1">
              <p className="font-bold text-[#5C381E]">Use Current Location</p>
              <p className="text-xs text-gray-500 line-clamp-1">{currentAddress || "Enable GPS for accuracy"}</p>
            </div>
            <ChevronRight className="h-5 w-5 text-gray-400" />
          </button>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-gray-500">Saved Addresses</h2>
            <Button variant="ghost" className="text-[#5C381E] p-0 h-auto font-bold" onClick={handleAddAddressClick}>
              <Plus className="h-4 w-4 mr-1" /> Add New
            </Button>
          </div>

          <div className="space-y-4">
            {addresses.length === 0 ? (
              <div className="text-center py-10 opacity-50">
                <MapPin className="h-12 w-12 mx-auto mb-2 text-gray-400" />
                <p>No addresses saved yet</p>
              </div>
            ) : (
              addresses.map((addr, idx) => {
                const Icon = getAddressIcon(addr)
                const addrId = getAddressId(addr)
                const isSelected = Boolean(addr.isDefault)
                return (
                  <div
                    key={addrId || idx}
                    className={`p-4 rounded-xl border transition-colors ${isSelected ? "border-[#5C381E] bg-orange-50/60 dark:bg-orange-900/10" : "border-transparent bg-slate-50 dark:bg-[#1a1a1a]"}`}
                  >
                    <button
                      onClick={() => handleSelectSavedAddress(addr)}
                      className="w-full flex items-start gap-4 text-left group"
                    >
                      <div className="h-10 w-10 rounded-full bg-white dark:bg-gray-800 flex items-center justify-center shadow-sm">
                        <Icon className="h-5 w-5 text-gray-600 dark:text-gray-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-gray-900 dark:text-white capitalize flex items-center gap-2">
                          {addr.label || "Address"}
                          {isSelected && (
                            <span className="px-2 py-0.5 rounded-full bg-[#5C381E] text-white text-[10px] font-bold uppercase tracking-wide">Selected</span>
                          )}
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 mt-0.5">
                          {[addr.additionalDetails, addr.street, addr.city, addr.state].filter(Boolean).join(", ")}
                        </p>
                      </div>
                      <div className="h-6 w-6 rounded-full border border-gray-200 dark:border-gray-700 mt-2 flex items-center justify-center group-hover:border-[#5C381E]">
                        <ChevronRight className="h-3 w-3 text-gray-400 group-hover:text-[#5C381E]" />
                      </div>
                    </button>
                    <div className="flex items-center gap-2 mt-3 pl-14">
                      <button
                        type="button"
                        onClick={() => handleEditAddressClick(addr)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-white dark:hover:bg-gray-800"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAddressClick(addr)}
                        disabled={deletingAddressId === addrId}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-red-200 dark:border-red-900/50 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                      >
                        {deletingAddressId === addrId ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>
      <style>{`
        @keyframes bounce-short {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-4px); }
        }
        .animate-bounce-short {
          animation: bounce-short 1s infinite ease-in-out;
        }
      `}</style>
    </AnimatedPage>
  )
}

