/**
 * Corrects the misspelt brand name ("VIST ...") to "Visit Restaurant" in saved data.
 *
 *   node scripts/fixBrandName.mjs           -> dry run: lists what would change, changes nothing
 *   node scripts/fixBrandName.mjs --apply   -> backup of the affected values + update
 *
 * Emails, URLs, file paths, codes such as VIST100 and customer profiles are left alone.
 */
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { config } from '../src/config/env.js';

const APPLY = process.argv.includes('--apply');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Not part of an email, domain, path, handle or hyphenated slug.
const L = '(?<![\\w@./-])';
const R = '(?![\\w@/-]|\\.\\w)';
export const fixText = (s) => s
  .replace(new RegExp(`${L}VIST RESTAURANT${R}`, 'g'), 'Visit Restaurant')
  .replace(new RegExp(`${L}vist restaurant${R}`, 'g'), 'visit restaurant')
  .replace(new RegExp(`${L}vist (restro|restaurant)${R}`, 'gi'), 'Visit Restaurant')
  .replace(new RegExp(`${L}(VIST|Vist)${R}`, 'g'), 'Visit');

function collect(value, prefix, out) {
  if (typeof value === 'string') {
    const next = fixText(value);
    if (next !== value) out.push([prefix, value, next]);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => collect(v, `${prefix}.${i}`, out));
  } else if (value && Object.getPrototypeOf(value) === Object.prototype) {
    for (const [k, v] of Object.entries(value)) collect(v, prefix ? `${prefix}.${k}` : k, out);
  }
}

async function main() {
  try {
    await mongoose.connect(config.mongodbUri);
  } catch (err) {
    if (!/querySrv/.test(String(err?.message))) throw err;
    dns.setServers(['8.8.8.8', '1.1.1.1']);
    await mongoose.connect(config.mongodbUri);
  }
  const db = mongoose.connection.db;
  const changes = [];
  const summary = {};
  for (const { name, type } of await db.listCollections().toArray()) {
    if (type === 'view' || name.startsWith('system.') || name === 'food_users') continue;
    for await (const doc of db.collection(name).find({})) {
      const found = [];
      collect(doc, '', found);
      if (!found.length) continue;
      changes.push({ collection: name, _id: doc._id, fields: found });
      for (const [field, before, after] of found) {
        const key = `${name}.${field.replace(/\.\d+(?=\.|$)/g, '[]')}`;
        summary[key] ??= { count: 0, before: before.slice(0, 70), after: after.slice(0, 70) };
        summary[key].count += 1;
      }
    }
  }
  console.table(summary);
  console.log(`${changes.length} documents affected.`);
  if (!APPLY) {
    console.log('Dry run only. Re-run with --apply to update.');
    return;
  }

  const dir = path.join(__dirname, '..', 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `brand-name-before-fix-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify(changes, null, 2));
  console.log('Backup:', file);

  let updated = 0;
  for (const { collection, _id, fields } of changes) {
    // Match on the old values so a concurrent edit is never overwritten.
    const filter = { _id, ...Object.fromEntries(fields.map(([f, before]) => [f, before])) };
    const set = Object.fromEntries(fields.map(([f, , after]) => [f, after]));
    updated += (await db.collection(collection).updateOne(filter, { $set: set })).modifiedCount;
  }
  console.log(`Updated ${updated} of ${changes.length} documents.`);
}

main()
  .catch((err) => { console.error(err.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
