/**
 * Bulk Product Photo & Description Fetcher (CLI)
 * Usage:
 *   VITE_SUPABASE_URL="https://..." VITE_SUPABASE_ANON_KEY="..." npx tsx scripts/bulkFetchProductImages.ts
 */
import { createClient } from '@supabase/supabase-js';
import { autoFetchBestProductMatch } from '../src/lib/productImageFetcher';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || '';
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY || '';

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Please pass VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY environment variables.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

async function main() {
  console.log('Loading products missing image_url from Supabase...');
  const { data: products, error } = await supabase
    .from('products')
    .select('id, sku, barcode, name, description, image_url')
    .eq('is_active', true)
    .is('image_url', null)
    .limit(5000);

  if (error) {
    console.error('Failed to query products:', error.message);
    process.exit(1);
  }

  const targets = products || [];
  console.log(`Found ${targets.length} products without photos. Starting concurrent fetch (4 workers)...`);

  let cursor = 0;
  let done = 0;
  let matched = 0;

  const worker = async () => {
    while (cursor < targets.length) {
      const idx = cursor++;
      const p = targets[idx];
      try {
        const hit = await autoFetchBestProductMatch(p.barcode || '', p.name || '', true);
        if (hit?.imageUrl) {
          await supabase
            .from('products')
            .update({
              image_url: hit.imageUrl,
              description: p.description || hit.description || null,
              updated_at: new Date().toISOString()
            })
            .eq('id', p.id);
          matched++;
        }
      } catch {
        // Skip item on transient network error
      }
      done++;
      if (done % 25 === 0 || done === targets.length) {
        console.log(`Progress: ${done}/${targets.length} processed | ${matched} matched`);
      }
    }
  };

  await Promise.all([worker(), worker(), worker(), worker()]);
  console.log(`Done! Matched and updated ${matched} out of ${targets.length} products.`);
}

void main();
