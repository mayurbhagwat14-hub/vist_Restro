/**
 * Admin CRUD for Delivery Zones (polygons where delivery is available).
 * Same request/response shape as the App Zone endpoints so the Zone Setup page can drive both.
 */
import mongoose from 'mongoose';
import { FoodDeliveryArea } from '../models/deliveryArea.model.js';

const normalizeCoords = (coords) =>
    (Array.isArray(coords) ? coords : []).map((c) => ({
        latitude: Number(c?.latitude),
        longitude: Number(c?.longitude)
    }));

const validCoords = (coords) =>
    coords.length >= 3 &&
    coords.every((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude) &&
        Math.abs(c.latitude) <= 90 && Math.abs(c.longitude) <= 180);

const badId = (res) => res.status(400).json({ success: false, message: 'Invalid delivery zone id' });
const notFound = (res) => res.status(404).json({ success: false, message: 'Delivery zone not found' });

export async function listDeliveryAreas(req, res, next) {
    try {
        const filter = {};
        const { isActive, search } = req.query || {};
        if (isActive !== undefined && isActive !== '') filter.isActive = isActive === 'true' || isActive === '1';
        if (typeof search === 'string' && search.trim()) {
            const term = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            filter.$or = [{ name: { $regex: term, $options: 'i' } }, { serviceLocation: { $regex: term, $options: 'i' } }];
        }
        const zones = await FoodDeliveryArea.find(filter).sort({ createdAt: -1 }).lean();
        res.status(200).json({ success: true, message: 'Delivery zones fetched successfully', data: { zones, total: zones.length } });
    } catch (error) {
        next(error);
    }
}

export async function getDeliveryArea(req, res, next) {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return badId(res);
        const zone = await FoodDeliveryArea.findById(req.params.id).lean();
        if (!zone) return notFound(res);
        res.status(200).json({ success: true, message: 'Delivery zone fetched successfully', data: { zone } });
    } catch (error) {
        next(error);
    }
}

export async function createDeliveryArea(req, res, next) {
    try {
        const body = req.body || {};
        const name = String(body.name || body.zoneName || '').trim();
        if (!name) return res.status(400).json({ success: false, message: 'Delivery zone name is required' });
        const coordinates = normalizeCoords(body.coordinates);
        if (!validCoords(coordinates)) {
            return res.status(400).json({ success: false, message: 'Draw at least 3 valid points for the delivery zone' });
        }
        const zone = await FoodDeliveryArea.create({
            name,
            zoneName: String(body.zoneName || name).trim(),
            country: String(body.country || 'India').trim(),
            serviceLocation: String(body.serviceLocation || name).trim(),
            unit: body.unit === 'miles' ? 'miles' : 'kilometer',
            coordinates,
            latitude: Number.isFinite(Number(body.latitude)) ? Number(body.latitude) : undefined,
            longitude: Number.isFinite(Number(body.longitude)) ? Number(body.longitude) : undefined,
            address: typeof body.address === 'string' ? body.address.trim() : undefined,
            isActive: body.isActive !== false
        });
        res.status(201).json({ success: true, message: 'Delivery zone created successfully', data: { zone: zone.toObject() } });
    } catch (error) {
        next(error);
    }
}

export async function updateDeliveryArea(req, res, next) {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return badId(res);
        const zone = await FoodDeliveryArea.findById(req.params.id);
        if (!zone) return notFound(res);
        const body = req.body || {};
        if (body.name !== undefined) zone.name = String(body.name).trim();
        if (body.zoneName !== undefined) zone.zoneName = String(body.zoneName).trim();
        if (body.country !== undefined) zone.country = String(body.country).trim();
        if (body.serviceLocation !== undefined) zone.serviceLocation = String(body.serviceLocation).trim();
        if (body.unit !== undefined) zone.unit = body.unit === 'miles' ? 'miles' : 'kilometer';
        if (body.isActive !== undefined) zone.isActive = body.isActive !== false;
        if (body.latitude !== undefined) zone.latitude = Number.isFinite(Number(body.latitude)) ? Number(body.latitude) : undefined;
        if (body.longitude !== undefined) zone.longitude = Number.isFinite(Number(body.longitude)) ? Number(body.longitude) : undefined;
        if (body.address !== undefined) zone.address = typeof body.address === 'string' ? body.address.trim() : undefined;
        if (body.coordinates !== undefined) {
            const coordinates = normalizeCoords(body.coordinates);
            if (!validCoords(coordinates)) {
                return res.status(400).json({ success: false, message: 'Draw at least 3 valid points for the delivery zone' });
            }
            zone.coordinates = coordinates;
        }
        if (!zone.name) return res.status(400).json({ success: false, message: 'Delivery zone name is required' });
        await zone.save();
        res.status(200).json({ success: true, message: 'Delivery zone updated successfully', data: { zone: zone.toObject() } });
    } catch (error) {
        next(error);
    }
}

export async function deleteDeliveryArea(req, res, next) {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return badId(res);
        const zone = await FoodDeliveryArea.findByIdAndDelete(req.params.id);
        if (!zone) return notFound(res);
        res.status(200).json({ success: true, message: 'Delivery zone deleted successfully', data: { id: req.params.id } });
    } catch (error) {
        next(error);
    }
}
