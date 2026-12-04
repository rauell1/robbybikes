/**
 * next/image loader: points local images at the resized WebP copies that
 * scripts/image-variants.mjs writes to public/_img/ at build time. Cloudflare
 * serves them as static files, so images cost no Worker time.
 *
 * Remote URLs, API routes, SVG/GIF/ICO files and anything else that has no
 * build-time copy are returned unchanged. Keep WIDTHS in step with
 * IMAGE_WIDTHS in scripts/image-variants.mjs.
 */
const WIDTHS = [384, 640, 828, 1200, 1920];
const LOCAL_IMAGE = /^\/(?!\/|api\/|_next\/|_img\/)[^?#]+\.(jpe?g|png|webp)$/i;

export default function imageLoader({ src, width }: { src: string; width: number; quality?: number }): string {
  let path: string;
  try {
    path = decodeURI(src);
  } catch {
    return src;
  }
  if (!LOCAL_IMAGE.test(path)) return src;
  const target = WIDTHS.find((w) => w >= width) ?? WIDTHS[WIDTHS.length - 1];
  // Encoded (commas too) so names with spaces or commas stay valid in srcset.
  return encodeURI(`/_img${path.replace(/\.[^.]+$/, "")}-${target}.webp`).replace(/,/g, "%2C");
}
