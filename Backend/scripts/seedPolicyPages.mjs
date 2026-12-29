/**
 * Seeds the legal / support CMS pages shown from the login screens and profile:
 *   USER     -> terms, privacy, refund, support
 *   DELIVERY -> terms, privacy, support
 *
 * Safe to re-run: a page is written only when it does not exist yet or its content is empty,
 * so anything an admin already wrote in "Pages & Social Media" is never overwritten.
 * Pass --force to overwrite the seeded keys anyway.
 *
 * Usage (from Backend/):  node scripts/seedPolicyPages.mjs [--force]
 * Uses MONGODB_URI from Backend/.env.
 */
import dns from 'node:dns';
dns.setServers(['8.8.8.8', '1.1.1.1']); // Atlas SRV lookups fail on some Windows resolvers

import mongoose from 'mongoose';
import { config } from '../src/config/env.js';
import { FoodPageContent } from '../src/modules/food/admin/models/pageContent.model.js';
import { FoodBusinessSettings } from '../src/modules/food/admin/models/businessSettings.model.js';

const FORCE = process.argv.includes('--force');
const UPDATED = 'December 2026';

function pages({ brand, email, phone, address }) {
  const contactLines = [
    email ? `<li><strong>Email:</strong> ${email}</li>` : '',
    phone ? `<li><strong>Phone:</strong> ${phone}</li>` : '',
    address ? `<li><strong>Address:</strong> ${address}</li>` : '',
  ].join('');
  const contactBlock = contactLines ? `<ul>${contactLines}</ul>` : '<p>You can reach us from the Help section of the app.</p>';

  return {
    USER: {
      terms: {
        title: 'Terms & Conditions',
        content: `
<p><em>Last updated: ${UPDATED}</em></p>
<p>Welcome to ${brand}. By creating an account or placing an order through our app or website, you agree to these Terms &amp; Conditions.</p>
<h3>1. Your account</h3>
<ul>
  <li>You sign in with your mobile number and a one-time password (OTP). Keep your phone and OTP private; you are responsible for activity on your account.</li>
  <li>The details you give us (name, phone, delivery address) must be accurate so that we can deliver your order.</li>
</ul>
<h3>2. Orders and pricing</h3>
<ul>
  <li>Menu prices, taxes, packaging, delivery and platform fees are shown before you place an order. The amount on the checkout screen is the amount you pay.</li>
  <li>Items depend on availability. If an item becomes unavailable we will inform you and adjust or refund the order.</li>
  <li>Coupons and offers have their own conditions and can be withdrawn at any time.</li>
</ul>
<h3>3. Payment</h3>
<ul>
  <li>You can pay with the methods shown at checkout, such as Cash on Delivery, online payment or wallet balance, when they are available.</li>
  <li>Online payments are processed securely by our payment partner. We do not store your card details.</li>
</ul>
<h3>4. Delivery</h3>
<ul>
  <li>Delivery times are estimates and can vary with traffic, weather and order volume.</li>
  <li>For your safety, the delivery partner may ask for the 4-digit delivery OTP shown in your app before handing over the order. Share it only when you receive your food.</li>
</ul>
<h3>5. Cancellations and refunds</h3>
<p>Cancellations and refunds are handled as described in our <strong>Refund Policy</strong>.</p>
<h3>6. Fair use</h3>
<p>Please do not misuse the platform, place fake orders, or abuse our staff or delivery partners. We may suspend accounts that do so.</p>
<h3>7. Changes</h3>
<p>We may update these terms from time to time. Continuing to use ${brand} after an update means you accept the updated terms.</p>
<h3>8. Contact</h3>
${contactBlock}`.trim(),
      },
      privacy: {
        title: 'Privacy Policy',
        content: `
<p><em>Last updated: ${UPDATED}</em></p>
<p>${brand} respects your privacy. This policy explains what information we collect and how we use it.</p>
<h3>Information we collect</h3>
<ul>
  <li><strong>Account details:</strong> your name, mobile number and, if you provide them, email, date of birth and anniversary.</li>
  <li><strong>Order details:</strong> items ordered, delivery addresses, payment method and order history.</li>
  <li><strong>Location:</strong> with your permission, your device location to suggest your address and show delivery availability.</li>
  <li><strong>Device data:</strong> app version and a notification token so we can send order updates.</li>
</ul>
<h3>How we use it</h3>
<ul>
  <li>To create your account, process and deliver your orders, and send order updates.</li>
  <li>To share the delivery address and your contact number with the assigned delivery partner for that order only.</li>
  <li>To provide customer support, prevent fraud and improve our service.</li>
  <li>To send offers, only where you have allowed notifications.</li>
</ul>
<h3>Payments</h3>
<p>Online payments are handled by our payment partner. ${brand} does not store your card or UPI credentials.</p>
<h3>Sharing</h3>
<p>We do not sell your personal data. We share it only with service providers who help us run the platform (payments, SMS, maps, hosting), or when required by law.</p>
<h3>Your choices</h3>
<ul>
  <li>You can update your profile in the app at any time.</li>
  <li>You can turn off location and notification permissions in your device settings.</li>
  <li>You can ask us to delete your account by contacting support.</li>
</ul>
<h3>Contact</h3>
${contactBlock}`.trim(),
      },
      refund: {
        title: 'Refund Policy',
        content: `
<p><em>Last updated: ${UPDATED}</em></p>
<h3>Cancelling an order</h3>
<ul>
  <li>You can cancel an order from the app until the restaurant starts preparing it.</li>
  <li>Once food preparation has started, the order usually cannot be cancelled because freshly cooked food cannot be resold.</li>
  <li>If the restaurant or ${brand} cancels your order, you will receive a full refund.</li>
</ul>
<h3>When you get a refund</h3>
<ul>
  <li>Orders cancelled before preparation, or cancelled by the restaurant or ${brand}.</li>
  <li>Missing, wrong or damaged items, when reported through Help within 24 hours of delivery, with photos where possible.</li>
  <li>Payment deducted but order not placed due to a technical failure.</li>
</ul>
<h3>How refunds are paid</h3>
<ul>
  <li><strong>Online payments:</strong> refunded to the original payment method, usually within 5–7 working days depending on your bank.</li>
  <li><strong>Wallet payments:</strong> credited back to your ${brand} wallet.</li>
  <li><strong>Cash on Delivery:</strong> eligible refunds are credited to your ${brand} wallet.</li>
</ul>
<h3>Need help?</h3>
<p>Open the order in the app and tap Help, or contact us:</p>
${contactBlock}`.trim(),
      },
      support: {
        title: 'Help & Support',
        content: `
<p>We are here to help with your orders, payments and account.</p>
<h3>Order help</h3>
<ul>
  <li>For a live or recent order, open <strong>My Orders</strong>, select the order and tap <strong>Help</strong>. This is the fastest way to reach us.</li>
  <li>To track your rider, open the order while it is out for delivery.</li>
</ul>
<h3>Common questions</h3>
<ul>
  <li><strong>I did not receive an OTP:</strong> check the number entered, wait a minute and tap Resend. OTP messages can take a little time on some networks.</li>
  <li><strong>Payment deducted but no order:</strong> the amount is refunded automatically to your payment method within 5–7 working days.</li>
  <li><strong>Missing or wrong item:</strong> report it from the order's Help page within 24 hours.</li>
</ul>
<h3>Contact us</h3>
${contactBlock}`.trim(),
      },
    },
    DELIVERY: {
      terms: {
        title: 'Delivery Partner Terms',
        content: `
<p><em>Last updated: ${UPDATED}</em></p>
<p>These terms apply to delivery partners ("you") who deliver orders for ${brand}.</p>
<h3>1. Joining</h3>
<ul>
  <li>You must submit genuine documents (profile photo, Aadhaar, PAN, driving licence) and vehicle details. Your account is activated only after ${brand} verifies and approves them.</li>
  <li>You must hold a valid driving licence and follow all traffic laws.</li>
</ul>
<h3>2. Taking orders</h3>
<ul>
  <li>Orders are assigned to you by the ${brand} team. Accept or reject an assigned order promptly so it can be reassigned if needed.</li>
  <li>Go online only when you are available to deliver.</li>
</ul>
<h3>3. Pickup and handover</h3>
<ul>
  <li>Mark "Reached pickup" and "Picked up" in the app at the right time and keep food sealed and upright.</li>
  <li>At the customer's location, ask for the 4-digit delivery OTP and enter it in the app before handing over the order.</li>
</ul>
<h3>4. Cash on Delivery</h3>
<ul>
  <li>Cash collected from customers belongs to ${brand} and must be deposited through the app's Pocket section within the time shown.</li>
  <li>New orders can be paused when your cash in hand crosses the allowed cash limit.</li>
</ul>
<h3>5. Earnings and payouts</h3>
<ul>
  <li>Your earnings for each completed delivery, bonuses and incentives are shown in the Pocket section.</li>
  <li>You can request a withdrawal to your registered bank account or UPI once you meet the minimum amount.</li>
</ul>
<h3>6. Conduct</h3>
<p>Be polite to customers and restaurant staff, do not tamper with orders, and do not share customer details. ${brand} may suspend or deactivate accounts for fraud, misconduct or repeated complaints.</p>
<h3>7. Contact</h3>
${contactBlock}`.trim(),
      },
      privacy: {
        title: 'Delivery Partner Privacy Policy',
        content: `
<p><em>Last updated: ${UPDATED}</em></p>
<h3>What we collect</h3>
<ul>
  <li>Your name, phone number, email, address, date of birth and profile photo.</li>
  <li>Identity and vehicle documents you upload for verification.</li>
  <li>Bank or UPI details to pay your earnings.</li>
  <li>Your live location while you are online or on a delivery.</li>
</ul>
<h3>How we use it</h3>
<ul>
  <li>To verify your identity and approve your account.</li>
  <li>To assign orders, show your live location to the customer during their delivery, and calculate distance-based earnings.</li>
  <li>To pay your earnings and keep records of cash collected and deposited.</li>
</ul>
<h3>Sharing</h3>
<p>Customers see your name, photo, vehicle and live location only for an order you are delivering. We do not sell your data. Documents are visible only to the ${brand} verification team.</p>
<h3>Your choices</h3>
<p>You can update your profile and bank details in the app, and ask us to deactivate your account through support.</p>
<h3>Contact</h3>
${contactBlock}`.trim(),
      },
      support: {
        title: 'Delivery Partner Support',
        content: `
<p>Need help while delivering? Here is how to reach the ${brand} team.</p>
<h3>During a delivery</h3>
<ul>
  <li>Use the call button on the order to contact the customer or restaurant.</li>
  <li>If you cannot complete a delivery (accident, vehicle breakdown, customer unreachable), contact us right away so we can reassign the order.</li>
</ul>
<h3>Account and payments</h3>
<ul>
  <li>Raise a ticket from <strong>Help → Support Tickets</strong> for earnings, cash deposit, withdrawal or document issues.</li>
  <li>Check <strong>Pocket</strong> for your earnings, cash in hand and payout status.</li>
</ul>
<h3>Contact us</h3>
${contactBlock}`.trim(),
      },
    },
  };
}

