import dotenv from 'dotenv';
import connectDB from '../src/config/db.js';
import mongoose from 'mongoose';
import { fetchMandiPrices } from '../src/services/mandiService.js';

dotenv.config();

const TARGET_FILTERS = [
  { label: 'Indore (MP)', filters: { state: 'Madhya Pradesh', district: 'Indore' }, limit: 100 },
  { label: 'Madhya Pradesh', filters: { state: 'Madhya Pradesh' }, limit: 100 },
  { label: 'All India', filters: {}, limit: 100 },
];

async function run() {
  if (!process.env.MONGODB_URI) {
    console.log('[MandiSync] MONGODB_URI not set; skipping sync.');
    process.exit(0);
  }
  if (!process.env.MANDI_API_KEY && !process.env.CEDA_API_KEY) {
    console.log('[MandiSync] Neither MANDI_API_KEY nor CEDA_API_KEY is set; skipping sync.');
    process.exit(0);
  }

  await connectDB();

  let successes = 0;
  for (const target of TARGET_FILTERS) {
    try {
      const result = await fetchMandiPrices(target.filters, 1, target.limit, {
        forceRefresh: true,
        timeoutMs: 25000,
      });
      console.log(
        `[MandiSync] ${target.label}: ${result.count} records (source=${result.source}, stale=${Boolean(result.stale)})`
      );
      if (!result.stale && result.count > 0) successes += 1;
    } catch (err) {
      console.warn(`[MandiSync] ${target.label} failed: ${err?.message || err}`);
    }
  }

  await mongoose.disconnect();
  console.log(`[MandiSync] Completed (${successes}/${TARGET_FILTERS.length} fresh updates).`);
}

run().catch(async (err) => {
  console.error('[MandiSync] Fatal error:', err?.message || err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
