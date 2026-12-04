// Reads one bill photo: finds which way up the page is, then runs OCR once on that angle.
import sharp from "sharp";
import type { PaddleOcrService } from "ppu-paddle-ocr";
import type { OcrLine } from "./table-layout.js";

const MAX_SIDE_PX = 2200; // keeps huge phone photos from running the ONNX runtime out of memory
const TALL_BOX_RATIO = 1.2;
const SIDEWAYS_SHARE = 0.3; // upright bills measured under 10% tall text boxes, sideways ones over 50%
const CONFIDENT = 0.9;
const USABLE = 0.5;

export type PageRead = {
  lines: OcrLine[];
  text: string;
  confidence: number;
  angle: number;
};

/** EXIF turn, then an extra turn if asked, a size cap and grayscale. Contrast filters hurt more than they helped. */
async function prepareImage(rawBuffer: Buffer, angle: number): Promise<ArrayBuffer> {
  try {
    const pipeline = angle ? sharp(rawBuffer).rotate().rotate(angle) : sharp(rawBuffer).rotate();
    const png = await pipeline
      .resize({ width: MAX_SIDE_PX, height: MAX_SIDE_PX, fit: "inside", withoutEnlargement: true })
      .grayscale()
      .png()
      .toBuffer();
    return png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer;
  } catch (err: any) {
    throw new Error(`Invalid or corrupted bill image: ${err?.message || "sharp failed"}`);
  }
}

/** Text on a sideways page is detected as tall boxes. That is cheap to measure and needs no full read. */
async function looksSideways(ocr: PaddleOcrService, upright: ArrayBuffer): Promise<boolean> {
  const { boxes } = await ocr.detect(upright);
  if (boxes.length === 0) return false;
  const tall = boxes.filter((box) => box.height > box.width * TALL_BOX_RATIO).length;
  return tall / boxes.length > SIDEWAYS_SHARE;
}

export async function readBillPage(ocr: PaddleOcrService, rawBuffer: Buffer): Promise<PageRead> {
  const upright = await prepareImage(rawBuffer, 0);
  const order = (await looksSideways(ocr, upright)) ? [90, 270, 0, 180] : [0, 180, 90, 270];

  let best: PageRead | null = null;
  for (let i = 0; i < order.length; i++) {
    const angle = order[i];
    const input = angle === 0 ? upright : await prepareImage(rawBuffer, angle);
    const result = await ocr.recognize(input);
    const read: PageRead = {
      lines: result.lines as OcrLine[],
      text: result.text ?? "",
      confidence: result.confidence ?? 0,
      angle,
    };
    if (!best || read.confidence > best.confidence) best = read;
    if (best.confidence >= CONFIDENT) break;
    // The two angles that fit the page shape are tried first. Only a failed read tries the other two.
    if (i === 1 && best.confidence >= USABLE) break;
  }
  return best!;
}
