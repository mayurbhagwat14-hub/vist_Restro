import mongoose from 'mongoose';

/**
 * Delivery Zone (delivery area): a polygon drawn by the admin inside which delivery is available.
 * Separate from FoodZone (the app/service zone that controls where the app is accessible):
 * a customer can be inside the app zone but outside every delivery zone -> "delivery not available".
 */
const coordinateSchema = new mongoose.Schema(
    {
        latitude: { type: Number, required: true, min: -90, max: 90 },
        longitude: { type: Number, required: true, min: -180, max: 180 }
    },
    { _id: false }
);

const deliveryAreaSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true, index: true },
        zoneName: { type: String, trim: true },
        country: { type: String, trim: true, default: 'India' },
        serviceLocation: { type: String, trim: true },
        unit: { type: String, enum: ['kilometer', 'miles'], default: 'kilometer' },
        coordinates: {
            type: [coordinateSchema],
            required: true,
            validate: {
                validator: (v) => Array.isArray(v) && v.length >= 3,
                message: 'Delivery zone must have at least 3 coordinates (polygon).'
            }
        },
        latitude: { type: Number },
        longitude: { type: Number },
        address: { type: String, trim: true },
        isActive: { type: Boolean, default: true, index: true }
    },
    { collection: 'food_delivery_areas', timestamps: true }
);

export const FoodDeliveryArea =
    mongoose.models.FoodDeliveryArea || mongoose.model('FoodDeliveryArea', deliveryAreaSchema);
