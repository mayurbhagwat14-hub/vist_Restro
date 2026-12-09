import mongoose from 'mongoose';
import { FoodOrder } from '../models/order.model.js';
const FoodRestaurant = mongoose.models.FoodRestaurant || mongoose.model('FoodRestaurant', new mongoose.Schema({}, { strict: false, collection: 'food_restaurants' }));
import { FoodFeeSettings } from '../../admin/models/feeSettings.model.js';
import { FoodItem } from '../../admin/models/food.model.js';
import { FoodOffer } from '../../admin/models/offer.model.js';
import { FoodOfferUsage } from '../../admin/models/offerUsage.model.js';
import { ValidationError } from '../../../../core/auth/errors.js';
import { haversineKm } from './order.helpers.js';

export const OUT_OF_RADIUS_MESSAGE = "You are too far. Delivery is not available here right now.";

const readLatLng = (point) => {
  if (!point) return null;
  let lat = point.latitude ?? point.lat;
  let lng = point.longitude ?? point.lng;
  if (typeof lat !== "number" || typeof lng !== "number") {
    const coords = point.location?.coordinates || point.coordinates;
    if (Array.isArray(coords) && coords.length === 2) [lng, lat] = coords;
  }
  return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng)
    ? { lat, lng }
    : null;
};

/**
 * Admin "Delivery Zone Setup": when any active delivery zone exists, the delivery address must be
 * inside one of them (exact polygon, no buffer — the admin draws the precise area).
 */
export async function assertInsideDeliveryArea(dto) {
  const user = readLatLng(dto.deliveryAddress);
  if (!user) return; // the fee calculation rejects missing coordinates with its own message
  const { checkDeliveryAreaAt, OUT_OF_DELIVERY_AREA_MESSAGE } = await import('../../utils/deliveryAreaGeo.js');
  const { deliverable } = await checkDeliveryAreaAt(user.lat, user.lng);
  if (!deliverable) {
    const err = new ValidationError(OUT_OF_DELIVERY_AREA_MESSAGE);
    err.code = "OUT_OF_DELIVERY_AREA";
    throw err;
  }
}

/**
 * Admin "Delivery radius" (Delivery & Fee Settings): the customer must be within this many km
 * of every restaurant in the order. Runs for every order, including free-delivery orders.
 */
export async function assertWithinDeliveryRadius(dto, items, feeSettings) {
  const radiusKm = Number(feeSettings?.maxDeliveryRadiusKm || 0);
  if (!Number.isFinite(radiusKm) || radiusKm <= 0) return;

  const user = readLatLng(dto.deliveryAddress);
  if (!user) return; // the fee calculation below rejects missing coordinates with its own message

  const restaurantIds = new Set();
  if (dto.restaurantId) restaurantIds.add(String(dto.restaurantId));
  for (const item of items) {
    const type = item.moduleType || dto.moduleType;
    if ((!type || type === "food") && item.restaurantId) restaurantIds.add(String(item.restaurantId));
  }
  if (!restaurantIds.size) return;

  const ids = [...restaurantIds].filter((id) => mongoose.Types.ObjectId.isValid(id));
  const restaurants = await FoodRestaurant.find({ _id: { $in: ids } }).select("location").lean();
  for (const r of restaurants) {
    const origin = readLatLng(r.location);
    if (!origin) continue;
    const distance = haversineKm(origin.lat, origin.lng, user.lat, user.lng);
    if (Number.isFinite(distance) && distance > radiusKm) {
      const err = new ValidationError(OUT_OF_RADIUS_MESSAGE);
      err.code = "OUT_OF_DELIVERY_RADIUS";
      err.details = { distanceKm: Math.round(distance * 10) / 10, maxDeliveryRadiusKm: radiusKm };
      throw err;
    }
  }
}

/**
 * Never trust prices sent by the client: replace each food item's unit price with the menu
 * price from the database (the chosen variant's price when a variant is selected).
 * Mutates the items in place so the created order stores the same, authoritative prices.
 */
