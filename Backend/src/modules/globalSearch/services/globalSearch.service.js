import mongoose from 'mongoose';
import { FoodItem } from '../../food/admin/models/food.model.js';
import { FoodRestaurant } from '../../food/restaurant/models/restaurant.model.js';
import { VendorService } from '../../services/models/vendorService.model.js';

/**
 * Global Search Service
 * Searches across Food (Restaurants, Items) and Services concurrently.
 */
export const searchGlobal = async (query = {}) => {
    const { q, limit = 10 } = query;
    const term = String(q || '').trim();
    
    if (!term) {
        return {
            success: true,
            data: {
                results: { food: [], services: [] },
                counts: { food: 0, services: 0 },
                total: 0
            }
        };
    }

    // Escape regex special characters to prevent ReDoS or invalid regex errors
    const safeTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(safeTerm, 'i');
    
    const limitNum = parseInt(limit, 10) || 10;

    try {
        // 1. Food Search (Restaurants and Items)
        const foodRestaurantPromise = FoodRestaurant.find({
            status: 'approved',
            $or: [
                { restaurantName: { $regex: regex } },
                { cuisines: { $regex: regex } }
            ]
        }).limit(limitNum).lean();

        const foodItemPromise = FoodItem.find({
            name: { $regex: regex }
        }).limit(limitNum).lean();

        // 2. Services Search
        const servicesPromise = VendorService.find({
            isActive: true,
            name: { $regex: regex }
        }).limit(limitNum).lean();

        // Execute all promises concurrently
        const [
            restaurants,
            dishes,
            services
        ] = await Promise.all([
            foodRestaurantPromise,
            foodItemPromise,
            servicesPromise
        ]);

        // Process Food Items to attach restaurant info if possible
        let processedDishes = [...dishes];
        if (processedDishes.length > 0) {
            const restaurantIds = [...new Set(processedDishes.map(f => f.restaurantId?.toString()).filter(Boolean))];
            
            if (restaurantIds.length > 0) {
                const rsForFoods = await FoodRestaurant.find({
                    status: 'approved',
                    _id: { $in: restaurantIds.map(id => new mongoose.Types.ObjectId(id)) }
                }).select('restaurantName profileImage image images rating estimatedDeliveryTimeMinutes estimatedDeliveryTime slug').lean();
                
                const restMap = new Map(rsForFoods.map(r => [r._id.toString(), r]));
                
                processedDishes = processedDishes.map(f => {
                    if (!f.restaurantId) return f;
                    const r = restMap.get(f.restaurantId.toString());
                    if (r) {
                        return {
                            ...f,
                            matchType: 'food',
                            restaurantName: r.restaurantName,
                            restaurantImage: r.profileImage || r.image || (Array.isArray(r.images) ? r.images[0] : null),
                            restaurantSlug: r.slug || r._id.toString(),
                            restaurantRating: r.rating,
                            estimatedDeliveryTime: r.estimatedDeliveryTimeMinutes || r.estimatedDeliveryTime
                        };
                    }
                    return f;
                });
            }
        }

        const foodResults = [
            ...restaurants.map(r => ({ ...r, matchType: 'restaurant' })),
            ...processedDishes
        ];

        const responseData = {
            results: {
                food: foodResults,
                services
            },
            counts: {
                food: foodResults.length,
                services: services.length
            },
            total: foodResults.length + services.length
        };

        return {
            success: true,
            data: responseData
        };
    } catch (error) {
        console.error('[GlobalSearchService] Error:', error);
        throw error;
    }
};
