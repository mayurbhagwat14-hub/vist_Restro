/**
 * Removes the "ROYAL VISIT DINING" restaurant and its food items.
 * - Writes a full JSON backup to Backend/backups/ first (restaurant + items) so it can be restored.
 * - Past orders / transactions are KEPT (they store their own item names and prices).
 *
 * Usage (from Backend/):  node scripts/removeRoyalVisitDining.mjs
 */
import dns from 'node:dns';
dns.setServers(['8.8.8.8', '1.1.1.1']);

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { config } from '../src/config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const NAME = 'ROYAL VISIT DINING';

async function main() {
  await mongoose.connect(config.mongodbUri);
  const db = mongoose.connection.db;

  const matches = await db.collection('food_restaurants').find({ restaurantName: NAME }).toArray();
  if (matches.length === 0) {
    console.log(`"${NAME}" not found — nothing to do.`);
    return;
  }
  if (matches.length > 1) throw new Error(`Found ${matches.length} restaurants named "${NAME}" — refusing to guess.`);

  const restaurant = matches[0];
  const id = restaurant._id;
  const items = await db.collection('food_items').find({ restaurantId: id }).toArray();
  const menus = await db.collection('food_restaurant_menus').find({ restaurantId: id }).toArray();
  const orderCount = await db.collection('food_orders').countDocuments({ $or: [{ restaurantId: id }, { restaurantIds: id }] });

  const dir = path.join(__dirname, '..', 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `royal-visit-dining-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify({ restaurant, items, menus, backedUpAt: new Date() }, null, 2));
  console.log(`Backup written: ${file}`);

  const itemsRes = await db.collection('food_items').deleteMany({ restaurantId: id });
  const menusRes = await db.collection('food_restaurant_menus').deleteMany({ restaurantId: id });
  const restRes = await db.collection('food_restaurants').deleteOne({ _id: id });

  console.log(`Deleted restaurant: ${restRes.deletedCount}, food items: ${itemsRes.deletedCount}, menus: ${menusRes.deletedCount}`);
  console.log(`Kept ${orderCount} past order(s) for history.`);
}

main()
  .catch((err) => { console.error('Failed:', err.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