async function applyAuthoritativeFoodPrices(items, dto) {
  const foodItems = items.filter((it) => {
    const type = it.moduleType || dto.moduleType;
    return (!type || type === "food" || type === "unified" || type === "all") && mongoose.Types.ObjectId.isValid(String(it.itemId || ""));
  });
  if (!foodItems.length) return;

  const ids = [...new Set(foodItems.map((it) => String(it.itemId)))];
  const docs = await FoodItem.find({ _id: { $in: ids } }).select("name price variants isAvailable").lean();
  const byId = new Map(docs.map((d) => [String(d._id), d]));

  for (const it of foodItems) {
    const doc = byId.get(String(it.itemId));
    if (!doc) {
      // A restaurant dish that is no longer on the menu (e.g. stale cart after a menu change):
      // never fall back to the client's price.
      if (it.restaurantId || dto.restaurantId) {
        throw new ValidationError(`${it.name || "An item"} is no longer on the menu. Please remove it from your cart.`);
      }
      continue; // non-restaurant items (grocery/accessories) are priced by their own module
    }
    if (doc.isAvailable === false) {
      throw new ValidationError(`${doc.name} is currently unavailable. Please remove it from your cart.`);
    }
    const variants = Array.isArray(doc.variants) ? doc.variants : [];
    let unit = Number(doc.price);
    if (variants.length) {
      const wantedId = String(it.variantId || "").trim();
      const wantedName = String(it.variantName || "").trim().toLowerCase();
      const variant =
        (wantedId && variants.find((v) => String(v._id) === wantedId)) ||
        (wantedName && variants.find((v) => String(v.name || "").trim().toLowerCase() === wantedName)) ||
        null;
      if (variant) {
        unit = Number(variant.price);
        it.variantId = String(variant._id);
        it.variantName = variant.name;
        it.variantPrice = unit;
      }
    }
    if (Number.isFinite(unit) && unit >= 0) it.price = unit;
  }
}

