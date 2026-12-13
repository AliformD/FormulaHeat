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
export const carColors = [0xff5a1f, 0x2f8cff, 0xf5c518, 0x2ec27e, 0xb06cff, 0xf2f2f2] as const;
