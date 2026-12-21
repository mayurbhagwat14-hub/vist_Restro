const DEFAULT_CITY = "Barnala";
const DEFAULT_STATE = "Punjab";
const DEFAULT_LAT = 30.3819;
const DEFAULT_LNG = 75.5468;

function haversineMeters(lat1, lng1, lat2, lng2) {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return Infinity;
  }
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isIndiaResult(countryCode, countryName) {
  const code = String(countryCode || "").trim().toUpperCase();
  const name = String(countryName || "").trim().toLowerCase();
  if (code) return code === "IN";
  if (name) return name === "india" || name.includes("india");
  return false;
}

function normalizePhotonFeature(feature) {
  const props = feature?.properties || {};
  const coords = feature?.geometry?.coordinates || [];
  const lng = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (!isIndiaResult(props.countrycode, props.country)) return null;

  const city =
    props.city || props.town || props.village || props.county || props.district || "";
  const state = props.state || "";
  const postcode = props.postcode || "";
  const street = props.street || props.name || "";
  const parts = [
    props.name,
    props.street && props.street !== props.name ? props.street : "",
    props.locality || props.district || "",
    city && city !== props.name ? city : "",
    state,
    postcode,
    "India",
  ].filter(Boolean);

  return {
    id: `p-${props.osm_id || `${lat.toFixed(5)},${lng.toFixed(5)}`}-${props.name || ""}`,
    display: Array.from(new Set(parts)).join(", "),
    lat,
    lng,
    address: {
      road: street,
      neighbourhood: props.locality || props.district || "",
      suburb: props.district || "",
      city,
      state,
      postcode,
    },
    source: "photon",
  };
}

function normalizeNominatimItem(item) {
  const lat = Number(item?.lat);
  const lng = Number(item?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const a = item?.address || {};
  if (!isIndiaResult(a.country_code, a.country)) return null;

  return {
    id: `n-${item.place_id || item.osm_id || `${lat.toFixed(5)},${lng.toFixed(5)}`}`,
    display: item.display_name || "",
    lat,
    lng,
    address: a,
    source: "nominatim",
  };
}

/**
 * Search Indian address & landmark suggestions biased toward the user's current
 * city/state (defaulting to Barnala, Punjab when GPS/city is unavailable).
 */
export async function searchAddressSuggestions({
  query,
  lat = null,
  lng = null,
  city = "",
  state = "",
  limit = 6,
  signal,
}) {
  const q = String(query || "").replace(/\s+/g, " ").trim();
  if (q.length < 3) return [];

  const biasLat = Number.isFinite(Number(lat)) ? Number(lat) : DEFAULT_LAT;
  const biasLng = Number.isFinite(Number(lng)) ? Number(lng) : DEFAULT_LNG;
  const biasCity = String(city || "").trim() || DEFAULT_CITY;
  const biasState = String(state || "").trim() || DEFAULT_STATE;

  const qLower = q.toLowerCase();
  const hasCity = qLower.includes(biasCity.toLowerCase());
  const cityQuery = hasCity ? q : `${q}, ${biasCity}, ${biasState}`;

  const viewbox = `${(biasLng - 0.35).toFixed(4)},${(biasLat + 0.35).toFixed(4)},${(biasLng + 0.35).toFixed(4)},${(biasLat - 0.35).toFixed(4)}`;

  const photonCityUrl =
    `https://photon.komoot.io/api/?q=${encodeURIComponent(hasCity ? q : `${q} ${biasCity}`)}` +
    `&lat=${biasLat}&lon=${biasLng}&limit=10`;
  const photonRawUrl =
    `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}` +
    `&lat=${biasLat}&lon=${biasLng}&limit=8`;
  const nominatimCityUrl =
    `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=10` +
    `&countrycodes=in&viewbox=${viewbox}&q=${encodeURIComponent(cityQuery)}`;
  const nominatimRawUrl =
    `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=8` +
    `&countrycodes=in&viewbox=${viewbox}&q=${encodeURIComponent(q)}`;

  const fetchJson = async (url) => {
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
        signal,
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  };

  const requests = hasCity
    ? [fetchJson(photonCityUrl), fetchJson(nominatimCityUrl)]
    : [
        fetchJson(photonCityUrl),
        fetchJson(nominatimCityUrl),
        fetchJson(photonRawUrl),
        fetchJson(nominatimRawUrl),
      ];

  const responses = await Promise.all(requests);
  const items = [];

  responses.forEach((data) => {
    if (!data) return;
    if (Array.isArray(data.features)) {
      data.features.forEach((f) => {
        const norm = normalizePhotonFeature(f);
        if (norm) items.push(norm);
      });
    } else if (Array.isArray(data)) {
      data.forEach((r) => {
        const norm = normalizeNominatimItem(r);
        if (norm) items.push(norm);
      });
    }
  });

  // Deduplicate by display text or rounded coordinates + name
  const deduped = new Map();
  items.forEach((item) => {
    const key = `${item.display.toLowerCase().slice(0, 45)}-${item.lat.toFixed(3)}-${item.lng.toFixed(3)}`;
    if (!deduped.has(key)) {
      deduped.set(key, item);
    }
  });

  const cityNeedle = biasCity.toLowerCase();
  const stateNeedle = biasState.toLowerCase();

  return Array.from(deduped.values())
    .map((item) => {
      const displayLower = item.display.toLowerCase();
      const inTargetCity = displayLower.includes(cityNeedle);
      const inTargetState = displayLower.includes(stateNeedle);
      const distanceMeters = haversineMeters(biasLat, biasLng, item.lat, item.lng);
      return {
        ...item,
        distanceMeters,
        _rank: (inTargetCity ? 0 : inTargetState ? 1 : 2),
      };
    })
    .sort((a, b) => {
      if (a._rank !== b._rank) return a._rank - b._rank;
      return (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity);
    })
    .slice(0, limit);
}
