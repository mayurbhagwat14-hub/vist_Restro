/**
 * VIST RESTAURANT menu (all items pure veg), transcribed from the restaurant's menu card.
 * HOT BEVERAGES is intentionally not here: the existing Hot Beverages items are kept as they are.
 *
 * badge: 'S' = 👑 Visit's Signature, 'C' = ⭐ Chef's Recommendation, 'F' = ❤️ Guest Favourite
 * variants: [name, price] — price per option exactly as printed on the menu.
 * Items with variants use the lowest option price as their base price.
 * `image` = existing category image to reuse (photos for items are added later from admin).
 */

const BREAKFAST_HOURS = 'Available 07:00 A.M. – 11:00 A.M.';
const HOT_MILK = 'Served With One Bowl of Hot Milk';
const SOUP_SIZES = (one, two) => [['1 Person', one], ['2 Persons', two]];
const GRAVY_STYLES = (full, semi, dry) => [['Full Gravy', full], ['Semi Gravy', semi], ['Dry', dry]];

export const MENU = [
  {
    category: 'REFRESHERS', sortOrder: 10, imageFrom: 'REFRESHERS',
    items: [
      { name: 'Mineral Water', price: 29 },
      { name: 'Fresh Lime Water', price: 39 },
      { name: 'Fresh Lime Soda', price: 49 },
      { name: 'Soft Drinks', price: 49, variants: [['Coke', 49], ['Pepsi', 49], ['Sprite', 49], ['Limca', 49], ['Fanta', 49], ['Thums Up', 49], ['Maaza', 49]] },
      { name: 'Soft Drink Can (300 ml)', price: 69 },
      { name: 'Jal Jeera', price: 49 },
      { name: 'Juices', price: 79, variants: [['Orange', 79], ['Pineapple', 79], ['Litchi', 79], ['Guava', 79], ['Mix Fruit', 79]] },
      { name: 'Red Bull (Energy Drink)', price: 159 },
    ],
  },
  {
    category: "VISIT'S MOCKTAILS", sortOrder: 11, imageFrom: 'MOCKTAILS',
    items: [
      { name: 'Masala Cola', price: 109, badge: 'C' },
      { name: 'Blue Angel', price: 129 },
      { name: 'Green Apple Mojito', price: 129, badge: 'C' },
      { name: 'Strawberry Lemonade', price: 129 },
      { name: 'Orange Lemonade', price: 129 },
      { name: 'Watermelon Mojito', price: 129 },
      { name: 'Fruit Punch', price: 149 },
      { name: 'Pina Colada', price: 169 },
      { name: 'Spicy Mango', price: 129, badge: 'F' },
      { name: 'Spicy Guava', price: 129 },
      { name: 'Mango Mojito', price: 129 },
      { name: 'Aam Panna', price: 109 },
    ],
  },
  {
    category: 'SHAKES & CHILLERS', sortOrder: 12, imageFrom: 'SHAKES & CHILLERS',
    items: [
      { name: 'Sweet Lassi', price: 79 },
      { name: 'Salted Lassi', price: 79, badge: 'F' },
      { name: 'Banana Shake', price: 139 },
      { name: 'Mango Shake', price: 149 },
      { name: 'Classic Ice Cream Shakes', price: 129, variants: [['Vanilla', 129], ['Strawberry', 129], ['Chocolate', 129], ['Butterscotch', 129], ['Kesar Pista', 129]] },
      { name: 'KitKat Shake', price: 159, badge: 'C' },
      { name: 'Oreo Shake', price: 149 },
      { name: 'Blueberry Shake', price: 149 },
      { name: 'Peanut Butter Shake', price: 149 },
      { name: 'Nutella Shake', price: 169 },
      { name: 'Cold Coffee', price: 119, badge: 'C' },
      { name: 'Cold Coffee With Ice Cream', price: 149 },
    ],
  },
  // HOT BEVERAGES keeps its existing sortOrder 13 and items.
  {
    category: 'BREAKFAST', sortOrder: 14, imageFrom: 'BREAKFAST', note: BREAKFAST_HOURS,
    items: [
      { name: 'Indian Breakfast', price: 239, badge: 'C', details: '2 Aaloo Parathas, Plain Raita, Pickle, Butter & Tea / Coffee / Lassi' },
      { name: 'Continental Breakfast', price: 249, details: 'Small Juice, Bread Toast (Plain / Butter / Jam), Sandwich & Tea / Coffee / Bournvita' },
      { name: 'Veg Sandwich', price: 89 },
      { name: "Visit's Club Sandwich", price: 129, badge: 'S' },
      { name: 'Grilled Veg Sandwich', price: 169, badge: 'F' },
      { name: 'Butter Toast (4 Slices)', price: 79 },
      { name: 'Jam Toast (4 Slices)', price: 89 },
      { name: 'Butter Slice (4 Slices)', price: 69 },
      { name: 'Plain Paratha (1 pc.)', price: 59 },
      { name: 'Aloo / Onion Paratha (1 pc.)', price: 79, variants: [['Aloo', 79], ['Onion', 79]] },
      { name: 'Gobhi Paratha (1 pc.)', price: 79, badge: 'F' },
      { name: 'Paneer / Mixed Paratha (1 pc.)', price: 99, badge: 'F', variants: [['Paneer', 99], ['Mixed', 99]] },
      { name: 'Poha', price: 109 },
      { name: 'Plain Maggi', price: 89 },
      { name: 'Masala Maggi', price: 109, badge: 'C' },
      { name: 'Corn Flakes', price: 89, details: HOT_MILK },
      { name: 'Chocos Bowl', price: 89, details: HOT_MILK },
    ],
  },
  {
    category: 'SOUP STATION', sortOrder: 15, imageFrom: 'SOUPS',
    items: [
      { name: 'Manchow Soup', price: 79, badge: 'S', variants: SOUP_SIZES(79, 119) },
      { name: 'Cream of Tomato', price: 79, badge: 'F', variants: SOUP_SIZES(79, 119) },
      { name: 'Lemon Coriander Soup', price: 79, badge: 'C', variants: SOUP_SIZES(79, 119) },
      { name: 'Sweet Corn Soup', price: 79, variants: SOUP_SIZES(79, 119) },
      { name: "Visit's Mixed Soup", price: 99, badge: 'S', variants: SOUP_SIZES(99, 139) },
      { name: 'Clear Soup', price: 79, variants: SOUP_SIZES(79, 119) },
      { name: 'Cream of Vegetable', price: 79, badge: 'F', variants: SOUP_SIZES(79, 119) },
      { name: 'Sweet Corn Vegetable Soup', price: 89, variants: SOUP_SIZES(89, 129) },
      { name: 'Almond Soup', price: 89, variants: SOUP_SIZES(89, 129) },
      { name: 'Tulamein Soup', price: 79, variants: SOUP_SIZES(79, 119) },
    ],
  },
  {
    category: 'KUCH SHURUAAT', sortOrder: 16, imageFrom: 'STARTERS & TIKKAS',
    items: [
      { name: 'Veg Gola (2 Pcs.)', price: 89, badge: 'F' },
      { name: 'Veg Cutlet (2 Pcs.)', price: 109, badge: 'C' },
      { name: 'French Fries', price: 179 },
      { name: 'Peri Peri Fries', price: 199, badge: 'F' },
      { name: 'Sweet Corn Delight', price: 209 },
      { name: 'Veg Cocktail Kebab', price: 189, badge: 'F' },
      { name: 'Chana Chaat', price: 179 },
      { name: 'Peanut Masala', price: 189 },
      { name: 'Dahi Kebab', price: 249, badge: 'C' },
      { name: 'Paneer Pakora (8 Pcs.)', price: 219 },
      { name: 'Cheese Fingers (8 Pcs.)', price: 219 },
      { name: 'Cheese Cigar Rolls', price: 269, badge: 'C' },
      { name: 'Veg Spring Roll', price: 219, badge: 'F' },
      { name: 'Cheese Corn Roll (8 Pcs.)', price: 259, badge: 'C' },
      { name: 'Veggie Cheese Balls', price: 279 },
      { name: 'Mushroom Pakora', price: 239 },
      { name: 'Veg Bullet', price: 229, badge: 'C' },
      { name: 'Mushroom Duplex', price: 319, badge: 'S' },
    ],
  },
  {
    category: 'TANDOOR KA KHAZANA', sortOrder: 17, imageFrom: 'STARTERS & TIKKAS',
    items: [
      { name: 'Soya Chaap', price: 249, variants: [['Classic', 249], ['Achari', 259], ['Malai', 259]] },
      { name: 'Mushroom Tikka', price: 299, badge: 'F', variants: [['Classic', 299], ['Achari', 309], ['Malai', 309]] },
      { name: 'Mushroom Stuffed', price: 319, badge: 'C' },
      { name: 'Roasted Stuffed Aloo', price: 319, badge: 'S' },
      { name: 'Veg Seekh Kebab', price: 249 },
      { name: 'Cheese Seekh Kebab', price: 269, badge: 'S' },
      { name: 'Cheese Tikka', price: 319, badge: 'F', variants: [['Classic', 319], ['Hariyali', 319], ['Achari', 329], ['Malai', 329]] },
      { name: "Visit's Tandoori Platter", price: 409, badge: 'S', details: 'An assortment of Classic & Malai Cheese Tikka, Classic & Malai Mushroom Tikka, Veg Seekh Kebab, Cheese Seekh Kebab & Roasted Pineapple.' },
    ],
  },
  {
    category: 'CHINESE STARTERS', sortOrder: 18, imageFrom: 'CRISPY CHINESE',
    items: [
      { name: 'Honey Chilli Potato', price: 259, badge: 'F' },
      { name: 'Honey Chilli Cauliflower', price: 259, badge: 'F' },
      { name: 'Crispy Corn', price: 259 },
      { name: 'Saute Vegetables', price: 219 },
      { name: 'Veg Manchurian', price: 249, badge: 'F', variants: GRAVY_STYLES(249, 259, 269) },
      { name: 'Paneer Chilli', price: 309, badge: 'S', variants: GRAVY_STYLES(309, 319, 329) },
      { name: 'Mushroom Chilli', price: 309, badge: 'C', variants: GRAVY_STYLES(309, 319, 329) },
      { name: 'Veg Manchurian Rice Bowl', price: 269 },
    ],
  },
  {
    category: 'CHINESE NOODLES', sortOrder: 19, imageFrom: 'CHINESE MAINS & NOODLES',
    items: [
      { name: 'Veg Noodles', price: 219 },
      { name: 'Hakka Noodles', price: 249, badge: 'F' },
      { name: 'Singapore Noodles', price: 249 },
      { name: 'Chilli Garlic Noodles', price: 259, badge: 'C' },
      { name: 'Cheese Noodles', price: 279 },
      { name: "Visit's Special Noodles", price: 289, badge: 'S' },
      { name: 'Cheese Choupsey', price: 259 },
    ],
  },
  {
    category: 'CHINESE FRIED RICE', sortOrder: 20, imageFrom: 'CHINESE MAINS & NOODLES',
    items: [
      { name: 'Vegetable Fried Rice', price: 249 },
      { name: 'Onion Tomato Fried Rice', price: 249 },
      { name: "Visit's Almond Fried Rice", price: 269, badge: 'S' },
      { name: "Visit's Mixed Fried Rice", price: 279, badge: 'S' },
    ],
  },
  {
    category: 'SABZION KE NAZARE', sortOrder: 21, imageFrom: 'NORTH INDIAN MAIN COURSE',
    items: [
      { name: "Visit's Veg Gravy", price: 249, badge: 'S' },
      { name: "Visit's Mixed Veg", price: 269, badge: 'S' },
      { name: 'Malai Methi', price: 269, badge: 'F' },
      { name: 'Malai Mattar Methi', price: 289 },
      { name: 'Malai Mushroom Methi', price: 299, badge: 'C' },
      { name: 'Mushroom Mattar', price: 289 },
      { name: 'Mushroom Masala', price: 319 },
      { name: 'Mushroom Do Pyaza', price: 329, badge: 'C' },
      { name: 'Mushroom Karahi', price: 329 },
      { name: 'Hariyali Kofta', price: 309 },
      { name: 'Malai Kofta', price: 319, badge: 'F' },
      { name: 'Channa Masala', price: 249, badge: 'F' },
      { name: 'Aloo Mattar', price: 249 },
      { name: 'Aloo Palak', price: 259 },
      { name: 'Aloo Jeera', price: 249, badge: 'F' },
      { name: 'Aloo Gobhi', price: 259 },
      { name: 'Kashmiri Dum Aloo', price: 329, badge: 'C' },
      { name: 'Kaju Kari', price: 329, badge: 'S' },
    ],
  },
  {
    category: 'PANEER KA ZAIKA', sortOrder: 22, imageFrom: 'NORTH INDIAN MAIN COURSE',
    items: [
      { name: 'Cheese Tomato', price: 299, badge: 'F' },
      { name: 'Mattar Paneer', price: 299 },
      { name: 'Palak Paneer', price: 289 },
      { name: 'Shahi Paneer', price: 289 },
      { name: "Visit's Karahi Paneer", price: 319, badge: 'S' },
      { name: "Visit's Bawarchi Paneer", price: 319, badge: 'S' },
      { name: 'Paneer Butter Masala', price: 319, badge: 'F' },
      { name: 'Paneer Makhni', price: 309 },
      { name: 'Paneer Lababdar', price: 319, badge: 'C' },
      { name: 'Paneer Sadabahar', price: 319 },
      { name: 'Paneer Kohlapuri', price: 319, badge: 'C' },
      { name: 'Paneer Shahi Korma', price: 309 },
      { name: 'Paneer Do Pyaza', price: 319 },
      { name: 'Paneer Bhurji', price: 319 },
      { name: "Visit's Paneer Pasanda", price: 339, badge: 'C' },
      { name: "Visit's Paneer Tikka Butter Masala", price: 349, badge: 'S' },
    ],
  },
  {
    category: 'BASMATI KI KHUSHBOO', sortOrder: 23, imageFrom: 'RICE & BIRYANI',
    items: [
      { name: 'Steamed Plain Rice', price: 199 },
      { name: 'Jeera Rice', price: 219 },
      { name: 'Vegetable Pulao', price: 249, badge: 'F' },
      { name: 'Peas Pulao', price: 249 },
      { name: 'Vegetable Biryani', price: 299, badge: 'F' },
      { name: "Visit's Hyderabadi Biryani", price: 319, badge: 'S' },
    ],
  },
  {
    category: 'ROTIS', sortOrder: 24, imageFrom: 'TANDOORI BREADS',
    items: [
      { name: 'Plain Chapati', price: 29 },
      { name: 'Butter Chapati', price: 35 },
      { name: 'Punjabi Chapati', price: 39 },
    ],
  },
  {
    category: 'MISSI ROTI', sortOrder: 25, imageFrom: 'TANDOORI BREADS',
    items: [
      { name: 'Plain Missi', price: 45 },
      { name: 'Hari Mirch Missi', price: 49 },
      { name: 'Punjabi Missi', price: 55 },
    ],
  },
  {
    category: 'NAANS', sortOrder: 26, imageFrom: 'TANDOORI BREADS',
    items: [
      { name: 'Plain Naan', price: 45 },
      { name: 'Butter Naan', price: 55 },
      { name: 'Garlic Naan', price: 89 },
      { name: 'Ginger Naan', price: 89 },
      { name: 'Paneer Naan', price: 99 },
      { name: 'Stuffed Naan', price: 99 },
    ],
  },
  {
    category: 'KULCHAS', sortOrder: 27, imageFrom: 'TANDOORI BREADS',
    items: [
      { name: 'Aaloo Kulcha', price: 79 },
      { name: 'Onion Kulcha', price: 79 },
      { name: 'Stuffed Kulcha', price: 89 },
      { name: 'Paneer Kulcha', price: 89 },
    ],
  },
  {
    category: 'TANDOORI PARATHAS', sortOrder: 28, imageFrom: 'TANDOORI BREADS',
    items: [
      { name: 'Mirchi Paratha', price: 65 },
      { name: 'Lachha Paratha', price: 65 },
      { name: 'Garlic Paratha', price: 89 },
      { name: 'Paneer Paratha', price: 99 },
      { name: 'Stuffed Paratha', price: 99 },
    ],
  },
  {
    category: 'BREAD COMBOS', sortOrder: 29, imageFrom: 'TANDOORI BREADS',
    items: [
      { name: "Visit's Paneer Naan with Gravy", price: 259, badge: 'S' },
      { name: 'Stuffed Naan with Gravy', price: 259 },
      { name: 'Aaloo Kulcha with Gravy', price: 249 },
      { name: 'Onion Kulcha with Gravy', price: 249 },
    ],
  },
  {
    category: 'PAPAD', sortOrder: 30, imageFrom: null,
    items: [
      { name: 'Roasted Papad', price: 39 },
      { name: 'Fried Papad', price: 45 },
      { name: 'Masala Papad', price: 129, badge: 'C' },
    ],
  },
  {
    category: 'RAITA', sortOrder: 31, imageFrom: null,
    items: [
      { name: 'Mixed Vegetable Raita', price: 109 },
      { name: 'Pineapple Raita', price: 139 },
      { name: 'Shahi Raita', price: 159 },
      { name: "Visit's Mixed Fry Raita", price: 169, badge: 'S' },
    ],
  },
  {
    category: 'SALADS', sortOrder: 32, imageFrom: null,
    items: [
      { name: 'Onion Salad', price: 79, variants: [['Classic', 79], ['Hariyali', 79], ['Masala', 89], ['Creamy', 89]] },
      { name: 'Green Salad', price: 99 },
      { name: 'Russian Salad', price: 159 },
    ],
  },
  {
    category: 'INDIAN SWEETS', sortOrder: 33, imageFrom: 'DESSERTS & SWEETS',
    items: [
      { name: 'Gulab Jamun (1 Pc.)', price: 29 },
      { name: 'Gulab Jamun with Ice Cream', price: 99 },
      { name: 'Hot Brownie', price: 69 },
      { name: 'Hot Brownie with Ice Cream', price: 129 },
    ],
  },
  {
    category: 'ICE CREAMS', sortOrder: 34, imageFrom: 'DESSERTS & SWEETS',
    items: [
      { name: 'Vanilla', price: 69 },
      { name: 'Strawberry', price: 69 },
      { name: 'Chocolate', price: 79 },
      { name: 'Butterscotch', price: 79 },
      { name: 'Kesar Pista', price: 79 },
      { name: 'Kaju Kishmish', price: 79 },
      { name: 'Dry Fruit', price: 89 },
      { name: 'American Nuts', price: 89 },
      { name: 'Softy Cone', price: 10, details: 'Softy cone available with ice creams' },
    ],
  },
  {
    category: 'SIGNATURE DESSERTS', sortOrder: 35, imageFrom: 'DESSERTS & SWEETS',
    items: [
      { name: "Visit's Tutti Fruity", price: 129, badge: 'S' },
      { name: 'Kassata Ice Cream', price: 89 },
      { name: 'Roasted Pineapple', price: 169, badge: 'C' },
    ],
  },
];

export const BADGE_TEXT = { S: "👑 Visit's Signature", C: "⭐ Chef's Recommendation", F: '❤️ Guest Favourite' };
