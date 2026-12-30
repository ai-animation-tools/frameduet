import type { Rect } from "../../../editor/src/index";
import { initialFrames, sheetSize, type Frame, type Material } from "./demoData";

type Point = readonly [number, number];

interface Landscape {
  sky: readonly [string, string, string];
  ridges: readonly [string, string, string, string];
  light: string;
  sun: Point;
  radius: number;
  subject: "snow" | "station" | "river" | "dish";
}

const landscapes = {
  summit: {
    sky: ["#30284a", "#a96873", "#ffba83"],
    ridges: ["#987887", "#564964", "#322e4b", "#24243c"],
    light: "#ffdda4",
    sun: [432, 212],
    radius: 83,
    subject: "snow",
  },
  station: {
    sky: ["#3d3b64", "#718fa9", "#d0b998"],
    ridges: ["#8b9ca4", "#647580", "#3b535d", "#263846"],
    light: "#fff1bd",
    sun: [650, 182],
    radius: 51,
    subject: "station",
  },
  river: {
    sky: ["#3b5f6b", "#88aa9e", "#d5d9a1"],
    ridges: ["#8aa393", "#4b756e", "#21484d", "#153741"],
    light: "#f1e4a5",
    sun: [587, 194],
    radius: 44,
    subject: "river",
  },
  dish: {
    sky: ["#191a3a", "#524482", "#a77a9d"],
    ridges: ["#73668e", "#514a78", "#362e5c", "#231d46"],
    light: "#f6d2b2",
    sun: [490, 170],
    radius: 88,
    subject: "dish",
  },
} as const satisfies Record<Exclude<Material, "source">, Landscape>;

function makeCanvas(width = sheetSize.width, height = sheetSize.height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D недоступен");
  return { canvas, ctx };
}

function polygon(ctx: CanvasRenderingContext2D, color: string, points: readonly Point[]) {
  ctx.beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function seededRandom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function terrain(ctx: CanvasRenderingContext2D, config: Landscape, random: () => number) {
  config.ridges.forEach((color, layer) => {
    const baseline = 394 + layer * 90;
    const points: Point[] = [];
    for (let x = 0; x <= 960; x += 16) {
      const relief = Math.abs(Math.sin(x / (105 - layer * 13) + layer));
      points.push([x, baseline - relief * (51 + layer * 12) - random() * 20]);
    }
    polygon(ctx, color, [...points, [960, 640], [0, 640]]);
  });
}

function drawSnow(ctx: CanvasRenderingContext2D) {
  polygon(ctx, "#685169", [
    [0, 584],
    [224, 422],
    [348, 301],
    [435, 188],
    [527, 304],
    [711, 467],
    [960, 542],
    [960, 640],
    [0, 640],
  ]);
  polygon(ctx, "#c29b98", [
    [244, 423],
    [349, 298],
    [435, 188],
    [504, 282],
    [492, 294],
    [455, 268],
    [422, 308],
    [410, 269],
    [375, 314],
    [367, 338],
    [325, 360],
  ]);
  polygon(ctx, "#f7c7a6", [
    [341, 317],
    [435, 188],
    [482, 249],
    [434, 230],
    [407, 276],
    [389, 270],
  ]);
  polygon(ctx, "#3d344e", [
    [0, 544],
    [163, 490],
    [294, 557],
    [457, 545],
    [609, 486],
    [960, 537],
    [960, 640],
    [0, 640],
  ]);
  polygon(ctx, "#262841", [
    [0, 584],
    [250, 558],
    [461, 622],
    [760, 550],
    [960, 585],
    [960, 640],
    [0, 640],
  ]);
}

function drawRiver(ctx: CanvasRenderingContext2D) {
  const water = ctx.createLinearGradient(0, 390, 0, 640);
  water.addColorStop(0, "#d5d9ae");
  water.addColorStop(1, "#709998");
  ctx.fillStyle = water;
  ctx.beginPath();
  ctx.moveTo(604, 373);
  ctx.bezierCurveTo(640, 422, 294, 419, 360, 473);
  ctx.bezierCurveTo(414, 535, 847, 501, 721, 640);
  ctx.lineTo(458, 640);
  ctx.bezierCurveTo(765, 507, 330, 556, 307, 471);
  ctx.bezierCurveTo(285, 425, 614, 417, 604, 373);
  ctx.fill();
}

function drawStation(ctx: CanvasRenderingContext2D) {
  polygon(ctx, "#273441", [
    [310, 495],
    [392, 424],
    [605, 424],
    [653, 470],
    [653, 536],
    [310, 536],
  ]);
  polygon(ctx, "#bec7bc", [
    [326, 486],
    [399, 433],
    [593, 433],
    [630, 486],
  ]);
  polygon(ctx, "#6a8390", [
    [326, 486],
    [630, 486],
    [630, 526],
    [326, 526],
  ]);
  ctx.fillStyle = "#ffcf87";
  for (let x = 363; x < 608; x += 43) ctx.fillRect(x, 497, 24, 11);
  ctx.fillStyle = "#273441";
  ctx.fillRect(529, 372, 5, 65);
  ctx.fillRect(507, 380, 50, 4);
}

function drawDish(ctx: CanvasRenderingContext2D) {
  polygon(ctx, "#242441", [
    [360, 545],
    [433, 410],
    [484, 419],
    [523, 545],
  ]);
  polygon(ctx, "#777195", [
    [387, 539],
    [451, 421],
    [467, 421],
    [447, 539],
  ]);
  ctx.save();
  ctx.translate(445, 391);
  ctx.rotate(-0.49);
  ctx.beginPath();
  ctx.moveTo(-168, -36);
  ctx.bezierCurveTo(-111, 120, 110, 117, 168, -36);
  ctx.closePath();
  ctx.fillStyle = "#a795b4";
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -36, 168, 29, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#e0b7bc";
  ctx.fill();
  ctx.strokeStyle = "#4a3e68";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-94, -37);
  ctx.lineTo(15, -114);
  ctx.lineTo(68, -36);
  ctx.stroke();
  ctx.restore();
}

