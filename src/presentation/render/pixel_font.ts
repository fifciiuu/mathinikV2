export type PixelFontVariant = 'mini_3x5' | 'bold_5x7' | 'crit_8x11';

export const MINI_GLYPHS_3X5: Readonly<Record<string, readonly number[]>> = {
  A: [0b010, 0b101, 0b111, 0b101, 0b101],
  B: [0b110, 0b101, 0b110, 0b101, 0b110],
  C: [0b011, 0b100, 0b100, 0b100, 0b011],
  D: [0b110, 0b101, 0b101, 0b101, 0b110],
  E: [0b111, 0b100, 0b110, 0b100, 0b111],
  F: [0b111, 0b100, 0b110, 0b100, 0b100],
  G: [0b011, 0b100, 0b101, 0b101, 0b011],
  H: [0b101, 0b101, 0b111, 0b101, 0b101],
  I: [0b111, 0b010, 0b010, 0b010, 0b111],
  J: [0b001, 0b001, 0b001, 0b101, 0b010],
  K: [0b101, 0b101, 0b110, 0b101, 0b101],
  L: [0b100, 0b100, 0b100, 0b100, 0b111],
  M: [0b101, 0b111, 0b111, 0b101, 0b101],
  N: [0b101, 0b111, 0b111, 0b111, 0b101],
  O: [0b010, 0b101, 0b101, 0b101, 0b010],
  P: [0b110, 0b101, 0b110, 0b100, 0b100],
  Q: [0b010, 0b101, 0b101, 0b111, 0b011],
  R: [0b110, 0b101, 0b110, 0b101, 0b101],
  S: [0b011, 0b100, 0b010, 0b001, 0b110],
  T: [0b111, 0b010, 0b010, 0b010, 0b010],
  U: [0b101, 0b101, 0b101, 0b101, 0b111],
  V: [0b101, 0b101, 0b101, 0b101, 0b010],
  W: [0b101, 0b101, 0b111, 0b111, 0b101],
  X: [0b101, 0b101, 0b010, 0b101, 0b101],
  Y: [0b101, 0b101, 0b010, 0b010, 0b010],
  Z: [0b111, 0b001, 0b010, 0b100, 0b111],
  '0': [0b111, 0b101, 0b101, 0b101, 0b111],
  '1': [0b010, 0b110, 0b010, 0b010, 0b111],
  '2': [0b110, 0b001, 0b010, 0b100, 0b111],
  '3': [0b110, 0b001, 0b010, 0b001, 0b110],
  '4': [0b101, 0b101, 0b111, 0b001, 0b001],
  '5': [0b111, 0b100, 0b110, 0b001, 0b110],
  '6': [0b011, 0b100, 0b111, 0b101, 0b111],
  '7': [0b111, 0b001, 0b010, 0b010, 0b010],
  '8': [0b111, 0b101, 0b111, 0b101, 0b111],
  '9': [0b111, 0b101, 0b111, 0b001, 0b110],
  '!': [0b010, 0b010, 0b010, 0b000, 0b010],
  '+': [0b000, 0b010, 0b111, 0b010, 0b000],
  '-': [0b000, 0b000, 0b111, 0b000, 0b000],
  '_': [0b000, 0b000, 0b000, 0b000, 0b111],
  '.': [0b000, 0b000, 0b000, 0b000, 0b010],
  ':': [0b000, 0b010, 0b000, 0b010, 0b000],
  '/': [0b001, 0b001, 0b010, 0b100, 0b100],
  '%': [0b101, 0b001, 0b010, 0b100, 0b101],
};