export async function calculateOrderPricing(userId, dto) {
  // Resolve deliveryAddress if missing but deliveryAddressId is present
  if ((!dto.deliveryAddress || !dto.deliveryAddress.location) && dto.deliveryAddressId && userId) {
    const { FoodUser } = await import('../../../../core/users/user.model.js');
    const user = await FoodUser.findById(userId).select('addresses').lean();
    if (user && Array.isArray(user.addresses)) {
      const addr = user.addresses.find(a => String(a._id) === String(dto.deliveryAddressId));
      if (addr) {
        dto.deliveryAddress = addr;
      }
    }
  }

  // Fallback to dto.address if deliveryAddress is missing
  if (!dto.deliveryAddress && dto.address) {
    dto.deliveryAddress = dto.address;
  }

  let restaurant = null;
  if (dto.restaurantId) {
    restaurant = await FoodRestaurant.findById(dto.restaurantId)
      .select("status location")
      .lean();
    if (!restaurant) throw new ValidationError("Restaurant not found");
    if (restaurant.status !== "approved")
      throw new ValidationError("Restaurant not available");
  }

  const items = Array.isArray(dto.items) ? dto.items : [];
  await applyAuthoritativeFoodPrices(items, dto);
  const subtotal = items.reduce(
    (sum, it) => sum + (Number(it.price) || 0) * (Number(it.quantity) || 1),
    0,
  );

  const feeDoc = await FoodFeeSettings.findOne().sort({ createdAt: -1 }).lean();
  const feeSettings = feeDoc || {
    deliveryFee: 0,
    deliveryFeeRanges: [],
    freeDeliveryThreshold: null,
    platformFee: 0,
    gstRate: 0,
  };

  await assertInsideDeliveryArea(dto);
  await assertWithinDeliveryRadius(dto, items, feeSettings);

  const packagingFee = 0;
  const platformFee = Number(feeSettings.platformFee || 0);

  const freeThreshold = Number(feeSettings.freeDeliveryThreshold || 0);
  let deliveryFee = 0;
  let distanceKm = null;
  console.log('[DEBUG PRICING SUBTOTAL]', { subtotal, freeThreshold });
  if (
    Number.isFinite(freeThreshold) &&
    freeThreshold > 0 &&
    subtotal >= freeThreshold
  ) {
    deliveryFee = 0;
  } else {
    let userLat = dto.deliveryAddress?.latitude;
    let userLng = dto.deliveryAddress?.longitude;
    if (userLat === undefined || userLng === undefined || userLat === null || userLng === null) {
      const coords = dto.deliveryAddress?.location?.coordinates || dto.deliveryAddress?.location;
      if (Array.isArray(coords) && coords.length === 2) {
        userLng = coords[0];
        userLat = coords[1];
      }
    }

    if (dto.deliveryAddress || dto.deliveryAddressId) {
      if (userLat === null || userLng === null || typeof userLat !== 'number' || typeof userLng !== 'number') {
        throw new ValidationError("Delivery address coordinates are missing. Please select a location on the map.");
      }
    }

    const fulfillmentSources = [];
    let needsAdminSource = false;
    const requiredRestaurantIds = new Set();
    
    console.log("[DEBUG_BACKEND_PRICING] Received dto.moduleType:", dto.moduleType, "items count:", items.length);
    console.log("[DEBUG_BACKEND_PRICING] Items:", JSON.stringify(items));

    
    for (const item of items) {
      const type = item.moduleType || dto.moduleType;
      console.log(`[DEBUG_BACKEND_PRICING] Processing item ${item.itemId}, type: ${type}`);
      if (type === 'grocery' || type === 'accessories') {
        needsAdminSource = true;
      } else if (type === 'food') {
        if (item.restaurantId) {
          requiredRestaurantIds.add(String(item.restaurantId));
        } else if (dto.restaurantId) {
          requiredRestaurantIds.add(String(dto.restaurantId));
        }
      }
    }
    
    console.log("[DEBUG_BACKEND_PRICING] Final needsAdminSource:", needsAdminSource, "requiredRestaurantIds:", Array.from(requiredRestaurantIds));

    if (needsAdminSource) {
      const { FoodAdmin } = await import('../../../../core/admin/admin.model.js');
      const storeAdmin = await FoodAdmin.findOne({ adminType: 'super_admin' }).lean();
      let originLat = storeAdmin?.latitude;
      let originLng = storeAdmin?.longitude;
      
      if (originLat === null || originLng === null || originLat === undefined || originLng === undefined || typeof originLat !== 'number' || typeof originLng !== 'number') {
        throw new ValidationError("Store coordinates are not configured by Admin. Cannot calculate delivery fee.");
      }
      fulfillmentSources.push({ lat: originLat, lng: originLng, type: 'admin' });
    }

    if (requiredRestaurantIds.size > 0) {
      const restaurantIdsArray = Array.from(requiredRestaurantIds);
      const restaurants = await FoodRestaurant.find({ _id: { $in: restaurantIdsArray } }).select("status location").lean();
      
      for (const resId of restaurantIdsArray) {
        const res = restaurants.find(r => String(r._id) === resId);
        if (!res) throw new ValidationError(`Restaurant ${resId} not found`);
        if (res.status !== "approved") throw new ValidationError(`Restaurant ${resId} not available`);
        
        let originLat = null;
        let originLng = null;
        
        if (res.location?.coordinates?.length === 2) {
          originLng = res.location.coordinates[0];
          originLat = res.location.coordinates[1];
        } else {
          originLat = res.location?.latitude;
          originLng = res.location?.longitude;
        }
        
        if (originLat === null || originLng === null || typeof originLat !== 'number' || typeof originLng !== 'number') {
          throw new ValidationError("Restaurant coordinates are not configured. Cannot calculate delivery fee.");
        }
        fulfillmentSources.push({ lat: originLat, lng: originLng, type: 'restaurant', id: resId });
      }
    }

    if (fulfillmentSources.length > 0) {
      if (typeof userLat !== 'number' || typeof userLng !== 'number') {
        throw new ValidationError("Delivery address coordinates are missing. Please select a location on the map.");
      }
      
      let maxDistanceKm = 0;
      for (const source of fulfillmentSources) {
        const dist = haversineKm(source.lat, source.lng, userLat, userLng);
        console.log(`[DEBUG DISTANCE] User -> ${source.type} (${source.id || 'Admin'}): ${dist} km`);
        if (dist > maxDistanceKm) {
          maxDistanceKm = dist;
        }
      }
      distanceKm = maxDistanceKm;
      console.log(`[DEBUG MAX DISTANCE] ${distanceKm} km`);
    }

    const ranges = Array.isArray(feeSettings.deliveryFeeRanges)
      ? [...feeSettings.deliveryFeeRanges]
      : [];
    if (ranges.length > 0 && Number.isFinite(distanceKm)) {
      ranges.sort((a, b) => Number(a.min) - Number(b.min));
      let matched = null;
      for (let i = 0; i < ranges.length; i += 1) {
        const r = ranges[i] || {};
        const min = Number(r.min);
        const max = Number(r.max);
        const fee = Number(r.fee);
        if (
          !Number.isFinite(min) ||
          !Number.isFinite(max) ||
          !Number.isFinite(fee)
        ) {
          continue;
        }
        const isLast = i === ranges.length - 1;
        const inRange = isLast
          ? distanceKm >= min && distanceKm <= max
          : distanceKm >= min && distanceKm < max;
        if (inRange) {
          matched = fee;
          break;
        }
      }
      deliveryFee = Number.isFinite(matched)
        ? matched
        : Number(feeSettings.deliveryFee || 0);
    } else {
      deliveryFee = Number(feeSettings.deliveryFee || 0);
    }
  }

  const gstRate = Number(feeSettings.gstRate || 0);
  const tax =
    Number.isFinite(gstRate) && gstRate > 0
      ? Math.round(subtotal * (gstRate / 100))
      : 0;

  let discount = 0;
  let appliedCoupon = null;
  let couponError = null;
  const codeRaw = dto.couponCode
    ? String(dto.couponCode).trim().toUpperCase()
    : "";

  if (codeRaw) {
    const now = new Date();
    const offer = await FoodOffer.findOne({ couponCode: codeRaw }).lean();
    if (offer) {
      const offerEnd = offer.endDate ? new Date(offer.endDate) : null;
      if (offerEnd && offerEnd.getHours() === 0 && offerEnd.getMinutes() === 0) {
        offerEnd.setHours(23, 59, 59, 999);
      }
      const endOk = !offerEnd || now <= offerEnd;
      const startOk = !offer.startDate || now >= new Date(offer.startDate);
      const statusOk = offer.status === "active" && offer.showInCart !== false;
      const selectedRestaurantIds = Array.isArray(offer.restaurantIds) && offer.restaurantIds.length > 0
        ? offer.restaurantIds
        : [offer.restaurantId].filter(Boolean);
      const isFood = !offer.moduleType || offer.moduleType === 'food';
      let scopeOk = true;
      if (isFood) {
        scopeOk =
          offer.restaurantScope !== "selected" ||
          selectedRestaurantIds.some((id) => String(id) === String(dto.restaurantId || ""));
      } else {
        const eligibleItemIds = Array.isArray(offer.itemIds) ? offer.itemIds.map(id => String(id)) : [];
        if (eligibleItemIds.length > 0) {
          scopeOk = items.some(it => eligibleItemIds.includes(String(it.itemId || it.id)));
        } else {
          scopeOk = true;
        }
      }

      const eligibleItems = items.filter(it => {
        const itemType = it.moduleType || dto.moduleType;
        
        if (isFood) {
          if (itemType !== 'food') return false;
          if (offer.restaurantScope === "selected") {
            const eligibleResIds = selectedRestaurantIds.map(id => String(id));
            if (!it.restaurantId || !eligibleResIds.includes(String(it.restaurantId))) return false;
          }
        } else {
          if (offer.moduleType && itemType !== offer.moduleType) return false;
          const eligibleItemIds = Array.isArray(offer.itemIds) ? offer.itemIds.map(id => String(id)) : [];
          if (eligibleItemIds.length > 0 && !eligibleItemIds.includes(String(it.itemId || it.id))) return false;
        }
        
        return true;
      });

      const discountableSubtotal = eligibleItems.reduce(
        (sum, it) => sum + (Number(it.price) || 0) * (Number(it.quantity) || 1),
        0
      );

      const minOk = discountableSubtotal >= (Number(offer.minOrderValue) || 0);
      let usageOk = true;
      if (
        Number(offer.usageLimit) > 0 &&
        Number(offer.usedCount || 0) >= Number(offer.usageLimit)
      ) {
        usageOk = false;
      }

      let perUserOk = true;
      if (userId && mongoose.Types.ObjectId.isValid(userId) && Number(offer.perUserLimit) > 0) {
        const usage = await FoodOfferUsage.findOne({
          offerId: offer._id,
          userId: new mongoose.Types.ObjectId(userId),
        }).lean();
        if (usage && Number(usage.count) >= Number(offer.perUserLimit)) {
          perUserOk = false;
        }
      }

      let firstOrderOk = true;
      if (userId && mongoose.Types.ObjectId.isValid(userId)) {
        if (offer.customerScope === "first-time") {
          const c = await FoodOrder.countDocuments({
            userId: new mongoose.Types.ObjectId(userId),
          });
          firstOrderOk = c === 0;
        }
        if (offer.isFirstOrderOnly === true) {
          const c2 = await FoodOrder.countDocuments({
            userId: new mongoose.Types.ObjectId(userId),
          });
          if (c2 > 0) firstOrderOk = false;
        }
      }

      const allowed =
        statusOk &&
        startOk &&
        endOk &&
        scopeOk &&
        minOk &&
        usageOk &&
        perUserOk &&
        firstOrderOk;

      console.log("[DEBUG COUPON]", {
        codeRaw,
        statusOk,
        startOk,
        endOk,
        scopeOk,
        minOk,
        usageOk,
        perUserOk,
        firstOrderOk,
        discountableSubtotal,
        dtoRestaurantId: dto.restaurantId,
        selectedRestaurantIds
      });

      if (allowed) {
        if (offer.discountType === "percentage") {
          const raw = discountableSubtotal * (Number(offer.discountValue) / 100);
          const capped = Number(offer.maxDiscount)
            ? Math.min(raw, Number(offer.maxDiscount))
            : raw;
          discount = Math.max(0, Math.min(discountableSubtotal, Math.floor(capped)));
        } else {
          discount = Math.max(
            0,
            Math.min(discountableSubtotal, Math.floor(Number(offer.discountValue) || 0)),
          );
        }
        appliedCoupon = { code: codeRaw, discount };
      } else {
        if (!statusOk) couponError = "Coupon is currently inactive";
        else if (!startOk || !endOk) couponError = "Coupon has expired or is not yet active";
        else if (!scopeOk) couponError = "Coupon is not applicable to the items in your cart";
        else if (!minOk) couponError = `Minimum order value of ₹${offer.minOrderValue} not met`;
        else if (!usageOk) couponError = "Coupon usage limit has been reached";
        else if (!perUserOk) couponError = "You have already reached the usage limit for this coupon";
        else if (!firstOrderOk) couponError = "This coupon is valid for first-time orders only";
        else couponError = "Coupon is not applicable to this order";
      }
    } else {
      couponError = "Invalid or unavailable coupon code";
    }
  }

  const total = Math.max(
    0,
    subtotal + packagingFee + deliveryFee + platformFee + tax - discount,
  );

  return {
    pricing: {
      subtotal,
      tax,
      packagingFee,
      deliveryFee,
      platformFee,
      discount,
      total,
      currency: "INR",
      couponCode: appliedCoupon?.code || codeRaw || null,
      platformGstNumber: feeSettings.gstNumber || null,
      appliedCoupon,
      couponError,
      distanceKm: Number.isFinite(distanceKm) ? Number(distanceKm.toFixed(2)) : null,
      deliveryFeeBreakdown: Number.isFinite(distanceKm) ? {
        source: "distance",
        distanceKm: Number(distanceKm.toFixed(2)),
        deliveryFee,
      } : { source: "default", deliveryFee },
    },
  };
}
