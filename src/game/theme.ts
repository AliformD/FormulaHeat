/** Colors and fonts used across the game, kept in one place. */
export const theme = {
  font: "'Titillium Web', system-ui, sans-serif",
  colors: {
    background: 0x12161b,
    grass: 0x17241c,
    asphalt: 0x30353d,
    trackEdge: 0xe9edf2,
    kerbRed: 0xd8342a,
    kerbWhite: 0xf2f2f2,
    text: 0xe9edf2,
    textDim: 0x8c96a3,
    accent: 0xff5a1f, // "heat" orange
    panel: 0x0c0f13,
  },
  /** Every screen is laid out on this size, then scaled to fit the window. */
  designWidth: 1600,
  designHeight: 900,
} as const;

/** Team colors for cars. Original colors, not real team liveries. */
export const carColors = [
  0xff5a1f, 0x2f8cff, 0xf5c518, 0x2ec27e, 0xb06cff, 0xf2f2f2, 0xff3b6b, 0x00c2c7, 0x8bd448, 0xff9f1c,
  0x5b6cff, 0xc0c7d0, 0x9c27b0, 0x00897b, 0xd4a373, 0xe63946, 0x48cae4, 0x6a994e, 0xffd6a5, 0x3d3d3d,
] as const;
