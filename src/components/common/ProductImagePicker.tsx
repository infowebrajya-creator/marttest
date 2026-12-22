import React, { useState } from 'react';
import { Upload, Link2, X, Loader2, Image as ImageIcon } from 'lucide-react';
import { processAndUploadProductImage } from '../../utils/imageUpload';

interface ProductImagePickerProps {
  value: string;
  onChange: (nextUrl: string) => void;
  productId?: string;
  label?: string;
  onError?: (message: string) => void;
}

export const ProductImagePicker: React.FC<ProductImagePickerProps> = ({
  value,
  onChange,
  productId,
  label = 'Product Image',
  onError,
}) => {
  const [mode, setMode] = useState<'url' | 'upload'>('upload');
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    try {
      const res = await processAndUploadProductImage(file, productId);
      onChange(res.url);
    } catch (err: any) {
      onError?.(err?.message || 'Failed to process image');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-xs font-bold text-[#172B4D]">
          {label}{' '}
          <span className="text-[#64748B] text-[11px] font-normal">(Optional — Upload or URL)</span>
        </label>

        <div className="inline-flex rounded-lg bg-[#F1F5F9] p-0.5 border border-[#E2E8F0]">
          <button
            type="button"
            onClick={() => setMode('upload')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
              mode === 'upload'
                ? 'bg-white text-[#2563EB] shadow-2xs'
                : 'text-[#64748B] hover:text-[#172B4D]'
            }`}
          >
            <Upload className="w-3 h-3" />
            Upload Photo
          </button>
          <button
            type="button"
            onClick={() => setMode('url')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
              mode === 'url'
                ? 'bg-white text-[#2563EB] shadow-2xs'
                : 'text-[#64748B] hover:text-[#172B4D]'
            }`}
          >
            <Link2 className="w-3 h-3" />
            Image URL
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        {mode === 'upload' ? (
          <label className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-dashed border-[#94A3B8] bg-[#F8FAFC] hover:bg-[#EFF6FF] hover:border-[#2563EB] text-xs font-semibold text-[#172B4D] cursor-pointer transition-colors">
            {uploading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
                <span>Processing &amp; uploading...</span>
              </>
            ) : (
              <>
                <Upload className="w-4 h-4 text-[#2563EB]" />
                <span>{value.trim() ? 'Change Photo (JPG, PNG, WebP)' : 'Upload Photo from Device / Camera'}</span>
              </>
            )}
            <input
              type="file"
              accept="image/*"
              disabled={uploading}
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        ) : (
          <input
            type="url"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="https://example.com/product.jpg"
            className="flex-1 px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
          />
        )}

        <div className="w-10 h-10 rounded-lg border border-[#D8E1EC] bg-white flex items-center justify-center overflow-hidden shrink-0">
          {value.trim() ? (
            <img src={value.trim()} alt="Preview" className="w-full h-full object-contain" />
          ) : (
            <ImageIcon className="w-4 h-4 text-[#94A3B8]" />
          )}
        </div>

        {value.trim() && (
          <button
            type="button"
            onClick={() => onChange('')}
            title="Remove photo"
            className="p-2 rounded-lg border border-[#D8E1EC] bg-white hover:bg-red-50 text-[#64748B] hover:text-red-600 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
