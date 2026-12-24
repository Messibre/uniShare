const WIDTHS = [160, 320, 480, 640, 960, 1280, 1600];
const CLOUDINARY = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/;

/**
 * The same photo in several widths, in the lightest format the browser reads,
 * or undefined when it isn't on Cloudinary and only has the one size.
 */
export function photoSrcSet(src: string): string | undefined {
  const [, base, file] = CLOUDINARY.exec(src) ?? [];
  if (!base) return undefined;
  return WIDTHS.map((w) => `${base}f_auto,q_auto,c_limit,w_${w}/${file} ${w}w`).join(", ");
}
