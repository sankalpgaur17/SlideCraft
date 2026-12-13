import { PNG } from 'pngjs';

/** Simple drawn pictures (no stock photos): enough for a vision model to describe. */
export type Scene = 'barChart' | 'sunset' | 'logo' | 'tricolour' | 'divider' | 'wide';

type Rgb = [number, number, number];

function canvas(w: number, h: number, bg: Rgb): PNG {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) {
    png.data[i * 4] = bg[0];
    png.data[i * 4 + 1] = bg[1];
    png.data[i * 4 + 2] = bg[2];
    png.data[i * 4 + 3] = 255;
  }
  return png;
}

function rect(png: PNG, x0: number, y0: number, w: number, h: number, c: Rgb): void {
  for (let y = Math.max(0, y0); y < Math.min(png.height, y0 + h); y++)
    for (let x = Math.max(0, x0); x < Math.min(png.width, x0 + w); x++) {
      const i = (y * png.width + x) * 4;
      png.data[i] = c[0];
      png.data[i + 1] = c[1];
      png.data[i + 2] = c[2];
    }
}

function circle(png: PNG, cx: number, cy: number, r: number, c: Rgb): void {
  for (let y = cy - r; y <= cy + r; y++)
    for (let x = cx - r; x <= cx + r; x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) rect(png, x, y, 1, 1, c);
}

/** PNG bytes of a scene. */
export function drawScene(scene: Scene): Uint8Array {
  let png: PNG;
  switch (scene) {
    case 'barChart': {
      png = canvas(320, 240, [255, 255, 255]);
      rect(png, 30, 20, 3, 200, [0, 0, 0]);
      rect(png, 30, 217, 270, 3, [0, 0, 0]);
      [60, 100, 140, 190].forEach((h, i) => rect(png, 50 + i * 62, 217 - h, 40, h, [31, 94, 168]));
      break;
    }
    case 'sunset': {
      png = canvas(320, 200, [0, 0, 0]);
      for (let y = 0; y < 140; y++)
        rect(png, 0, y, 320, 1, [250 - y, 120 - Math.floor(y / 2), 60 + Math.floor(y / 2)]);
      circle(png, 160, 120, 30, [255, 220, 60]);
      rect(png, 0, 140, 320, 60, [20, 70, 30]);
      break;
    }
    case 'logo': {
      png = canvas(200, 200, [255, 255, 255]);
      circle(png, 100, 100, 80, [200, 30, 40]);
      rect(png, 70, 70, 60, 60, [255, 255, 255]);
      break;
    }
    case 'tricolour': {
      png = canvas(300, 200, [255, 255, 255]);
      rect(png, 0, 0, 300, 67, [255, 153, 51]);
      rect(png, 0, 133, 300, 67, [19, 136, 8]);
      circle(png, 150, 100, 28, [0, 0, 128]);
      circle(png, 150, 100, 22, [255, 255, 255]);
      circle(png, 150, 100, 5, [0, 0, 128]);
      break;
    }
    case 'divider': {
      png = canvas(400, 8, [180, 180, 180]);
      break;
    }
    case 'wide': {
      png = canvas(200, 100, [70, 130, 180]);
      circle(png, 100, 50, 30, [255, 255, 255]);
      break;
    }
  }
  return new Uint8Array(PNG.sync.write(png));
}

/** The scene as pptxgenjs image data. */
export const sceneData = (scene: Scene): string =>
  `data:image/png;base64,${Buffer.from(drawScene(scene)).toString('base64')}`;
