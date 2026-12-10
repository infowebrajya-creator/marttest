// Supabase Edge Function: Product Image Search + Mirror to Supabase Storage
// Deploy: supabase functions deploy product-image-sync
// Secrets (optional): supabase secrets set SERPER_API_KEY=... GOOGLE_CSE_KEY=... GOOGLE_CSE_CX=...

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function cleanQuery(rawName: string, barcode?: string): string {
  const cleanedName = (rawName || '')
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/[^a-zA-Z0-9.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanCode = (barcode || '').trim();
  if (cleanCode.length >= 8 && /^\d+$/.test(cleanCode)) {
    return `${cleanCode} ${cleanedName} product`.trim();
  }
  return `${cleanedName} India product`.trim();
}

async function searchSerperImages(query: string, apiKey: string): Promise<string[]> {
  const res = await fetch('https://google.serper.dev/images', {
    method: 'POST',
    headers: {
      'X-API-KEY': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ q: query, gl: 'in', num: 6 }),
  });
  if (!res.ok) return [];
  const data = await res.json();
  const imgs = Array.isArray(data?.images) ? data.images : [];
  return imgs
    .map((i: any) => String(i?.imageUrl || ''))
    .filter((u: string) => u.startsWith('https://'));
}

async function searchGoogleCseImages(query: string, apiKey: string, cx: string): Promise<string[]> {
  const url = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(apiKey)}&cx=${encodeURIComponent(cx)}&q=${encodeURIComponent(query)}&searchType=image&num=5&safe=active`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json();
  const items = Array.isArray(data?.items) ? data.items : [];
  return items
    .map((i: any) => String(i?.link || ''))
    .filter((u: string) => u.startsWith('https://'));
}

async function mirrorImageToSupabase(
  imageUrl: string,
  sku: string
): Promise<string | null> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) return null;

  try {
    const imgRes = await fetch(imageUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; MartERP/1.0)',
        Accept: 'image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
      },
    });
    if (!imgRes.ok) return null;
    const contentType = imgRes.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) return null;

    const bytes = new Uint8Array(await imgRes.arrayBuffer());
    if (bytes.byteLength < 800 || bytes.byteLength > 5_000_000) return null;

    const ext = contentType.includes('png')
      ? 'png'
      : contentType.includes('webp')
        ? 'webp'
        : 'jpg';
    const safeSku = (sku || `prod_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    const objectPath = `${safeSku}.${ext}`;

    const admin = createClient(supabaseUrl, serviceKey);
    const { error } = await admin.storage.from('product-images').upload(objectPath, bytes, {
      contentType,
      upsert: true,
    });
    if (error) return null;

    const { data: pub } = admin.storage.from('product-images').getPublicUrl(objectPath);
    return pub?.publicUrl || null;
  } catch {
    return null;
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const sku = String(body.sku || body.productId || 'item');
    const name = String(body.name || '');
    const barcode = String(body.barcode || '');
    const mirror = body.mirrorToStorage !== false;
    const directSourceUrl = typeof body.sourceImageUrl === 'string' ? body.sourceImageUrl.trim() : '';

    // Mode 1: Just mirror an already-known URL to Supabase Storage
    if (directSourceUrl.startsWith('https://')) {
      const mirrored = await mirrorImageToSupabase(directSourceUrl, sku);
      return new Response(
        JSON.stringify({ imageUrl: mirrored || directSourceUrl, mirrored: Boolean(mirrored) }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const query = cleanQuery(name, barcode);
    const serperKey = Deno.env.get('SERPER_API_KEY') || String(body.serperApiKey || '').trim();
    const googleKey = Deno.env.get('GOOGLE_CSE_KEY') || String(body.googleApiKey || '').trim();
    const googleCx = Deno.env.get('GOOGLE_CSE_CX') || String(body.googleCx || '').trim();

    let candidates: string[] = [];
    if (serperKey) {
      candidates = await searchSerperImages(query, serperKey);
    } else if (googleKey && googleCx) {
      candidates = await searchGoogleCseImages(query, googleKey, googleCx);
    }

    if (candidates.length === 0) {
      return new Response(JSON.stringify({ imageUrl: null, mirrored: false }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (mirror) {
      for (const candidateUrl of candidates.slice(0, 3)) {
        const storedUrl = await mirrorImageToSupabase(candidateUrl, sku);
        if (storedUrl) {
          return new Response(
            JSON.stringify({ imageUrl: storedUrl, sourceUrl: candidateUrl, mirrored: true }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
      }
    }

    return new Response(
      JSON.stringify({ imageUrl: candidates[0], mirrored: false }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || 'Image sync error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