const subjects: Record<Landscape["subject"], (ctx: CanvasRenderingContext2D) => void> = {
  snow: drawSnow,
  river: drawRiver,
  station: drawStation,
  dish: drawDish,
};

function landscape(config: Landscape, seed: number) {
  const { canvas, ctx } = makeCanvas(960, 640);
  const random = seededRandom(seed);
  const sky = ctx.createLinearGradient(0, 0, 0, 580);
  config.sky.forEach((color, index) => sky.addColorStop(index / 2, color));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 960, 640);
  const [sunX, sunY] = config.sun;
  ctx.fillStyle = config.light;
  ctx.beginPath();
  ctx.arc(sunX, sunY, config.radius, 0, 2 * Math.PI);
  ctx.fill();
  ctx.save();
  ctx.globalAlpha = 0.4;
  for (let index = 0; index < 65; index++) {
    const x = random() * 960;
    const y = random() * 330;
    if (Math.hypot(x - sunX, y - sunY) > config.radius) ctx.fillRect(x, y, 1 + random(), 1);
  }
  ctx.restore();
  terrain(ctx, config, random);
  subjects[config.subject](ctx);
  for (let index = 0; index < 26000; index++) {
    ctx.fillStyle = index % 2 ? "#f7e4c119" : "#10152528";
    ctx.fillRect(random() * 960, random() * 640, 1 + random() * 2, 1);
  }
  return canvas;
}

function cover(ctx: CanvasRenderingContext2D, source: HTMLCanvasElement, rect: Rect) {
  const scale = Math.max(rect.width / source.width, rect.height / source.height);
  const width = rect.width / scale;
  const height = rect.height / scale;
  ctx.drawImage(
    source,
    (source.width - width) / 2,
    (source.height - height) / 2,
    width,
    height,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
  );
}

export function paintComposition(frames: Frame[], materials: Record<Material, HTMLCanvasElement>) {
  const { canvas, ctx } = makeCanvas();
  ctx.fillStyle = "#202636";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  frames.forEach((frame) => {
    if (frame.material) cover(ctx, materials[frame.material], frame);
  });
  return canvas;
}

export function createMaterials(): Record<Material, HTMLCanvasElement> {
  const { canvas: source, ctx } = makeCanvas();
  const materials = {
    source,
    summit: landscape(landscapes.summit, 42),
    station: landscape(landscapes.station, 72),
    river: landscape(landscapes.river, 24),
    dish: landscape(landscapes.dish, 12),
  };
  ctx.fillStyle = "#eedcc7";
  ctx.fillRect(0, 0, source.width, source.height);
  initialFrames.route.forEach((frame) => {
    cover(ctx, materials[frame.material ?? "station"], {
      x: 20 + frame.x * (1160 / sheetSize.width),
      y: 20 + frame.y * (710 / sheetSize.height),
      width: frame.width * (1160 / sheetSize.width),
      height: frame.height * (710 / sheetSize.height),
    });
  });
  return materials;
}

/** Уменьшенная копия области для карточек макета. */
export function thumbnail(
  source: HTMLCanvasElement,
  region: Rect = {
    x: 0,
    y: 0,
    width: source.width,
    height: source.height,
  },
): string {
  const scale = Math.min(1, 320 / Math.max(region.width, region.height));
  const { canvas, ctx } = makeCanvas(
    Math.max(1, Math.round(region.width * scale)),
    Math.max(1, Math.round(region.height * scale)),
  );
  ctx.drawImage(source, region.x, region.y, region.width, region.height, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL();
}
