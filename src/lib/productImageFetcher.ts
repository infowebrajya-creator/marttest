export interface FetchedProductCandidate {
  name: string;
  brand?: string;
  quantity?: string;
  imageUrl: string;
  description?: string;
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

export async function autoFetchBestProductMatch(
  barcode: string,
  name: string,
  allowNameFallback = true
): Promise<FetchedProductCandidate | null> {
  if (barcode && barcode.trim().length >= 6) {
    const byBarcode = await fetchProductInfoByBarcode(barcode);
    if (byBarcode) return byBarcode;
  }
  if (allowNameFallback && name && name.trim().length >= 3) {
    const byName = await searchProductImagesByName(name);
    if (byName.length > 0) return byName[0];
  }
  return null;
}
