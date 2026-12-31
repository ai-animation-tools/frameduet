# @frameduet/editor

[English](https://github.com/ai-animation-tools/frameduet/blob/main/frontend/editor/README.en.md)

React-компоненты для сборки листов референсов, нарезки изображений и экспорта в PNG. Редактор работает в браузере на Canvas 2D. Приложение выбирает файлы и сохраняет результат. Интерфейс доступен на русском и английском языках.

## Установка

В проекте с React 19 и поддержкой ES-модулей установите пакет с декларациями TypeScript.

```sh
npm install @frameduet/editor
```

## Квадратный вырез

Передайте в `SquareCrop` загруженное изображение после `await image.decode()` и обработчик `onExport`. Для изображения с другого домена понадобится разрешение CORS на чтение пикселей.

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
      language="ru"
      theme={{ background: "#ffffff", outline: "#2563eb" }}
      onExport={onExport}
    />
  );
}
```

На прямоугольном изображении зажмите Shift и перетащите изображение внутри рамки. Нажмите кнопку экспорта. Обработчик получит PNG 256×256 в виде `Blob` или `null`, если кодирование не удалось.

## Листы и нарезка

Для нескольких изображений используйте `Workspace`. В [примере приложения](https://github.com/ai-animation-tools/frameduet/blob/main/frontend/editor/test/workspace.tsx) показано, как подключить библиотеку изображений, историю изменений и экспорт. При установке из пакета импортируйте компоненты из `@frameduet/editor`.

При экспорте листа `editing.output.savePNG(png, context)` получает PNG и снимок проекта. Найдите лист по `context.compositionId` в `context.document.compositions`. Так файл и разметка будут соответствовать друг другу, даже если пользователь переключился на другой лист во время экспорта. Для сохранения отдельных вырезов задайте `editing.sliceOutput`.

[Подключение редактора](https://github.com/ai-animation-tools/frameduet/blob/main/docs/development.md#подключение-редактора) · [Формат проекта](https://github.com/ai-animation-tools/frameduet/blob/main/docs/document.md) · [Лицензия MIT](https://github.com/ai-animation-tools/frameduet/blob/main/LICENSE)
