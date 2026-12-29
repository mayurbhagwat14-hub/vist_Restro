/**
 * Replaces VIST RESTAURANT's menu with scripts/data/vistMenu.mjs.
 * HOT BEVERAGES items are kept untouched.
 *
 *   node scripts/importVistMenu.mjs           -> dry run: validates and prints the full menu, changes nothing
 *   node scripts/importVistMenu.mjs --apply   -> backup + replace
 */
import dns from 'node:dns';
dns.setServers(['8.8.8.8', '1.1.1.1']);

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { config } from '../src/config/env.js';
import { FoodItem } from '../src/modules/food/admin/models/food.model.js';
import { FoodCategory } from '../src/modules/food/admin/models/category.model.js';
import { MENU, BADGE_TEXT } from './data/vistMenu.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APPLY = process.argv.includes('--apply');
const RESTAURANT_NAME = 'Visit Restaurant';
const RESTAURANT_NAMES = [RESTAURANT_NAME, 'VISIT RESTAURANT', 'VIST RESTAURANT']; // includes older spellings
const KEEP_CATEGORY = 'HOT BEVERAGES';

function buildItems() {
  const out = [];
  const problems = [];
  const seen = new Set();
  for (const section of MENU) {
    for (const it of section.items) {
      const key = it.name.toLowerCase();
      if (seen.has(key)) problems.push(`Duplicate item name: ${it.name}`);
      seen.add(key);
      if (!Number.isInteger(it.price) || it.price <= 0) problems.push(`Bad price for ${it.name}: ${it.price}`);
      const variants = (it.variants || []).map(([name, price]) => ({ name, price }));
      for (const v of variants) {
        if (!Number.isInteger(v.price) || v.price <= 0) problems.push(`Bad variant price ${it.name} / ${v.name}: ${v.price}`);
      }
      if (variants.length) {
        const min = Math.min(...variants.map((v) => v.price));
        if (min !== it.price) problems.push(`${it.name}: base price ${it.price} must equal lowest option ${min}`);
      }
      const description = [it.details, section.note, it.badge ? BADGE_TEXT[it.badge] : null].filter(Boolean).join(' · ');
      out.push({
        category: section.category,
        name: it.name,
        price: it.price,
        variants,
        description,
        isRecommended: it.badge === 'S' || it.badge === 'C',
      });
    }
  }
  return { items: out, problems };
}

function printMenu(items) {
  let current = null;
  for (const it of items) {
    if (it.category !== current) {
      current = it.category;
      const count = items.filter((x) => x.category === current).length;
      console.log(`\n=== ${current} (${count}) ===`);
    }
    const opts = it.variants.length ? `  [${it.variants.map((v) => `${v.name} ₹${v.price}`).join(' / ')}]` : '';
    console.log(`  ${it.name.padEnd(38)} ₹${String(it.price).padStart(3)}${opts}${it.description ? `\n      ${it.description}` : ''}`);
  }
}

async function main() {
  const { items, problems } = buildItems();
  printMenu(items);
  console.log(`\nTotal: ${items.length} items in ${MENU.length} categories (+ existing ${KEEP_CATEGORY} kept).`);
  if (problems.length) {
    console.error('\nPROBLEMS FOUND — nothing changed:\n  ' + problems.join('\n  '));
    process.exitCode = 1;
    return;
  }
  console.log('Validation: OK (no duplicate names, all prices positive whole rupees, base = lowest option).');
  if (!APPLY) {
    console.log('\nDry run only. Re-run with --apply to replace the menu.');
    return;
  }

  await mongoose.connect(config.mongodbUri);
  const db = mongoose.connection.db;
  const restaurants = await db.collection('food_restaurants').find({ restaurantName: { $in: RESTAURANT_NAMES } }).toArray();
  if (restaurants.length !== 1) throw new Error(`Expected exactly one "${RESTAURANT_NAME}", found ${restaurants.length}`);
  const restaurantId = restaurants[0]._id;

  // 1. Backup current menu + categories
  const oldItems = await db.collection('food_items').find({ restaurantId }).toArray();
  const oldCategories = await db.collection('food_categories').find({}).toArray();
  const dir = path.join(__dirname, '..', 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `vist-menu-before-import-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify({ restaurantId, items: oldItems, categories: oldCategories, backedUpAt: new Date() }, null, 2));
  console.log(`\nBackup written: ${file}`);

  // 2. Categories (global, so they appear in the customer app), in menu order
  const imageByName = new Map(oldCategories.map((c) => [c.name, c.image || '']));
  const categoryIdByName = new Map();
  for (const section of MENU) {
    const image = section.imageFrom ? imageByName.get(section.imageFrom) || '' : '';
    const existing = await FoodCategory.findOne({ name: section.category });
    if (existing) {
      existing.set({
        isActive: true,
        sortOrder: section.sortOrder,
        foodTypeScope: 'Veg',
        approvalStatus: 'approved',
        isApproved: true,
        restaurantId: undefined,
        image: existing.image || image,
      });
      await existing.save();
      categoryIdByName.set(section.category, existing._id);
    } else {
      const created = await FoodCategory.create({
        name: section.category,
        image,
        foodTypeScope: 'Veg',
        approvalStatus: 'approved',
        isApproved: true,
        isActive: true,
        sortOrder: section.sortOrder,
      });
      categoryIdByName.set(section.category, created._id);
    }
  }

  // 3. Replace items (Hot Beverages untouched)
  const del = await db.collection('food_items').deleteMany({ restaurantId, categoryName: { $ne: KEEP_CATEGORY } });
  const docs = items.map((it) => ({
    restaurantId,
    categoryId: categoryIdByName.get(it.category),
    categoryName: it.category,
    name: it.name,
    description: it.description,
    price: it.price,
    variants: it.variants,
    image: '',
    foodType: 'Veg',
    isAvailable: true,
    isRecommended: it.isRecommended,
    preparationTime: '',
    approvalStatus: 'approved',
  }));
  const inserted = await FoodItem.insertMany(docs);

  // 4. Hide old categories that no longer have any item
  const keepNames = new Set([KEEP_CATEGORY, ...MENU.map((s) => s.category)]);
  const hidden = [];
  for (const c of await FoodCategory.find({ isActive: true })) {
    if (keepNames.has(c.name)) continue;
    const used = await db.collection('food_items').countDocuments({ categoryId: c._id });
    if (!used) {
      c.isActive = false;
      await c.save();
      hidden.push(c.name);
    }
  }

  console.log(`Deleted old items: ${del.deletedCount}`);
  console.log(`Inserted new items: ${inserted.length}`);
  console.log(`Hidden empty old categories: ${hidden.join(', ') || 'none'}`);
}

main()
  .catch((err) => { console.error('Import failed:', err.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect().catch(() => {}));
