import mongoose from 'mongoose';

const completeYourMealItemSchema = new mongoose.Schema(
    {
        foodId: { type: String, required: true, trim: true },
        name: { type: String, required: true, trim: true },
        price: { type: Number, default: 0, min: 0 },
        image: { type: String, default: '', trim: true },
        description: { type: String, default: '', trim: true },
        foodType: { type: String, default: 'Veg', trim: true },
        categoryTag: { type: String, default: 'More', trim: true },
        restaurantId: { type: String, default: '', trim: true },
        restaurantName: { type: String, default: '', trim: true },
        sortOrder: { type: Number, default: 0 }
    },
    { _id: false }
);

const completeYourMealSchema = new mongoose.Schema(
    {
        key: { type: String, required: true, unique: true, default: 'default', trim: true },
        isEnabled: { type: Boolean, default: true },
        showAllTab: { type: Boolean, default: true },
        includeMenuFallback: { type: Boolean, default: false },
        title: { type: String, default: 'Complete your meal', trim: true },
        subtitle: { type: String, default: 'Desserts, drinks, starters & more you may like', trim: true },
        categories: {
            type: [String],
            default: ['Dessert', 'Drink', 'Starter', 'Main', 'Rice', 'Bread', 'Soup', 'Side']
        },
        items: { type: [completeYourMealItemSchema], default: [] }
    },
    { collection: 'food_complete_your_meal_settings', timestamps: true }
);

export const FoodCompleteYourMealSetting = mongoose.model(
    'FoodCompleteYourMealSetting',
    completeYourMealSchema
);
