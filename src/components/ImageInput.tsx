'use client';

import { useRef, useState } from 'react';

/**
 * File input for pictures that shrinks big phone photos/screenshots in the browser before upload
 * (so a 5 MB photo becomes ~100 KB). PNGs stay PNG (keeps transparent logos); others become JPEG.
 */
export default function ImageInput({
  name,
  id,
  required,
  maxSide = 1200,
  className = '',
}: {
  name: string;
  id?: string;
  required?: boolean;
  /** Longest side in pixels after shrinking */
  maxSide?: number;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [note, setNote] = useState('');

  const onChange = async () => {
    const input = ref.current;
    const file = input?.files?.[0];
    if (!input || !file) return;
    setPreview(URL.createObjectURL(file));
    setNote('');
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const small = scale === 1 && file.size < 400 * 1024 && /^image\/(png|jpeg|webp)$/.test(file.type);
      if (small) {
        bitmap.close?.();
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close?.();
      const png = file.type === 'image/png';
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, png ? 'image/png' : 'image/jpeg', 0.85));
      if (!blob) return;
      const out = new File([blob], file.name.replace(/\.[^.]+$/, '') + (png ? '.png' : '.jpg'), { type: blob.type });
      const dt = new DataTransfer();
      dt.items.add(out);
      input.files = dt.files;
      setNote(`Shrunk from ${(file.size / 1024 / 1024).toFixed(1)} MB to ${Math.max(1, Math.round(out.size / 1024))} KB`);
    } catch {
      // Older browser: upload the original; the server still checks the size
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="" className="h-10 w-10 rounded-lg border border-line object-cover" />
      )}
      <input
        ref={ref}
        id={id}
        name={name}
        type="file"
        required={required}
        accept="image/*"
        onChange={onChange}
        className={className || 'max-w-[220px] text-xs text-muted file:mr-2 file:rounded-lg file:border-0 file:bg-line file:px-3 file:py-1.5 file:text-soft'}
      />
      {note && <span className="w-full text-xs text-success">{note}</span>}
    </div>
  );
}
