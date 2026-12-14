import { Container, Graphics, Text } from 'pixi.js';
import { trackDataFromFile, type TrackFile } from '../../engine/trackFile';
import { findCrossings, stretch } from '../draw/elevation';
import { besideTrack, buildGeometry, pathDistanceOfSpace, sampleAt, SPACE_LENGTH } from '../draw/trackGeometry';
import { theme } from '../theme';

/**
 * A small drawing of a track that fits in a box: the road, the corners
 * (with their speed), the finish line and the pit side. Used by the track
 * editor and the race setup screen. Much lighter than the full TrackView.
 */
export class TrackPreview extends Container {
  private readonly frame = new Graphics();
  private readonly drawing = new Container();

  constructor(
    private readonly boxW: number,
    private readonly boxH: number,
  ) {
    super();
    this.frame.roundRect(0, 0, boxW, boxH, 14).fill(0x14181e).stroke({ width: 2, color: 0x2c333c });
    this.addChild(this.frame, this.drawing);
  }

  /**
   * Draw this track. `highlight` = a piece number to show in yellow (the one being edited).
   * `open` (track editor): draw every piece at its real size and show where the
   * track ends, instead of stretching it into a closed loop.
   */
  show(file: TrackFile, highlight: number | null = null, open = false): void {
    this.drawing.removeChildren().forEach((c) => c.destroy({ children: true }));
    let geo;
    try {
      geo = buildGeometry(file, SPACE_LENGTH, !open);
    } catch {
      return;
    }
    const { minX, minY, maxX, maxY } = geo.bounds;
    const pad = 46;
    const scale = Math.min((this.boxW - pad * 2) / Math.max(1, maxX - minX), (this.boxH - pad * 2) / Math.max(1, maxY - minY), 1);
    const ox = this.boxW / 2 - ((minX + maxX) / 2) * scale;
    const oy = this.boxH / 2 - ((minY + maxY) / 2) * scale;
    const at = (x: number, y: number) => ({ x: ox + x * scale, y: oy + y * scale });

    // Which piece each space belongs to.
    const pieceOfSpace: number[] = [];
    file.segments.forEach((s, i) => {
      for (let k = 0; k < s.spaces; k++) pieceOfSpace.push(i);
    });

    const road = new Graphics();
    const width = Math.max(6, 60 * scale);
    // Road: one line per space, so corners and the picked piece can have their own color.
    for (let space = 0; space < geo.spaces; space++) {
      const from = geo.spaceStarts[space];
      const to = from + geo.spaceLengths[space];
      const piece = pieceOfSpace[space];
      const color = piece === highlight ? 0xffd23f : file.segments[piece].type === 'corner' ? 0x6b7480 : 0x4a525c;
      const steps = Math.max(2, Math.ceil((to - from) / 8));
      for (let k = 0; k <= steps; k++) {
        const p = sampleAt(geo, Math.min(from + ((to - from) * k) / steps, geo.length - 0.01));
        const q = at(p.x, p.y);
        if (k === 0) road.moveTo(q.x, q.y);
        else road.lineTo(q.x, q.y);
      }
      road.stroke({ width, color, cap: 'round' });
    }
    this.drawing.addChild(road);

    // Bridges: where the track crosses itself, the higher part is drawn on top with grey rails.
    const bridges = new Graphics();
    for (const x of findCrossings(file, geo)) {
      if (x.difference < 0.5) continue;
      const pts = stretch(geo, x.upper - 110, x.upper + 110).map((p) => at(p.x, p.y));
      for (const [w, color] of [[width + 8, 0xb8bec6], [width, 0x5a636e]] as const) {
        bridges.moveTo(pts[0].x, pts[0].y);
        for (const p of pts.slice(1)) bridges.lineTo(p.x, p.y);
        bridges.stroke({ width: w, color, cap: 'butt' });
      }
    }
    this.drawing.addChild(bridges);

    // Space dots, so you can count.
    const dots = new Graphics();
    for (let space = 0; space < geo.spaces; space++) {
      const p = sampleAt(geo, geo.spaceStarts[space]);
      const q = at(p.x, p.y);
      dots.circle(q.x, q.y, Math.max(1.2, width * 0.09)).fill({ color: 0xffffff, alpha: 0.35 });
    }
    this.drawing.addChild(dots);

    // Corner speed signs, beside the corner line.
    const data = trackDataFromFile(file);
    data.corners.forEach((corner) => {
      const d = pathDistanceOfSpace(geo, corner.afterSpace + 1) % geo.length;
      const p = besideTrack(geo, d, -1, 60);
      const q = at(p.x, p.y);
      const sign = new Graphics().circle(0, 0, 13).fill(0xffffff).stroke({ width: 3, color: 0xd62828 });
      const t = new Text({ text: String(corner.speed), style: { fontFamily: theme.font, fontSize: 14, fontWeight: '900', fill: 0x111111 } });
      t.anchor.set(0.5);
      sign.position.set(q.x, q.y);
      t.position.set(q.x, q.y);
      const a = besideTrack(geo, d, -1, 34);
      const b = besideTrack(geo, d, 1, 34);
      const la = at(a.x, a.y);
      const lb = at(b.x, b.y);
      const cl = new Graphics().moveTo(la.x, la.y).lineTo(lb.x, lb.y).stroke({ width: 2, color: 0xd62828 });
      this.drawing.addChild(cl, sign, t);
    });

    // Finish line and an arrow showing which way the cars drive.
    const f0 = besideTrack(geo, 0, -1, 34);
    const f1 = besideTrack(geo, 0, 1, 34);
    const fa = at(f0.x, f0.y);
    const fb = at(f1.x, f1.y);
    this.drawing.addChild(new Graphics().moveTo(fa.x, fa.y).lineTo(fb.x, fb.y).stroke({ width: 4, color: 0xffffff }));
    const arrowAt = sampleAt(geo, geo.spaceStarts[Math.min(2, geo.spaces - 1)]);
    const aq = at(arrowAt.x, arrowAt.y);
    const arrow = new Graphics().poly([10, 0, -6, -7, -6, 7]).fill(theme.colors.accent);
    arrow.position.set(aq.x, aq.y);
    arrow.rotation = arrowAt.angle;
    this.drawing.addChild(arrow);

    // Open track (editor): an arrow where the next piece will go, and a dotted line back to the start.
    const joined = !open || geo.gap <= SPACE_LENGTH * 1.5;
    if (open && !joined) {
      const e = at(geo.end.x, geo.end.y);
      const s0 = at(0, 0);
      const dots = new Graphics();
      const n = Math.max(2, Math.floor(Math.hypot(e.x - s0.x, e.y - s0.y) / 10));
      for (let k = 1; k < n; k++) dots.circle(e.x + ((s0.x - e.x) * k) / n, e.y + ((s0.y - e.y) * k) / n, 2).fill({ color: 0xff8a80, alpha: 0.8 });
      const endArrow = new Graphics().poly([16, 0, -8, -11, -8, 11]).fill(0xffd23f).stroke({ width: 2, color: 0x111111 });
      endArrow.position.set(e.x, e.y);
      endArrow.rotation = geo.end.angle;
      const label = new Text({ text: 'next piece', style: { fontFamily: theme.font, fontSize: 13, fontWeight: '700', fill: 0xffd23f } });
      label.anchor.set(0.5, 1);
      label.position.set(e.x, e.y - 14);
      this.drawing.addChild(dots, endArrow, label);
    }

    // Pit lane: a dashed line beside the track from the entry to the exit.
    if (file.pit && joined) {
      const side = file.pit.side === 'right' ? 1 : -1;
      const pit = new Graphics();
      const from = pathDistanceOfSpace(geo, file.pit.entryAfterSpace + 1) % geo.length;
      const to = pathDistanceOfSpace(geo, file.pit.exitSpace) + geo.length;
      for (let d = from; d < to; d += 14) {
        const p = besideTrack(geo, d % geo.length, side, 48);
        const q = at(p.x, p.y);
        pit.circle(q.x, q.y, 2).fill(0x4cc9f0);
      }
      this.drawing.addChild(pit);
    }
  }
}