export const BOLD_GLYPHS_5X7: Readonly<Record<string, readonly number[]>> = {
  '0': [0b01110, 0b11011, 0b11011, 0b11011, 0b11011, 0b11011, 0b01110],
  '1': [0b00110, 0b01110, 0b11110, 0b00110, 0b00110, 0b00110, 0b11111],
  '2': [0b01110, 0b11011, 0b00011, 0b00110, 0b01100, 0b11000, 0b11111],
  '3': [0b11110, 0b00011, 0b00011, 0b01110, 0b00011, 0b00011, 0b11110],
  '4': [0b00110, 0b01110, 0b11010, 0b11010, 0b11111, 0b00010, 0b00010],
  '5': [0b11111, 0b11000, 0b11110, 0b00011, 0b00011, 0b11011, 0b01110],
  '6': [0b01110, 0b11000, 0b11110, 0b11011, 0b11011, 0b11011, 0b01110],
  '7': [0b11111, 0b11011, 0b00011, 0b00110, 0b01100, 0b01100, 0b01100],
  '8': [0b01110, 0b11011, 0b11011, 0b01110, 0b11011, 0b11011, 0b01110],
  '9': [0b01110, 0b11011, 0b11011, 0b01111, 0b00011, 0b00110, 0b11100],
  '!': [0b01110, 0b01110, 0b01110, 0b01110, 0b00100, 0b00000, 0b01110],
  '-': [0b00000, 0b00000, 0b00000, 0b11111, 0b11111, 0b00000, 0b00000],
  '+': [0b00000, 0b00100, 0b00100, 0b11111, 0b00100, 0b00100, 0b00000],
  A: [0b01110, 0b11011, 0b11011, 0b11111, 0b11011, 0b11011, 0b11011],
  B: [0b11110, 0b11011, 0b11011, 0b11110, 0b11011, 0b11011, 0b11110],
  C: [0b01111, 0b11000, 0b11000, 0b11000, 0b11000, 0b11000, 0b01111],
  D: [0b11110, 0b11011, 0b11011, 0b11011, 0b11011, 0b11011, 0b11110],
  E: [0b11111, 0b11000, 0b11000, 0b11110, 0b11000, 0b11000, 0b11111],
  F: [0b11111, 0b11000, 0b11000, 0b11110, 0b11000, 0b11000, 0b11000],
  G: [0b01111, 0b11000, 0b11000, 0b11011, 0b11011, 0b11011, 0b01110],
  H: [0b11011, 0b11011, 0b11011, 0b11111, 0b11011, 0b11011, 0b11011],
  I: [0b11111, 0b00110, 0b00110, 0b00110, 0b00110, 0b00110, 0b11111],
  J: [0b00111, 0b00011, 0b00011, 0b00011, 0b11011, 0b11011, 0b01110],
  K: [0b11011, 0b11011, 0b11110, 0b11100, 0b11110, 0b11011, 0b11011],
  L: [0b11000, 0b11000, 0b11000, 0b11000, 0b11000, 0b11000, 0b11111],
  M: [0b11011, 0b11111, 0b11111, 0b11011, 0b11011, 0b11011, 0b11011],
  N: [0b11011, 0b11111, 0b11111, 0b11111, 0b11011, 0b11011, 0b11011],
  O: [0b01110, 0b11011, 0b11011, 0b11011, 0b11011, 0b11011, 0b01110],
  P: [0b11110, 0b11011, 0b11011, 0b11110, 0b11000, 0b11000, 0b11000],
  R: [0b11110, 0b11011, 0b11011, 0b11110, 0b11011, 0b11011, 0b11011],
  S: [0b01111, 0b11000, 0b11000, 0b01110, 0b00011, 0b00011, 0b11110],
  T: [0b11111, 0b00110, 0b00110, 0b00110, 0b00110, 0b00110, 0b00110],
  U: [0b11011, 0b11011, 0b11011, 0b11011, 0b11011, 0b11011, 0b01110],
  V: [0b11011, 0b11011, 0b11011, 0b11011, 0b11011, 0b01110, 0b00100],
  W: [0b11011, 0b11011, 0b11011, 0b11011, 0b11111, 0b11111, 0b11011],
  X: [0b11011, 0b11011, 0b01110, 0b00100, 0b01110, 0b11011, 0b11011],
  Y: [0b11011, 0b11011, 0b01110, 0b00110, 0b00110, 0b00110, 0b00110],
  Z: [0b11111, 0b00011, 0b00110, 0b01100, 0b11000, 0b11000, 0b11111],
};

export const CRIT_GLYPHS_8X11: Readonly<Record<string, readonly number[]>> = {
  '0': [0b00111100, 0b01111110, 0b11100111, 0b11100111, 0b11100111, 0b11100111, 0b11100111, 0b11100111, 0b11100111, 0b01111110, 0b00111100],
  '1': [0b00011100, 0b00111100, 0b01111100, 0b11101100, 0b00001100, 0b00001100, 0b00001100, 0b00001100, 0b00001100, 0b11111111, 0b11111111],
  '2': [0b01111110, 0b11111111, 0b11100111, 0b00000111, 0b00001110, 0b00111100, 0b01111000, 0b11110000, 0b11100000, 0b11111111, 0b11111111],
  '3': [0b01111110, 0b11111111, 0b11000111, 0b00000111, 0b00111110, 0b00111110, 0b00000111, 0b00000111, 0b11000111, 0b11111111, 0b01111110],
  '4': [0b00011110, 0b00111110, 0b01110110, 0b11100110, 0b11000110, 0b11111111, 0b11111111, 0b00000110, 0b00000110, 0b00000110, 0b00000110],
  '5': [0b11111111, 0b11111111, 0b11100000, 0b11111110, 0b11111111, 0b00000111, 0b00000111, 0b00000111, 0b11100111, 0b11111110, 0b01111100],
  '6': [0b00111110, 0b01111110, 0b11100000, 0b11100000, 0b11111110, 0b11111111, 0b11100111, 0b11100111, 0b11100111, 0b01111110, 0b00111100],
  '7': [0b11111111, 0b11111111, 0b11000111, 0b00000111, 0b00001110, 0b00011100, 0b00111000, 0b00111000, 0b00111000, 0b00111000, 0b00111000],
  '8': [0b01111110, 0b11111111, 0b11100111, 0b11100111, 0b01111110, 0b01111110, 0b11100111, 0b11100111, 0b11100111, 0b11111111, 0b01111110],
  '9': [0b00111100, 0b01111110, 0b11100111, 0b11100111, 0b11100111, 0b11111111, 0b01111111, 0b00000111, 0b00001110, 0b01111100, 0b01111000],
  '!': [0b00111100, 0b00111100, 0b00111100, 0b00111100, 0b00111100, 0b00011000, 0b00011000, 0b00000000, 0b00000000, 0b00111100, 0b00111100],
  '-': [0b00000000, 0b00000000, 0b00000000, 0b00000000, 0b11111111, 0b11111111, 0b11111111, 0b00000000, 0b00000000, 0b00000000, 0b00000000],
  '+': [0b00000000, 0b00011000, 0b00011000, 0b00011000, 0b11111111, 0b11111111, 0b00011000, 0b00011000, 0b00011000, 0b00000000, 0b00000000],
};

