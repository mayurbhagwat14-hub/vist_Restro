import { FoodDeliveryArea } from '../admin/models/deliveryArea.model.js';
import { isPointInZonePolygon } from './zoneGeo.js';

/** Shown to customers outside every active delivery zone (home banner, restaurant page, cart). */
export const OUT_OF_DELIVERY_AREA_MESSAGE = 'You are too far. Delivery is not available here right now.';

/**
 * Is delivery available at this point?
 * - No active delivery zone drawn -> delivery everywhere in the app zone (deliverable: true).
 * - Otherwise the point must be inside one of them (exact polygon, no buffer).
 * @returns {Promise<{ hasAreas: boolean, deliverable: boolean, areaName: string|null }>}
 */
export async function checkDeliveryAreaAt(lat, lng) {
    const areas = await FoodDeliveryArea.find({ isActive: true }).select('name coordinates').lean();
    if (!areas.length) return { hasAreas: false, deliverable: true, areaName: null };
    const la = Number(lat);
    const ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln)) return { hasAreas: true, deliverable: false, areaName: null };
    const hit = areas.find((a) => isPointInZonePolygon(la, ln, a.coordinates || [], 0));
    return { hasAreas: true, deliverable: Boolean(hit), areaName: hit ? hit.name : null };
}
