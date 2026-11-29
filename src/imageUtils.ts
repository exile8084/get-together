// 브라우저 표시용 최적화 썸네일 생성 유틸리티
// 원본 파일은 전혀 수정하지 않고, Canvas로 축소한 JPEG 썸네일만 별도로 만든다.

export interface OptimizedThumbResult {
  thumbBlob: Blob | null;
  /** 원본 이미지의 가로 픽셀 (디코딩 실패 시 0) */
  width: number;
  /** 원본 이미지의 세로 픽셀 (디코딩 실패 시 0) */
  height: number;
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

const EMPTY_RESULT: OptimizedThumbResult = { thumbBlob: null, width: 0, height: 0 };

async function decodeWithImageBitmap(file: File): Promise<DecodedImage | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    // EXIF 회전 정보를 반영하도록 imageOrientation: 'from-image' 지정
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      bitmap = await createImageBitmap(file);
    }
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close(),
    };
  } catch {
    return null;
  }
}

function decodeWithImageElement(file: File): Promise<DecodedImage | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth === 0 || img.naturalHeight === 0) {
        URL.revokeObjectURL(url);
        resolve(null);
        return;
      }
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        release: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
    } catch {
      resolve(null);
    }
  });
}

/**
 * 프로필 사진용 이미지를 만든다.
 * 중앙을 정사각형으로 잘라 최대 `maxSize` x `maxSize` JPEG로 변환하며, 실패하면 원본 파일을 그대로 반환한다.
 */
export async function createAvatarBlob(file: File, maxSize = 400, quality = 0.85): Promise<Blob> {
  let decoded: DecodedImage | null = null;
  try {
    decoded = (await decodeWithImageBitmap(file)) ?? (await decodeWithImageElement(file));
    if (!decoded) return file;

    const side = Math.min(decoded.width, decoded.height);
    const sx = Math.round((decoded.width - side) / 2);
    const sy = Math.round((decoded.height - side) / 2);
    const target = Math.max(1, Math.min(maxSize, side));

    const canvas = document.createElement('canvas');
    canvas.width = target;
    canvas.height = target;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, target, target);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.source, sx, sy, side, side, 0, 0, target, target);

    const blob = await canvasToBlob(canvas, quality);
    canvas.width = 0;
    canvas.height = 0;
    return blob ?? file;
  } catch {
    return file;
  } finally {
    decoded?.release();
  }
}

/**
 * 표시용 최적화 JPEG 썸네일을 생성한다.
 * HEIC 등 브라우저가 디코딩하지 못하는 포맷이면 에러 없이 `{ thumbBlob: null, width: 0, height: 0 }`을 반환한다.
 */
export async function createOptimizedThumb(
  file: File,
  maxDimension = 1200,
  quality = 0.82,
): Promise<OptimizedThumbResult> {
  let decoded: DecodedImage | null = null;
  try {
    decoded = (await decodeWithImageBitmap(file)) ?? (await decodeWithImageElement(file));
    if (!decoded) return EMPTY_RESULT;

    const { width, height } = decoded;
    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { thumbBlob: null, width, height };

    // JPEG는 투명도를 지원하지 않으므로 흰 배경을 먼저 채운다 (PNG/GIF 투명 영역 대비)
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.source, 0, 0, targetW, targetH);

    const thumbBlob = await canvasToBlob(canvas, quality);
    canvas.width = 0;
    canvas.height = 0;
    return { thumbBlob, width, height };
  } catch {
    return EMPTY_RESULT;
  } finally {
    decoded?.release();
  }
}
