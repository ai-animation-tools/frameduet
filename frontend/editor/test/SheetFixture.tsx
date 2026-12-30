import { useState } from "react";
import {
  Workspace,
  DocumentEditor,
  documentFormatVersion,
  decodeDocument,
  type Frame,
  type WorkspaceProps,
} from "../src/index.js";

import example from "../../../docs/examples/synthetic-project.json";

const sources = [
  { id: "red", width: 96, height: 98, colors: ["#de1834"] },
  { id: "blue", width: 60, height: 45, colors: ["#1c53da"] },
  { id: "wide", width: 120, height: 60, colors: ["#16c735", "#ee961c", "#741bd7", "#20ccdd"] },
];

const frames: Frame[] = [
  {
    id: "bottom",
    rect: { x: -16, y: 0, width: 96, height: 98 },
    content: { source: { id: "red", kind: "original" }, fit: "contain", crop: null },
  },
  {
    id: "top",
    rect: { x: 35, y: 20, width: 60, height: 45 },
    content: { source: { id: "blue", kind: "original" }, fit: "contain", crop: null },
  },
  {
    id: "contain",
    rect: { x: 100, y: 10, width: 80, height: 80 },
    content: { source: { id: "wide", kind: "original" }, fit: "contain", crop: null },
  },
  {
    id: "cover",
    rect: { x: 200, y: 10, width: 80, height: 80 },
    content: { source: { id: "wide", kind: "original" }, fit: "cover", crop: null },
  },
  { id: "empty", rect: { x: 100, y: 110, width: 80, height: 75 }, content: null },
];

function sourceURL({ width, height, colors }: (typeof sources)[number]) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  const band = width / colors.length;
  for (const [index, color] of colors.entries()) {
    context.fillStyle = color;
    context.fillRect(index * band, 0, band, height);
  }
  return canvas.toDataURL();
}

const urls = new Map(sources.map((source) => [source.id, { url: sourceURL(source) }]));

function colorStudy() {
  const canvas = document.createElement("canvas");
  canvas.width = 300;
  canvas.height = 200;
  const draw = canvas.getContext("2d")!;
  for (const [index, color] of ["#de1834", "#1c53da", "#16c735", "#ee961c", "#741bd7", "#20ccdd"].entries()) {
    draw.fillStyle = color;
    draw.fillRect((index % 3) * 100, Math.floor(index / 3) * 100, 100, 100);
  }
  draw.fillStyle = "#ffffff";
  draw.fillRect(147, 47, 6, 6);
  draw.clearRect(8, 8, 15, 11);
  return canvas.toDataURL();
}

urls.set("original-1", { url: colorStudy() });

async function download(png: Blob) {
  const url = URL.createObjectURL(png);
  const link = document.createElement("a");
  link.href = url;
  link.download = "fixture-sheet.png";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Синтетический лист с режимами вписывания, заполнения и пустой рамкой. */
export function SheetFixture({
  language,
  fragments,
}: {
  language: WorkspaceProps["language"];
  fragments: boolean;
}) {
  const [editor] = useState(
    () =>
      new DocumentEditor(
        fragments
          ? decodeDocument(JSON.stringify(example))
          : {
              formatVersion: documentFormatVersion,
              originals: sources.map(({ id, width, height }) => ({
                id,
                name: id,
                path: `${id}.png`,
                width,
                height,
              })),
              fragments: [],
              collections: [],
              compositions: [
                { id: "sheet", name: "Sheet", canvas: { width: 300, height: 200, background: null }, frames },
              ],
            },
      ),
  );
  const [snapshot, setSnapshot] = useState(editor.document);

  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <Workspace
        document={snapshot}
        language={language}
        theme={{
          bg: "#20242b",
          paper: "#ffffff",
          line: "#bbbbbb",
          text: "#172230",
          muted: "#4b5c6e",
          primary: "#0561c0",
          onPrimary: "#ffffff",
        }}
        editing={{
          apply: (change) => {
            if (editor.apply(change)) setSnapshot(editor.document);
          },
          undo: () => {
            if (editor.undo()) setSnapshot(editor.document);
          },
          redo: () => {
            if (editor.redo()) setSnapshot(editor.document);
          },
          canUndo: editor.canUndo,
          canRedo: editor.canRedo,
          output: { savePNG: download },
        }}
        library={{
          imageSource: (id) => urls.get(id),
          busy: false,
          onImageError: () => {},
          onPick: () => {},
        }}
      />
    </div>
  );
}
