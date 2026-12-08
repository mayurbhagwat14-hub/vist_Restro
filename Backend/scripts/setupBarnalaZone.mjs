/**
 * Makes Barnala (Punjab, PIN 148101) the only active delivery zone.
 *
 *  1. Creates (or updates) the "Barnala" zone covering the 148101 PIN-code area
 *     (bounds from Google Geocoding). The app also accepts points within 10 km of the edge.
 *  2. Moves every restaurant located in Barnala into this zone.
 *  3. Deactivates every other zone (e.g. "All India"), so orders are only possible in Barnala.
 *     Zones are deactivated, not deleted — re-enable them from Admin → Zone Setup if needed.
 *
 * Usage (from Backend/):  node scripts/setupBarnalaZone.mjs
 * Uses MONGODB_URI from Backend/.env. Safe to re-run.
 */
import dns from 'node:dns';
dns.setServers(['8.8.8.8', '1.1.1.1']); // Atlas SRV lookups fail on some Windows resolvers

import mongoose from 'mongoose';
import { config } from '../src/config/env.js';
import { FoodZone } from '../src/modules/food/admin/models/zone.model.js';

const ZONE = {
  name: 'Barnala',
  zoneName: 'Barnala',
  country: 'India',
  serviceLocation: 'Barnala, Punjab 148101',
  address: 'Barnala, Punjab 148101, India',
  unit: 'kilometer',
  // City centre (Google Geocoding: "Barnala, Punjab 148101")
  latitude: 30.3763374,
  longitude: 75.5459273,
  // PIN 148101 bounds: SW (30.294021, 75.448144) – NE (30.486782, 75.638420)
  coordinates: [
    { latitude: 30.294021, longitude: 75.448144 },
    { latitude: 30.294021, longitude: 75.63842 },
    { latitude: 30.486782, longitude: 75.63842 },
    { latitude: 30.486782, longitude: 75.448144 },
  ],
  isActive: true,
};

const insideBounds = (lat, lng) =>
  lat >= 30.294021 && lat <= 30.486782 && lng >= 75.448144 && lng <= 75.63842;

async function main() {
  if (!config.mongodbUri) throw new Error('MONGODB_URI is not set in Backend/.env');
  await mongoose.connect(config.mongodbUri);
  console.log('Connected to MongoDB');

  // 1. Barnala zone
  const zone = await FoodZone.findOneAndUpdate(
    { name: ZONE.name },
    { $set: ZONE },
    { upsert: true, new: true, runValidators: true }
  );
  console.log(`Zone ready: ${zone.name} (${zone._id})`);

  // 2. Restaurants in Barnala -> Barnala zone
  const restaurants = mongoose.connection.db.collection('food_restaurants');
  const all = await restaurants.find({}).project({ restaurantName: 1, zoneId: 1, location: 1, city: 1 }).toArray();
  for (const r of all) {
    const [lng, lat] = Array.isArray(r.location?.coordinates) ? r.location.coordinates : [r.location?.longitude, r.location?.latitude];
    const inBarnala = (Number.isFinite(lat) && Number.isFinite(lng) && insideBounds(lat, lng)) || /barnala/i.test(String(r.city || r.location?.city || ''));
    if (!inBarnala) {
      console.log(`  skip   ${r.restaurantName} (not in Barnala)`);
      continue;
    }
    await restaurants.updateOne({ _id: r._id }, { $set: { zoneId: zone._id } });
    console.log(`  moved  ${r.restaurantName} -> Barnala zone`);
  }

  // 3. Only Barnala stays active
  const others = await FoodZone.find({ _id: { $ne: zone._id }, isActive: true }).select('name').lean();
  if (others.length) {
    await FoodZone.updateMany({ _id: { $in: others.map((z) => z._id) } }, { $set: { isActive: false } });
    others.forEach((z) => console.log(`  deactivated zone: ${z.name}`));
  }

  const active = await FoodZone.find({ isActive: true }).select('name').lean();
  console.log('Active zones now:', active.map((z) => z.name).join(', '));
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('Zone setup failed:', err.message);
  try { await mongoose.disconnect(); } catch { /* ignore */ }
  process.exit(1);
});
