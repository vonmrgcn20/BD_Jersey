export interface CompressOptions {
  maxDimension: number;
  maxDataUrlChars: number;
  initialQuality?: number;
  format?: 'image/jpeg' | 'image/png';
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => resolve(img);
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export async function compressImageFile(
  file: File,
  opts: CompressOptions
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload an image file (JPG, PNG, or WebP).');
  }
  const img = await loadImage(file);

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  const maxDim = opts.maxDimension;

  if (width > maxDim || height > maxDim) {
    const scale = maxDim / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image processing is not supported in this browser.');

  // Fill white background so transparent PNG receipts/QRs stay legible in JPEG
  const encode = (w: number, h: number, format: 'image/jpeg' | 'image/png', quality: number) => {
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL(format, quality);
  };

  if (opts.format === 'image/png') {
    const png = encode(width, height, 'image/png', 1);
    if (png.length <= opts.maxDataUrlChars) return png;
  }

  let quality = opts.initialQuality ?? 0.78;
  let out = encode(width, height, 'image/jpeg', quality);

  let attempts = 0;
  while (out.length > opts.maxDataUrlChars && attempts < 6) {
    attempts += 1;
    if (quality > 0.45) {
      quality = Math.max(0.4, quality - 0.12);
    } else {
      width = Math.max(320, Math.round(width * 0.8));
      height = Math.max(320, Math.round(height * 0.8));
    }
    out = encode(width, height, 'image/jpeg', quality);
  }

  if (out.length > opts.maxDataUrlChars) {
    throw new Error('Image is still too large after compression. Please try a smaller screenshot.');
  }

  return out;
}

export function extractImageFromClipboardData(
  data: DataTransfer | null | undefined
): File | null {
  if (!data) return null;

  if (data.items) {
    for (let i = 0; i < data.items.length; i += 1) {
      const item = data.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) return file;
      }
    }
  }

  if (data.files) {
    for (let i = 0; i < data.files.length; i += 1) {
      const file = data.files[i];
      if (file.type.startsWith('image/')) return file;
    }
  }

  return null;
}

export async function readImageFromClipboardApi(): Promise<File> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.read !== 'function'
  ) {
    throw new Error(
      'Direct clipboard button is not supported here. Please press Ctrl+V (or Cmd+V) to paste your image.'
    );
  }

  let items: ClipboardItems;
  try {
    items = await navigator.clipboard.read();
  } catch {
    throw new Error(
      'Clipboard access was blocked. Copy your screenshot and press Ctrl+V (or Cmd+V) to paste it.'
    );
  }

  for (const item of items) {
    const imgType = item.types.find((t) => t.startsWith('image/'));
    if (imgType) {
      const blob = await item.getType(imgType);
      const ext = imgType.split('/')[1] || 'png';
      return new File([blob], `pasted-receipt.${ext}`, { type: imgType });
    }
  }

  throw new Error(
    'No image found in your clipboard. Copy a screenshot first, then try pasting again.'
  );
}

