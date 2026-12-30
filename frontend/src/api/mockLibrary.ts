import { AppError } from "./errors";
import type { ImportResult, LibraryItem } from "./source";

const signatures = [
  {
    type: "png",
    match: (bytes: Uint8Array) => [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v),
  },
  { type: "jpeg", match: (bytes: Uint8Array) => bytes[0] === 255 && bytes[1] === 216 },
  {
    type: "webp",
    match: (bytes: Uint8Array) =>
      String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP",
  },
] as const;

function completeContainer(data: ArrayBuffer, format: "png" | "jpeg" | "webp"): boolean {
  const view = new DataView(data);
  if (format === "webp") return view.byteLength >= 12 && view.getUint32(4, true) + 8 <= view.byteLength;
  if (format === "jpeg") {
    const bytes = new Uint8Array(data);
    return bytes.some((byte, i) => byte === 0xff && bytes[i + 1] === 0xd9);
  }
  // Декодер браузера может показать часть оборванного PNG. Для импорта нужен
  // полный контейнер с конечным блоком IEND, как при чтении Go.
  for (let offset = 8; offset + 12 <= view.byteLength;) {
    const length = view.getUint32(offset);
    const kind = view.getUint32(offset + 4);
    offset += 12 + length;
    if (kind === 0x49454e44) return length === 0;
  }
  return false;
}

async function decode(file: File): Promise<LibraryItem> {
  const data = await file.arrayBuffer();
  const head = new Uint8Array(data, 0, Math.min(12, data.byteLength));
  const format = signatures.find(({ match }) => match(head))?.type;
  if (!format || !completeContainer(data, format)) throw new AppError("library.image-invalid");
  const mediaType = `image/${format}`;
  // Срез File теряет доступ к байтам, если исходник переместили после выбора.
  const url = URL.createObjectURL(new Blob([data], { type: mediaType }));
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new AppError("library.image-invalid");
  }
  try {
    const id = crypto.randomUUID();
    // Chromium применяет eXIf PNG к naturalWidth. Для PNG библиотека использует
    // размеры растра из IHDR, а объект отображается с image-orientation: none.
    const header = new DataView(data);
    const width = format === "png" ? header.getUint32(16) : image.naturalWidth;
    const height = format === "png" ? header.getUint32(20) : image.naturalHeight;
    const digest = await crypto.subtle.digest("SHA-256", data);
    const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(
      "",
    );
    return {
      original: {
        id,
        name: file.name,
        path: `originals/${id}.${format}`,
        width,
        height,
      },
      url,
      mediaType,
      fingerprint,
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function chooseFiles(title: string): Promise<File[]> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = "image/png,image/jpeg,image/webp,.png,.jpeg,.jpg,.webp";
    input.setAttribute("aria-label", title);
    input.hidden = true;
    const finish = (files: File[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener("change", () => finish(Array.from(input.files ?? [])), { once: true });
    input.addEventListener("cancel", () => finish([]), { once: true });
    document.body.append(input);
    try {
      input.showPicker();
    } catch (error) {
      input.remove();
      reject(error);
    }
  });
}

/** Подменяет работу с диском браузерным диалогом и адресами файлов в памяти вкладки. */
export function createMockLibrary() {
  const items = new Map<string, LibraryItem>();
  let generation = 0;

  async function importFiles(files: File[]): Promise<ImportResult> {
    const current = generation;
    const result: ImportResult = { accepted: [], rejected: [], generation: current };
    for (const file of files) {
      try {
        const item = await decode(file);
        if (generation !== current) {
          URL.revokeObjectURL(item.url);
          break;
        }
        items.set(item.original.id, item);
        result.accepted.push(item);
      } catch (error) {
        const code = error instanceof AppError ? error.code : "library.import-failed";
        result.rejected.push({ name: file.name, code });
      }
    }
    return generation === current ? result : { accepted: [], rejected: [], generation: current };
  }

  return {
    startDocument: () => ++generation,
    original: (id: string) => items.get(id),
    async pickImages(title: string) {
      const current = generation;
      const files = await chooseFiles(title).catch(() => {
        throw new AppError("library.pick-failed");
      });
      return importFiles(generation === current ? files : []);
    },
    dropImages: importFiles,
    releaseLibrary() {
      generation += 1;
      for (const item of items.values()) URL.revokeObjectURL(item.url);
      items.clear();
    },
  };
}
