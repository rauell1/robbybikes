/**
 * Writes resized WebP copies of the images in public/ to public/_img/, one per
 * width in IMAGE_WIDTHS, for the custom next/image loader (image-loader.ts).
 *
 * Cloudflare serves these as static assets: no Worker runs for an image and no
 * image-transformation quota is used. On Cloudflare the /_next/image optimizer
 * returned the full-size original, because no Images binding is configured.
 *
 * Runs before `next build` (see the build script). public/_img/ is git-ignored.
 * Existing copies newer than their source are kept, so a rerun is quick.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

export const IMAGE_WIDTHS = [384, 640, 828, 1200, 1920];
const ROOT = path.resolve(import.meta.dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const OUT = path.join(PUBLIC, "_img");
const SOURCE = /\.(jpe?g|png|webp)$/i;
const QUALITY = 72;

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (full === OUT) continue;
      yield* walk(full);
    } else if (SOURCE.test(entry.name)) {
      yield full;
    }
  }
}

let written = 0;
let kept = 0;
let skipped = 0;
for (const source of walk(PUBLIC)) {
  const rel = path.relative(PUBLIC, source).replace(/\.[^.]+$/, "");
  const sourceTime = fs.statSync(source).mtimeMs;
  for (const width of IMAGE_WIDTHS) {
    const target = path.join(OUT, `${rel}-${width}.webp`);
    if (fs.existsSync(target) && fs.statSync(target).mtimeMs >= sourceTime) {
      kept++;
      continue;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    try {
      await sharp(source)
        .rotate()
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: QUALITY })
        .toFile(target);
      written++;
    } catch (error) {
      // Not a readable image (for example a text placeholder with an image
      // name). It gets no copies; the build continues.
      console.warn(`[image-variants] skipped ${path.relative(ROOT, source)}: ${error.message}`);
      skipped++;
      break;
    }
  }
}
console.log(`[image-variants] wrote ${written}, kept ${kept}, skipped ${skipped} in public/_img`);
