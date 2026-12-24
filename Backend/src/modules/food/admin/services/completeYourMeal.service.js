import mongoose from 'mongoose';
import { FoodCompleteYourMealSetting } from '../models/completeYourMeal.model.js';
import { FoodItem } from '../models/food.model.js';

const DEFAULT_CATEGORIES = ['Dessert', 'Drink', 'Starter', 'Main', 'Rice', 'Bread', 'Soup', 'Side'];

async function ensureDefaultConfig() {
    await FoodCompleteYourMealSetting.updateOne(
        { key: 'default' },
        {
            $setOnInsert: {
                key: 'default',
                isEnabled: true,
                showAllTab: true,
                includeMenuFallback: false,
                title: 'Complete your meal',
                subtitle: 'Desserts, drinks, starters & more you may like',
                categories: DEFAULT_CATEGORIES,
                items: []
            }
        },
        { upsert: true }
    );
}

export async function getCompleteYourMealSettings() {
    await ensureDefaultConfig();
    const doc = await FoodCompleteYourMealSetting.findOne({ key: 'default' }).lean();
    const rawItems = Array.isArray(doc?.items) ? doc.items : [];

    // Refresh live food fields (name, price, image, foodType, isAvailable, restaurantId)
    const objectIds = rawItems
        .map((it) => String(it.foodId || '').trim())
        .filter((id) => mongoose.Types.ObjectId.isValid(id));

    let liveFoodMap = new Map();
    if (objectIds.length > 0) {
        const liveFoods = await FoodItem.find({ _id: { $in: objectIds } })
            .populate('restaurantId', 'name restaurantName')
            .lean();
        liveFoodMap = new Map(liveFoods.map((f) => [String(f._id), f]));
    }

    const hydratedItems = rawItems
        .map((it, idx) => {
            const live = liveFoodMap.get(String(it.foodId || '').trim());
            const restObj = live?.restaurantId && typeof live.restaurantId === 'object' ? live.restaurantId : null;
            const liveRestId = restObj?._id ? String(restObj._id) : live?.restaurantId ? String(live.restaurantId) : '';
            const liveRestName = restObj?.restaurantName || restObj?.name || '';
            return {
                foodId: String(it.foodId || ''),
                name: live?.name || it.name || '',
                price: live?.price !== undefined ? Number(live.price) : Number(it.price || 0),
                image: live?.image || it.image || '',
                description: live?.description !== undefined ? live.description : (it.description || ''),
                foodType: live?.foodType || it.foodType || 'Veg',
                isAvailable: live ? live.isAvailable !== false : true,
                categoryTag: String(it.categoryTag || 'More').trim() || 'More',
                restaurantId: liveRestId || String(it.restaurantId || ''),
                restaurantName: liveRestName || String(it.restaurantName || ''),
                sortOrder: Number.isFinite(Number(it.sortOrder)) ? Number(it.sortOrder) : idx
            };
        })
        .sort((a, b) => a.sortOrder - b.sortOrder);

    const categories = Array.isArray(doc?.categories) && doc.categories.length > 0
        ? doc.categories.map((c) => String(c || '').trim()).filter(Boolean)
        : DEFAULT_CATEGORIES;

    return {
        isEnabled: doc?.isEnabled !== false,
        showAllTab: doc?.showAllTab !== false,
        includeMenuFallback: false,
        title: String(doc?.title || 'Complete your meal').trim() || 'Complete your meal',
        subtitle: String(doc?.subtitle || 'Desserts, drinks, starters & more you may like').trim(),
        categories,
        items: hydratedItems,
        updatedAt: doc?.updatedAt || null
    };
}

export async function updateCompleteYourMealSettings(payload = {}) {
    await ensureDefaultConfig();

    const cleanCategories = Array.isArray(payload.categories)
        ? [...new Set(payload.categories.map((c) => String(c || '').trim()).filter(Boolean))]
        : DEFAULT_CATEGORIES;

    const cleanItems = Array.isArray(payload.items)
        ? payload.items
            .map((it, idx) => ({
                foodId: String(it?.foodId || it?.id || it?._id || '').trim(),
                name: String(it?.name || '').trim(),
                price: Number.isFinite(Number(it?.price)) ? Number(it.price) : 0,
                image: String(it?.image || '').trim(),
                description: String(it?.description || '').trim(),
                foodType: String(it?.foodType || 'Veg').trim(),
                categoryTag: String(it?.categoryTag || 'More').trim() || 'More',
                restaurantId: String(it?.restaurantId || '').trim(),
                restaurantName: String(it?.restaurantName || '').trim(),
                sortOrder: idx
            }))
            .filter((it) => it.foodId && it.name)
        : [];

    await FoodCompleteYourMealSetting.findOneAndUpdate(
        { key: 'default' },
        {
            $set: {
                isEnabled: payload.isEnabled !== undefined ? Boolean(payload.isEnabled) : true,
                showAllTab: payload.showAllTab !== undefined ? Boolean(payload.showAllTab) : true,
                includeMenuFallback: false,
                title: String(payload.title || 'Complete your meal').trim() || 'Complete your meal',
                subtitle: String(payload.subtitle ?? 'Desserts, drinks, starters & more you may like').trim(),
                categories: cleanCategories.length > 0 ? cleanCategories : DEFAULT_CATEGORIES,
                items: cleanItems
            }
        },
        { new: true, upsert: true }
    );

    return getCompleteYourMealSettings();
}
