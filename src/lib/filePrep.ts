import type { StagedFile } from '../types';

const MAX_IMAGE_DIM = 1600;
const JPEG_QUALITY = 0.82;
const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function compressImageFile(file: File): Promise<StagedFile> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > MAX_IMAGE_DIM || height > MAX_IMAGE_DIM) {
          const scale = MAX_IMAGE_DIM / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        const base64 = dataUrl.split(',')[1] || '';
        const sizeKb = Math.max(1, Math.round((base64.length * 3) / 4 / 1024));
        URL.revokeObjectURL(objectUrl);

        resolve({
          id: makeId(),
          name: file.name || 'receipt.jpg',
          mimeType: 'image/jpeg',
          base64,
          previewUrl: dataUrl,
          sizeKb,
          isPdf: false,
        });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err instanceof Error ? err : new Error('Failed to compress image'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Unsupported or corrupted image: ${file.name}`));
    };
    img.src = objectUrl;
  });
}

export async function prepareBillFiles(fileList: FileList | File[]): Promise<StagedFile[]> {
  const files = Array.from(fileList);
  const results: StagedFile[] = [];

  for (const file of files) {
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      if (file.size > MAX_PDF_BYTES) {
        throw new Error(`${file.name} exceeds the 10 MB PDF limit.`);
      }
      const dataUrl = await readFileAsDataUrl(file);
      const base64 = dataUrl.split(',')[1] || '';
      results.push({
        id: makeId(),
        name: file.name,
        mimeType: 'application/pdf',
        base64,
        previewUrl: null,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
        isPdf: true,
      });
    } else if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
      results.push(await compressImageFile(file));
    } else {
      throw new Error(`Unsupported file type: ${file.name}. Please select images or PDFs.`);
    }
  }

  return results;
}