export interface GlyphMetrics {
  readonly width: number;
  readonly height: number;
  readonly advance: number;
}

export function getGlyphMetrics(variant: PixelFontVariant): GlyphMetrics {
  if (variant === 'crit_8x11') return { width: 8, height: 11, advance: 9 };
  if (variant === 'bold_5x7') return { width: 5, height: 7, advance: 6 };
  return { width: 3, height: 5, advance: 4 };
}

export function measurePixelTextWidth(
  text: string,
  variant: PixelFontVariant = 'mini_3x5',
  scale = 1,
): number {
  if (text.length === 0) return 0;
  const m = getGlyphMetrics(variant);
  return (text.length * m.advance - (m.advance - m.width)) * scale;
}

export function rasterizeMiniGlyphs(
  text: string,
  startX: number,
  startY: number,
  scale: number,
  onBlock: (x: number, y: number, w: number, h: number) => void,
): void {
  rasterizePixelText(text, startX, startY, 'mini_3x5', scale, onBlock);
}

export function rasterizePixelText(
  text: string,
  startX: number,
  startY: number,
  variant: PixelFontVariant,
  scale: number,
  onBlock: (x: number, y: number, w: number, h: number, rowIdx: number) => void,
): void {
  const upper = text.toUpperCase();
  const m = getGlyphMetrics(variant);
  const step = m.advance * scale;

  for (let i = 0; i < upper.length; i += 1) {
    const ch = upper[i] ?? ' ';
    const gx = startX + i * step;
    if (ch === ' ') continue;

    if (variant === 'crit_8x11') {
      const rows = CRIT_GLYPHS_8X11[ch];
      if (rows) {
        for (let row = 0; row < 11; row += 1) {
          const bits = rows[row] ?? 0;
          if (bits === 0) continue;
          for (let col = 0; col < 8; col += 1) {
            if ((bits & (1 << (7 - col))) !== 0) {
              onBlock(gx + col * scale, startY + row * scale, scale, scale, row);
            }
          }
        }
        continue;
      }
      const fallback = BOLD_GLYPHS_5X7[ch];
      if (!fallback) continue;
      for (let row = 0; row < 7; row += 1) {
        const bits = fallback[row] ?? 0;
        if (bits === 0) continue;
        for (let col = 0; col < 5; col += 1) {
          if ((bits & (1 << (4 - col))) !== 0) {
            onBlock(gx + 1 + col * scale, startY + 2 + row * scale, scale, scale, row);
          }
        }
      }
      continue;
    }

    if (variant === 'bold_5x7') {
      const rows = BOLD_GLYPHS_5X7[ch];
      if (!rows) continue;
      for (let row = 0; row < 7; row += 1) {
        const bits = rows[row] ?? 0;
        if (bits === 0) continue;
        for (let col = 0; col < 5; col += 1) {
          if ((bits & (1 << (4 - col))) !== 0) {
            onBlock(gx + col * scale, startY + row * scale, scale, scale, row);
          }
        }
      }
      continue;
    }

    const rows = MINI_GLYPHS_3X5[ch];
    if (!rows) continue;
    for (let row = 0; row < 5; row += 1) {
      const bits = rows[row] ?? 0;
      if (bits === 0) continue;
      for (let col = 0; col < 3; col += 1) {
        if ((bits & (1 << (2 - col))) !== 0) {
          onBlock(gx + col * scale, startY + row * scale, scale, scale, row);
        }
      }
    }
  }
}
