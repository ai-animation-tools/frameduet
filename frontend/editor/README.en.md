# @frameduet/editor

[Русский](https://github.com/ai-animation-tools/frameduet/blob/main/frontend/editor/README.md)

React components for assembling reference sheets, slicing images and exporting PNGs. The editor runs in the browser using Canvas 2D. The host application handles file selection and saving. The interface supports English and Russian.

## Installation

Install the package in a React 19 project with ES module support. TypeScript declarations are included.

```sh
npm install @frameduet/editor
```

## Square crop

Pass a loaded image to `SquareCrop` after `await image.decode()` and supply an `onExport` callback. Cross-origin images need CORS permission to read their pixels.

```tsx
import { Editor, type EditorProps } from "@frameduet/editor";

export function SquareCrop({ image, onExport }: Pick<EditorProps, "image" | "onExport">) {
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  return (
    <Editor
      key={image.src}
      image={image}
      size={{ width: 256, height: 256 }}
      initialLayout={{
        frame: { x: 0, y: 0, width: 256, height: 256 },
        crop: { x: 0, y: 0, width: side, height: side },
      }}
      language="en"
      theme={{ background: "#ffffff", outline: "#2563eb" }}
      onExport={onExport}
    />
  );
}
```

For a non-square image, hold Shift and drag the image within the frame. Click the export button. The callback receives a 256×256 PNG as a `Blob` or `null` if encoding fails.

## Sheets and slices

Use `Workspace` for multiple images. The [example host](https://github.com/ai-animation-tools/frameduet/blob/main/frontend/editor/test/workspace.tsx) shows how to connect an image library, edit history and export. When using the installed package, import the components from `@frameduet/editor`.

On sheet export, `editing.output.savePNG(png, context)` receives the PNG and a project snapshot. Look up `context.compositionId` in `context.document.compositions` to match the layout to the PNG even if the user switches sheets during export. Provide `editing.sliceOutput` to save individual slices.

[Integration guide (Russian)](https://github.com/ai-animation-tools/frameduet/blob/main/docs/development.md#подключение-редактора) · [Project format (Russian)](https://github.com/ai-animation-tools/frameduet/blob/main/docs/document.md) · [MIT license](https://github.com/ai-animation-tools/frameduet/blob/main/LICENSE)