async function main() {
  if (!config.mongodbUri) throw new Error('MONGODB_URI is not set in Backend/.env');
  await mongoose.connect(config.mongodbUri);
  console.log('Connected to MongoDB');

  const settings = await FoodBusinessSettings.findOne({}).lean();
  const brand = settings?.companyName || 'Visit Restaurant';
  const email = settings?.email || '';
  const num = settings?.phone?.number ? String(settings.phone.number).trim() : '';
  const phone = num ? `${settings?.phone?.countryCode || '+91'} ${num}` : '';
  const address = settings?.address || '';
  console.log(`Using business contact -> brand: ${brand}, email: ${email || '(none)'}, phone: ${phone || '(none)'}`);

  const data = pages({ brand, email, phone, address });
  let written = 0;
  let kept = 0;

  for (const [module, byKey] of Object.entries(data)) {
    for (const [key, page] of Object.entries(byKey)) {
      const existing = await FoodPageContent.findOne({ key, module }).lean();
      const hasContent = Boolean(String(existing?.legal?.content || '').trim());
      if (hasContent && !FORCE) {
        console.log(`  keep   ${module.padEnd(8)} ${key.padEnd(8)} (admin content already present)`);
        kept++;
        continue;
      }
      await FoodPageContent.findOneAndUpdate(
        { key, module },
        {
          $set: {
            key,
            module,
            legal: { title: page.title, content: page.content, email, mobile: phone },
            updatedByRole: 'ADMIN',
          },
        },
        { upsert: true, new: true }
      );
      console.log(`  seeded ${module.padEnd(8)} ${key.padEnd(8)} "${page.title}"`);
      written++;
    }
  }

  console.log(`Done: ${written} page(s) seeded, ${kept} kept as-is.`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('Seed failed:', err.message);
  try { await mongoose.disconnect(); } catch { /* ignore */ }
  process.exit(1);
});
