import { useEffect, useRef, useState } from "react";
import type { Original } from "./document.js";

export interface WorkspaceImage {
  url: string;
  orientation?: "from-image" | "none";
  /** Одинаковое непустое значение означает одинаковые байты оригинала. */
  fingerprint?: string;
}

export interface ImageRequest {
  original: Original;
  source: WorkspaceImage;
}

function withoutPngOrientation(data: ArrayBuffer): BlobPart[] {
  const view = new DataView(data);
  const parts: BlobPart[] = [];
  let start = 0;
  for (let offset = 8; offset + 12 <= data.byteLength;) {
    const end = offset + 12 + view.getUint32(offset);
    if (end > data.byteLength) break;
    if (view.getUint32(offset + 4) === 0x65584966) {
      // eXIf
      parts.push(new Uint8Array(data, start, offset - start));
      start = end;
    }
    offset = end;
  }
  parts.push(new Uint8Array(data, start));
  return parts;
}

function withoutWebPOrientation(data: ArrayBuffer): BlobPart[] {
  const view = new DataView(data);
  const parts: Uint8Array<ArrayBuffer>[] = [new Uint8Array(data, 0, 12)];
  const size = Math.min(view.getUint32(4, true) + 8, data.byteLength);
  let flagsOffset: number | undefined;
  let kept = 12;
  for (let offset = 12; offset + 8 <= size;) {
    const length = view.getUint32(offset + 4, true);
    const end = offset + 8 + length + (length % 2);
    if (end > size) break;
    const type = view.getUint32(offset);
    if (type !== 0x45584946) {
      // EXIF
      parts.push(new Uint8Array(data, offset, end - offset));
      kept += end - offset;
      if (type === 0x56503858 && length >= 10) flagsOffset = offset + 8; // VP8X
    }
    offset = end;
  }
  // Длина RIFF и бит наличия EXIF должны описывать временную копию.
  view.setUint32(4, kept - 8, true);
  if (flagsOffset !== undefined) view.setUint8(flagsOffset, view.getUint8(flagsOffset) & ~0x08);
  return parts;
}

/** Декодирует пиксели в той же ориентации, в которой документ хранит координаты. */
export async function decodeSheetImage({ original, source }: ImageRequest): Promise<HTMLImageElement> {
  const image = new Image();
  let temporary: string | undefined;
  if (source.orientation === "none") {
    // CSS image-orientation влияет на img, но Canvas может применить eXIf даже
    // при imageOrientation: "none". Убираем EXIF только из адреса для декодирования.
    const response = await fetch(source.url);
    if (!response.ok) throw new Error("Изображение недоступно");
    const data = await response.arrayBuffer();
    const view = new DataView(data);
    if (view.byteLength >= 8 && view.getUint32(0) === 0x89504e47) {
      temporary = URL.createObjectURL(new Blob(withoutPngOrientation(data), { type: "image/png" }));
    } else if (view.byteLength >= 12 && view.getUint32(8) === 0x57454250) {
      temporary = URL.createObjectURL(new Blob(withoutWebPOrientation(data), { type: "image/webp" }));
    } else {
      temporary = URL.createObjectURL(new Blob([data]));
    }
  }
  try {
    image.src = temporary ?? source.url;
    await image.decode();
    if (image.naturalWidth !== original.width || image.naturalHeight !== original.height) {
      throw new Error("Размер растра расходится с документом");
    }
    return image;
  } finally {
    if (temporary) URL.revokeObjectURL(temporary);
  }
}

export function useSheetImages(requests: readonly ImageRequest[]) {
  const cache = useRef(new Map<string, { url: string; decoding: Promise<HTMLImageElement | null> }>());
  const [results, setResults] = useState<{
    requests: readonly ImageRequest[];
    images: ReadonlyMap<string, HTMLImageElement>;
    failures: readonly Original[];
  }>();
  useEffect(() => {
    let current = true;
    const pending = new Map(
      requests.map((request) => {
        const { id } = request.original;
        const { url } = request.source;
        const cached = cache.current.get(id);
        const entry =
          cached?.url === url
            ? cached
            : {
                url,
                decoding: decodeSheetImage(request).catch(() => null),
              };
        return [id, entry] as const;
      }),
    );
    cache.current = pending;
    void Promise.all(
      requests.map(async ({ original }) => ({
        original,
        image: await pending.get(original.id)?.decoding,
      })),
    ).then((decoded) => {
      if (!current) return;
      const images = new Map<string, HTMLImageElement>();
      const failures: Original[] = [];
      for (const { original, image } of decoded) {
        if (image) images.set(original.id, image);
        else failures.push(original);
      }
      setResults({ requests, images, failures });
    });
    return () => {
      current = false;
    };
  }, [requests]);

  return {
    images: results?.images ?? noImages,
    failures: results?.failures ?? [],
    loading: results?.requests !== requests,
  };
}

const noImages = new Map<string, HTMLImageElement>();
