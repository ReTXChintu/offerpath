/**
 * Colour maths for the contrast check (WCAG 2.x): computed colours as the
 * browser reports them, blended over what is behind them, and the contrast
 * ratio of the result. Pure.
 */

export interface Rgba {
  r: number;
  g: number;
  b: number;
  /** 0 (clear) to 1 (opaque). */
  a: number;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

const channel = (text: string, max: number) =>
  text.endsWith('%') ? (parseFloat(text) / 100) * max : parseFloat(text);

/**
 * A computed colour: `rgb(1, 2, 3)`, `rgba(1, 2, 3, 0.5)`, `rgb(1 2 3 / 50%)`,
 * `color(srgb 0.1 0.2 0.3 / 0.5)` or `transparent`. Null for anything else
 * (the reader then asks the browser to convert it).
 */
export function parseColor(value: string): Rgba | null {
  const text = value.trim().toLowerCase();
  if (text === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const rgb = /^rgba?\(([^)]+)\)$/.exec(text);
  if (rgb) {
    const parts = rgb[1]!.split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3 || parts.some((p) => Number.isNaN(parseFloat(p)))) return null;
    return {
      r: clamp(channel(parts[0]!, 255), 0, 255),
      g: clamp(channel(parts[1]!, 255), 0, 255),
      b: clamp(channel(parts[2]!, 255), 0, 255),
      a: parts[3] === undefined ? 1 : clamp(channel(parts[3], 1), 0, 1),
    };
  }
  const srgb = /^color\(srgb\s+([^)]+)\)$/.exec(text);
  if (srgb) {
    const parts = srgb[1]!.split(/[\s/]+/).filter(Boolean);
    if (parts.length < 3 || parts.some((p) => Number.isNaN(parseFloat(p)))) return null;
    return {
      r: clamp(channel(parts[0]!, 1) * 255, 0, 255),
      g: clamp(channel(parts[1]!, 1) * 255, 0, 255),
      b: clamp(channel(parts[2]!, 1) * 255, 0, 255),
      a: parts[3] === undefined ? 1 : clamp(channel(parts[3], 1), 0, 1),
    };
  }
  return null;
}

/** `top` painted over an opaque or clear `under`. */
export function blend(top: Rgba, under: Rgba): Rgba {
  const a = top.a + under.a * (1 - top.a);
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (t: number, u: number) => (t * top.a + u * under.a * (1 - top.a)) / a;
  return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a };
}

/** Relative luminance of an opaque colour (WCAG). */
export function luminance({ r, g, b }: Rgba): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** The contrast ratio of two opaque colours, 1 to 21. */
export function contrastRatio(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** `rgb(1, 2, 3)`, for messages. */
export function showColor({ r, g, b, a }: Rgba): string {
  const n = (c: number) => Math.round(c);
  return a >= 0.999
    ? `rgb(${n(r)}, ${n(g)}, ${n(b)})`
    : `rgba(${n(r)}, ${n(g)}, ${n(b)}, ${Math.round(a * 100) / 100})`;
}

/**
 * Large text needs 3:1, other text 4.5:1 (WCAG 1.4.3): large is 24 px and
 * up, or 18.66 px and up when bold.
 */
export function isLargeText(fontSizePx: number, fontWeight: number): boolean {
  return fontSizePx >= 24 || (fontSizePx >= 18.66 && fontWeight >= 700);
}
