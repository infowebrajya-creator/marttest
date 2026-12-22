import { getSupabaseClient } from '../lib/supabase';

/**
 * Resize and compress an image file client-side via canvas (max 800px),
 * upload to Supabase Storage ('product-images' bucket) when available,
 * and fall back cleanly to a compressed Data URL if Storage isn't configured.
 */
export async function processAndUploadProductImage(
  file: File,
  productId?: string
): Promise<{ url: string; source: 'supabase' | 'inline' }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file (JPG, PNG, or WebP).');
  }

  const { blob, dataUrl } = await compressImageFile(file, 800, 0.82);

  try {
    const client = getSupabaseClient();
    if (client) {
      const safeId = (productId || `prod_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '');
      const filePath = `products/${safeId}_${Date.now()}.jpg`;
      const { error } = await client.storage
        .from('product-images')
        .upload(filePath, blob, {
          contentType: 'image/jpeg',
          upsert: true,
        });

      if (!error) {
        const { data } = client.storage.from('product-images').getPublicUrl(filePath);
        if (data?.publicUrl) {
          return { url: data.publicUrl, source: 'supabase' };
        }
      }
    }
  } catch {
    // Fall back to compressed inline Data URL below
  }

  return { url: dataUrl, source: 'inline' };
}

function compressImageFile(
  file: File,
  maxDim: number,
  quality: number
): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas is unavailable in this browser.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Failed to compress image.'));
              return;
            }
            resolve({ blob, dataUrl });
          },
          'image/jpeg',
          quality
        );
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
