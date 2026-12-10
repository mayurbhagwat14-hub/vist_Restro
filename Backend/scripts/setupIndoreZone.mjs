/**
 * Adds an active "Indore" zone next to the existing zones, and moves delivery partners
 * registered in Indore into it so they can go online from there.
 * Other zones are left as they are.
 *
 * Usage (from Backend/):  node scripts/setupIndoreZone.mjs
 * Uses MONGODB_URI from Backend/.env. Safe to re-run.
 */
import dns from 'node:dns';
dns.setServers(['8.8.8.8', '1.1.1.1']); // Atlas SRV lookups fail on some Windows resolvers

import mongoose from 'mongoose';
import { config } from '../src/config/env.js';
import { FoodZone } from '../src/modules/food/admin/models/zone.model.js';

// Rectangle around Indore city (approximate; can be redrawn from Admin → Zone Setup)
const SOUTH = 22.6;
const NORTH = 22.84;
const WEST = 75.72;
const EAST = 75.99;

const ZONE = {
  name: 'Indore',
  zoneName: 'Indore',
  country: 'India',
  serviceLocation: 'Indore, Madhya Pradesh',
  address: 'Indore, Madhya Pradesh, India',
  unit: 'kilometer',
  latitude: 22.7196,
  longitude: 75.8577,
  coordinates: [
    { latitude: SOUTH, longitude: WEST },
    { latitude: SOUTH, longitude: EAST },
    { latitude: NORTH, longitude: EAST },
    { latitude: NORTH, longitude: WEST },
  ],
  isActive: true,
};

async function main() {
  if (!config.mongodbUri) throw new Error('MONGODB_URI is not set in Backend/.env');
  await mongoose.connect(config.mongodbUri);

  const zone = await FoodZone.findOneAndUpdate(
    { name: ZONE.name },
    { $set: ZONE },
    { upsert: true, new: true, runValidators: true }
  );
  console.log(`Zone ready: ${zone.name} (${zone._id})`);

  const partners = mongoose.connection.db.collection('food_delivery_partners');
  const indorePartners = await partners
    .find({ city: /^\s*indore\s*$/i, zoneId: { $ne: zone._id } })
    .project({ zoneId: 1 })
    .toArray();
  for (const p of indorePartners) {
    await partners.updateOne({ _id: p._id }, { $set: { zoneId: zone._id } });
    console.log(`  moved delivery partner ${p._id} (previous zoneId: ${p.zoneId || 'none'})`);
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
