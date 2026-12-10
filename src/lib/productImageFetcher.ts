import { getSupabaseClient } from './supabase';

export interface FetchedProductCandidate {
  name: string;
  brand?: string;
  quantity?: string;
  imageUrl: string;
  description?: string;
}

export interface AutoFetchOptions {
  sku?: string;
  serperApiKey?: string;
  mirrorToStorage?: boolean;
}

export function cleanProductNameForSearch(rawName: string): string {
  return (rawName || '')
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\b\d+(\.\d+)?\s*(gm|g|kg|ml|l|ltr|pcs|pc|pack|pkt|tab|caps)\b/gi, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchProductInfoByBarcode(barcode: string): Promise<FetchedProductCandidate | null> {
  const clean = (barcode || '').trim().replace(/\s+/g, '');
  if (!clean || clean.length < 6) return null;

  const endpoints = [
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json`,
    `https://world.openbeautyfacts.org/api/v2/product/${encodeURIComponent(clean)}.json`,
    `https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(clean)}.json`
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const json = await res.json();
      if (json?.status !== 1 || !json?.product) continue;
      const p = json.product;
      const img = p.image_front_url || p.image_url || p.image_front_small_url;
      if (!img) continue;
      const descParts = [p.brands, p.quantity, p.generic_name || p.ingredients_text]
        .filter((x) => typeof x === 'string' && x.trim())
        .map((x) => String(x).trim());
      return {
        name: p.product_name || p.product_name_en || clean,
        brand: p.brands || undefined,
        quantity: p.quantity || undefined,
        imageUrl: img,
        description: descParts.length > 0 ? descParts.join(' • ').slice(0, 280) : undefined
      };
    } catch {
      // Try next endpoint
    }
  }
  return null;
}

export async function searchProductImagesByName(query: string): Promise<FetchedProductCandidate[]> {
  const clean = cleanProductNameForSearch(query) || (query || '').trim();
  if (!clean || clean.length < 3) return [];

  try {
    const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
      clean
    )}&search_simple=1&action=process&json=1&page_size=6&fields=product_name,brands,quantity,image_front_url,image_url,generic_name`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const json = await res.json();
    const list = Array.isArray(json?.products) ? json.products : [];
    const results: FetchedProductCandidate[] = [];
    for (const p of list) {
      const img = p.image_front_url || p.image_url;
      if (!img) continue;
      const descParts = [p.brands, p.quantity, p.generic_name]
        .filter((x) => typeof x === 'string' && x.trim())
        .map((x) => String(x).trim());
      results.push({
        name: p.product_name || clean,
        brand: p.brands || undefined,
        quantity: p.quantity || undefined,
        imageUrl: img,
        description: descParts.length > 0 ? descParts.join(' • ').slice(0, 280) : undefined
      });
    }
    return results;
  } catch {
    return [];
  }
}

export async function searchImageViaSerper(
  query: string,
  serperApiKey: string
): Promise<string | null> {
  const key = serperApiKey.trim();
  if (!key || !query.trim()) return null;
  try {
    const res = await fetch('https://google.serper.dev/images', {
      method: 'POST',
      headers: {
        'X-API-KEY': key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ q: query.trim(), gl: 'in', num: 5 }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const imgs = Array.isArray(data?.images) ? data.images : [];
    const firstHttps = imgs.find((i: any) => typeof i?.imageUrl === 'string' && i.imageUrl.startsWith('https://'));
    return firstHttps?.imageUrl || null;
  } catch {
    return null;
  }
}

/**
 * Tries to mirror an external image URL into Supabase Storage (`product-images` bucket)
 * using the `product-image-sync` Edge Function first (zero CORS), then best-effort browser upload.
 */
export async function mirrorImageToSupabaseStorage(
  sourceImageUrl: string,
  sku: string
): Promise<string> {
  if (!sourceImageUrl || !sourceImageUrl.startsWith('https://')) return sourceImageUrl;
  // Already hosted on our Supabase Storage
  if (sourceImageUrl.includes('/storage/v1/object/public/product-images/')) {
    return sourceImageUrl;
  }

  const client = getSupabaseClient();
  if (!client) return sourceImageUrl;

  try {
    const { data, error } = await client.functions.invoke('product-image-sync', {
      body: { sku, sourceImageUrl, mirrorToStorage: true },
    });
    if (!error && data?.imageUrl) {
      return data.imageUrl;
    }
  } catch {
    // Edge function not deployed yet; try best-effort client-side upload if CORS permits
  }

  try {
    const res = await fetch(sourceImageUrl);
    if (!res.ok) return sourceImageUrl;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/') || blob.size < 800 || blob.size > 5_000_000) {
      return sourceImageUrl;
    }
    const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
    const safeSku = (sku || `prod_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    const path = `${safeSku}.${ext}`;
    const { error } = await client.storage.from('product-images').upload(path, blob, {
      contentType: blob.type,
      upsert: true,
    });
    if (error) return sourceImageUrl;
    const { data: pub } = client.storage.from('product-images').getPublicUrl(path);
    return pub?.publicUrl || sourceImageUrl;
  } catch {
    return sourceImageUrl;
  }
}

export async function autoFetchBestProductMatch(
  barcode: string,
  name: string,
  allowNameFallback = true,
  options?: AutoFetchOptions
): Promise<FetchedProductCandidate | null> {
  const sku = options?.sku || barcode || name;
  const mirror = options?.mirrorToStorage !== false;
  let matched: FetchedProductCandidate | null = null;

  if (barcode && barcode.trim().length >= 6) {
    matched = await fetchProductInfoByBarcode(barcode);
  }

  // Try server-side Edge Function (supports Serper / Google CSE secrets + auto-mirroring)
  if (!matched && allowNameFallback) {
    const client = getSupabaseClient();
    if (client) {
      try {
        const { data, error } = await client.functions.invoke('product-image-sync', {
          body: {
            sku,
            name,
            barcode,
            serperApiKey: options?.serperApiKey?.trim() || undefined,
            mirrorToStorage: mirror,
          },
        });
        if (!error && data?.imageUrl) {
          return {
            name: name || barcode,
            imageUrl: data.imageUrl,
          };
        }
      } catch {
        // Edge Function not deployed yet; continue to client fallbacks
      }
    }
  }

  // Client-side Serper.dev image search (when user supplies a Serper API key directly)
  if (!matched && allowNameFallback && options?.serperApiKey?.trim()) {
    const clean = cleanProductNameForSearch(name) || name.trim();
    const q = barcode && barcode.trim().length >= 8 ? `${barcode.trim()} ${clean}` : `${clean} India product`;
    const serperUrl = await searchImageViaSerper(q, options.serperApiKey);
    if (serperUrl) {
      matched = { name: name || barcode, imageUrl: serperUrl };
    }
  }

  // Free OpenFoodFacts name search fallback
  if (!matched && allowNameFallback && name && name.trim().length >= 3) {
    const byName = await searchProductImagesByName(name);
    if (byName.length > 0) matched = byName[0];
  }

  if (matched && mirror) {
    matched = {
      ...matched,
      imageUrl: await mirrorImageToSupabaseStorage(matched.imageUrl, sku),
    };
  }

  return matched;
}
