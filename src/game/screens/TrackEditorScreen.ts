import { lapChoices } from '../../engine/race';
import { Container, Graphics, Text } from 'pixi.js';
import type { Game } from '../Game';
import {
  autoPit,
  copyTrack,
  cornerSpeeds,
  defaultPiece,
  deleteCustomTrack,
  editorLimits,
  editorProblems,
  emptyTrack,
  loadCustomTracks,
  loadEditorDraft,
  newTrack,
  saveCustomTrack,
  saveEditorDraft,
  setCornerSpeed,
  setPieceSpaces,
  switchPieceType,
  trackFromJson,
  trackSpaces,
  trackToJson,
  turnAngles,
} from '../../engine/trackEditor';
import type { Scenery, Segment, TrackFile } from '../../engine/trackFile';
import { closeLoop, closureProblems, isClosed, layoutWarnings, openGap } from '../editor/layout';
import { TrackPreview } from '../editor/TrackPreview';
import { DrawPad } from '../editor/DrawPad';
import { buildGeometry, cornerDrawLength, sampleAt, SPACE_LENGTH } from '../draw/trackGeometry';
import { builtInTracks, defaultSetup, newSeed, refreshTracks } from '../race/raceSetup';
import { theme } from '../theme';
import { Button } from '../ui/Button';
import { Stepper } from '../ui/Stepper';
import { askText } from '../ui/textPrompt';
import { RaceScreen } from './RaceScreen';
import { Screen } from './Screen';
import { TitleScreen } from './TitleScreen';

type PitChoice = 'right' | 'left' | 'none';
type Ground = NonNullable<Scenery['ground']>;

const LIST_ROWS = 20;
const ROW_H = 31;

/**
 * Track editor: build a track from pieces (straights and corners), see it
 * drawn as you go, check it, save it, and take it for a test drive.
 * Saved tracks show up in every track list (single race, Grand Prix, season).
 */
/** " · ▲2" for a raised piece, " · ▼1" for a lowered one, nothing on the ground. */
function heightTag(h: number | undefined): string {
  if (!h) return '';
  return h > 0 ? ` · ▲${h}` : ` · ▼${-h}`;
}

/** A direction in words: 0 = right (east), 90 = down (south). */
function compass(deg: number): string {
  const names = ['right →', 'down-right ↘', 'down ↓', 'down-left ↙', 'left ←', 'up-left ↖', 'up ↑', 'up-right ↗'];
  const nearest = names[Math.round(deg / 45) % 8];
  return deg % 45 === 0 ? nearest : `${deg}° (about ${nearest})`;
}

export class TrackEditorScreen extends Screen {
  private track: TrackFile;
  private selected = 0;
  private listTop = 0;
  /** True once the track has changes that aren't saved. */
  private dirty = false;
  private readonly undoStack: TrackFile[] = [];
  /** The last track picked in "Start from", so the arrows keep stepping from it. */
  private openPick = 'new';

  private readonly settingsBox = new Container();
  private readonly pieceBox = new Container();
  private readonly listBox = new Container();
  private readonly preview = new TrackPreview(650, 520);
  private readonly stats: Text;
  private readonly problemsText: Text;
  private readonly toast: Text;
  private toastMs = 0;

  /**
   * Open the editor. With no track given, it opens the track you were working
   * on last time (saved or not), or a blank one.
   */
  constructor(start?: TrackFile, startDirty = false) {
    super();
    const draft = start ? null : loadEditorDraft();
    this.track = start ? copyTrack(start) : draft ? copyTrack(draft.track) : emptyTrack();
    this.dirty = start ? startDirty : (draft?.dirty ?? false);
    const c = theme.colors;
    this.addChild(new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill(c.background));
    const title = new Text({ text: 'Track editor', style: { fontFamily: theme.font, fontSize: 40, fontWeight: '900', fill: c.text } });
    title.position.set(40, 22);
    this.addChild(title);

    this.settingsBox.position.set(40, 84);
    this.pieceBox.position.set(40, 440);
    this.listBox.position.set(590, 84);
    this.preview.position.set(910, 84);
    this.addChild(this.settingsBox, this.pieceBox, this.listBox, this.preview);

    this.stats = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 20, fontWeight: '700', fill: c.text } });
    this.stats.position.set(910, 616);
    this.problemsText = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 18, fill: 0xff8a80, wordWrap: true, wordWrapWidth: 650, lineHeight: 25 } });
    this.problemsText.position.set(910, 650);
    this.toast = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 20, fontWeight: '700', fill: 0x7ee081, wordWrap: true, wordWrapWidth: 640, align: 'center' } });
    this.toast.anchor.set(0.5);
    this.toast.position.set(1235, 776);
    this.addChild(this.stats, this.problemsText, this.toast);

    const bottom: [string, () => void, boolean?][] = [
      ['Close the loop', () => this.close()],
      ['Undo', () => this.undo()],
      ['Save', () => this.save(), true],
      ['Test drive', () => this.testDrive(), true],
      ['Copy as text', () => void askText('Track file (copy this text to share or keep the track):', trackToJson(this.track), { multiline: true, readOnly: true, okLabel: 'Close' })],
      ['Paste a track', () => void this.paste()],
      ['Delete', () => this.remove()],
      ['Back', () => this.back()],
    ];
    bottom.forEach(([label, onClick, primary], i) => {
      const b = new Button({ label, onClick, primary, width: 180, height: 54, fontSize: 21, center: true });
      b.position.set(40 + i * 192, 820);
      this.addChild(b);
    });

    this.refresh();
    if (draft) this.say('Picked up where you left off.');
  }

  override update(deltaMs: number): void {
    if (this.toastMs > 0) {
      this.toastMs -= deltaMs;
      this.toast.alpha = Math.min(1, this.toastMs / 400);
    }
  }

  private say(text: string, good = true): void {
    this.toast.text = text;
    this.toast.style.fill = good ? 0x7ee081 : 0xff8a80;
    this.toastMs = 2600;
    this.toast.alpha = 1;
  }

  /** Replace the track with a changed copy, and redraw everything. */
  private change(next: TrackFile): void {
    this.undoStack.push(this.track);
    if (this.undoStack.length > 60) this.undoStack.shift();
    const wasClosed = isClosed(this.track);
    // Keep the pit lane at the end of the lap when the length changes.
    if (next.pit) next = { ...next, pit: { ...autoPit(next).pit!, side: next.pit.side } };
    if (!wasClosed && isClosed(next)) {
      if (!next.pit) next = autoPit(next);
      this.say('The loop is closed! Ready to test drive.');
    }
    this.track = next;
    this.dirty = true;
    this.selected = Math.min(this.selected, this.track.segments.length - 1);
    this.refresh();
  }

  /** How long a corner is drawn right now, in spaces. */
  private drawnLength(seg: Segment): number {
    return seg.type === 'corner' ? cornerDrawLength(seg) / SPACE_LENGTH : seg.spaces;
  }

  /** Change the picked piece. */
  private editPiece(fn: (seg: Segment) => Segment): void {
    const next = copyTrack(this.track);
    next.segments[this.selected] = fn(next.segments[this.selected]);
    this.change(next);
  }

  private undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) {
      this.say('Nothing to undo.', false);
      return;
    }
    this.track = prev;
    this.dirty = true;
    this.selected = Math.min(this.selected, this.track.segments.length - 1);
    this.refresh();
  }

  /** Everything that stops this track being raced. */
  private blockingProblems(): string[] {
    const rules = editorProblems(this.track, builtInTracks.map((b) => b.id)).filter((p) => !p.includes('360'));
    return [...closureProblems(this.track), ...rules];
  }

  private refresh(): void {
    // Keep the open track, so a test drive or a quit never loses it.
    saveEditorDraft({ track: this.track, dirty: this.dirty });
    this.buildSettings();
    this.buildPieceEditor();
    this.buildList();
    this.preview.show(this.track, this.selected, true);
    const t = this.track;
    const corners = t.segments.filter((s) => s.type === 'corner').length;
    const closed = isClosed(t);
    const where = closed ? 'loop closed ✓' : `end is ${openGap(t).toFixed(1)} spaces from the start`;
    this.stats.text = `${trackSpaces(t)} spaces · ${corners} corners · ${where}${this.dirty ? '  · not saved' : ''}`;
    const problems = [...this.blockingProblems(), ...(closed ? layoutWarnings(t) : [])];
    this.problemsText.style.fill = problems.length ? 0xff8a80 : 0x7ee081;
    this.problemsText.text = problems.length ? problems.slice(0, 5).map((p) => `• ${p}`).join('\n') : 'Ready to race!';
  }

  // ---------- Left column: the track's own settings ----------

  private buildSettings(): void {
    this.settingsBox.removeChildren().forEach((c) => c.destroy({ children: true }));
    const t = this.track;
    const w = 520;
    const name = new Button({ label: `Name: ${t.name}`, width: w, height: 56, fontSize: 22, onClick: () => void this.rename() });
    this.settingsBox.addChild(name);

    const oval = { ...newTrack('template-oval'), name: 'Simple oval' };
    const choices = [oval, ...builtInTracks, ...loadCustomTracks()];
    const open = new Stepper<string>(
      'Start from',
      ['new', ...choices.map((c) => c.id)],
      this.openPick,
      (id) => choices.find((c) => c.id === id)?.name ?? 'Pick a track...',
      (id) => {
        this.openPick = id;
        const v = choices.find((c) => c.id === id);
        if (!v) return;
        const isBuiltIn = builtInTracks.includes(v) || v === oval;
        const copy = isBuiltIn ? copyTrack(v, `custom-${Date.now().toString(36)}`) : copyTrack(v);
        if (isBuiltIn) copy.name = v === oval ? 'My Track' : `${v.name} (my copy)`;
        this.undoStack.push(this.track);
        this.track = copy;
        this.selected = 0;
        this.listTop = 0;
        this.dirty = isBuiltIn;
        this.refresh();
      },
      w,
    );
    open.position.set(0, 60);

    const laps = new Stepper('Laps', lapChoices, t.defaultLaps, (n) => String(n), (n) => this.change({ ...copyTrack(t), defaultLaps: n }), w);
    laps.position.set(0, 120);
    const pitNow: PitChoice = t.pit ? t.pit.side : 'none';
    const pit = new Stepper<PitChoice>('Pit lane', ['right', 'left', 'none'], pitNow, (p) => (p === 'none' ? 'None' : `On the ${p}`), (p) => {
      if (p === 'none') {
        const next = copyTrack(t);
        delete next.pit;
        this.change(next);
      } else {
        const next = autoPit(t);
        next.pit!.side = p;
        this.change(next);
      }
    }, w);
    pit.position.set(0, 180);
    const ground = new Stepper<Ground>('Ground', ['grass', 'desert', 'snow', 'city'], t.scenery?.ground ?? 'grass', (g) => g[0].toUpperCase() + g.slice(1), (g) => {
      const next = copyTrack(t);
      next.scenery = { ...(next.scenery ?? {}), ground: g };
      this.change(next);
    }, w);
    ground.position.set(0, 240);
    this.settingsBox.addChild(open, laps, pit, ground);

    const fresh = new Button({ label: 'New track', width: 166, height: 46, fontSize: 19, center: true, onClick: () => {
      this.undoStack.push(this.track);
      this.track = emptyTrack();
      this.selected = 0;
      this.listTop = 0;
      this.dirty = false;
      this.refresh();
    } });
    fresh.position.set(0, 300);
    const draw = new Button({ label: 'Draw a track ✏', width: 166, height: 46, fontSize: 19, center: true, primary: true, onClick: () => this.openDrawPad() });
    draw.position.set(177, 300);
    this.settingsBox.addChild(draw);
    const pitFix = new Button({ label: 'Reset pit lane', width: 166, height: 46, fontSize: 19, center: true, onClick: () => this.change(autoPit(this.track)) });
    pitFix.position.set(354, 300);
    pitFix.enabled = !!t.pit;
    this.settingsBox.addChild(fresh, pitFix);
  }

  // ---------- Left column, lower part: the picked piece ----------

  private buildPieceEditor(): void {
    this.pieceBox.removeChildren().forEach((c) => c.destroy({ children: true }));
    const w = 520;
    const seg = this.track.segments[this.selected];
    const head = new Text({
      text: `Piece ${this.selected + 1} of ${this.track.segments.length}${this.selected === 0 ? ' (the finish straight)' : ''}`,
      style: { fontFamily: theme.font, fontSize: 24, fontWeight: '800', fill: theme.colors.accent },
    });
    this.pieceBox.addChild(head);
    if (!seg) return;

    const rows: Container[] = [];
    if (this.selected === 0) {
      // The finish straight stays a straight, but you can turn the whole track.
      const headings = Array.from({ length: 24 }, (_, i) => i * 15);
      const now = (((this.track.startHeading ?? 0) % 360) + 360) % 360;
      rows.push(new Stepper('Start points', headings, now - (now % 15), (d) => compass(d), (d) => this.change({ ...copyTrack(this.track), startHeading: d }), w));
    } else rows.push(new Stepper<Segment['type']>('Type', ['straight', 'corner'], seg.type, (v) => (v === 'straight' ? 'Straight' : 'Corner'), () => this.editPiece(switchPieceType), w));
    const spaceValues = Array.from({ length: editorLimits.maxPieceSpaces }, (_, i) => i + 1);
    // Spaces and height share a row.
    const half = (w - 10) / 2;
    const sizeRow = new Container();
    const spacesStep = new Stepper('Spaces', spaceValues, seg.spaces, (n) => String(n), (n) => this.editPiece((s) => setPieceSpaces(s, n, this.drawnLength(s))), half);
    const heights = [-3, -2, -1, 0, 1, 2, 3];
    const heightStep = new Stepper('Height', heights, seg.height ?? 0, (h) => (h > 0 ? `+${h}` : String(h)), (h) => {
      this.editPiece((s) => {
        const out: Segment = { ...s, height: h };
        if (h === 0) delete out.height;
        return out;
      });
      this.say(h === 0 ? 'Back on the ground.' : `Height ${h > 0 ? '+' : ''}${h}: only for looks. Raise one part to make a bridge where the track crosses itself.`);
    }, half);
    heightStep.position.set(half + 10, 0);
    sizeRow.addChild(spacesStep, heightStep);
    rows.push(sizeRow);
    if (seg.type === 'corner') {
      rows.push(new Stepper('Turn', turnAngles, seg.turn, (a) => `${Math.abs(a)}° ${a > 0 ? 'right' : 'left'}`, (a) => this.editPiece((s) => ({ ...s, turn: a }) as Segment), w));
      // The speed limit is only a rule: it never changes the corner's size or spaces.
      rows.push(new Stepper('Speed limit', cornerSpeeds, seg.speed, (n) => String(n), (n) => this.editPiece((s) => (s.type === 'corner' ? setCornerSpeed(s, n, this.drawnLength(s)) : s)), w));
    }
    rows.forEach((r, i) => {
      r.position.set(0, 36 + i * 60);
      this.pieceBox.addChild(r);
    });

    // New pieces go after the picked one (pick the last piece to keep building forward).
    const y = 36 + 4 * 60;
    const small = (label: string, x: number, row: number, onClick: () => void, enabled = true) => {
      const b = new Button({ label, width: 166, height: 44, fontSize: 18, center: true, onClick });
      b.position.set(x, y + row * 50);
      b.enabled = enabled;
      this.pieceBox.addChild(b);
    };
    const n = this.track.segments.length;
    const roomForMore = n < editorLimits.maxPieces;
    small('+ Straight', 0, 0, () => this.insert('straight'), roomForMore);
    small('+ Left turn ↰', 177, 0, () => this.insert('corner', true), roomForMore);
    small('+ Right turn ↱', 354, 0, () => this.insert('corner'), roomForMore);
    small('Move ▲', 0, 1, () => this.move(-1), this.selected > 1);
    small('Move ▼', 177, 1, () => this.move(1), this.selected > 0 && this.selected < n - 1);
    small('Remove', 354, 1, () => this.removePiece(), n > 1 && this.selected > 0);
    // Any long straight can become the finish straight (the start line moves there).
    if (seg.type === 'straight' && this.selected > 0 && this.selected < n - 1) {
      const startHere = new Button({ label: seg.spaces >= 8 ? 'Put the start line on this straight' : 'Start line needs a straight of 8+ spaces', width: 520, height: 44, fontSize: 18, center: true, onClick: () => this.startHere() });
      startHere.position.set(0, 36 + 2 * 60 + 8);
      startHere.enabled = seg.spaces >= 8;
      this.pieceBox.addChild(startHere);
    }
  }

  /** Move the start line to the picked straight: it splits into the grid (end of lap) and the finish straight (start). */
  private startHere(): void {
    const seg = this.track.segments[this.selected];
    if (!seg || seg.type !== 'straight' || seg.spaces < 8 || this.selected === 0) return;
    const next = copyTrack(this.track);
    const segs = next.segments;
    // Today's grid + finish straights join back into one straight.
    const last = segs[segs.length - 1];
    const joined: Segment[] = [...segs.slice(1, -1)];
    if (last.type === 'straight' && segs[0].type === 'straight') joined.push({ type: 'straight', spaces: Math.min(20, last.spaces + segs[0].spaces) });
    else joined.push(last, segs[0]);
    // The picked straight is at index selected-1 in `joined`.
    const at = this.selected - 1;
    const grid = Math.floor(seg.spaces / 2);
    const finish = seg.spaces - grid;
    const pieces = [{ type: 'straight', spaces: finish } as Segment, ...joined.slice(at + 1), ...joined.slice(0, at), { type: 'straight', spaces: grid } as Segment];
    // Point the start the way the picked straight pointed, so the track stays where it was.
    const g = buildGeometry(this.track, SPACE_LENGTH, false);
    const spaceIndex = this.track.segments.slice(0, this.selected).reduce((a, s2) => a + s2.spaces, 0);
    const angle = sampleAt(g, g.spaceStarts[Math.min(spaceIndex, g.spaces - 1)]).angle;
    next.segments = pieces;
    next.startHeading = (Math.round((angle * 180) / Math.PI / 15) * 15 + 360) % 360;
    this.selected = 0;
    this.listTop = 0;
    this.change(autoPit(next));
    this.say('The start line moved to that straight.');
  }

  private insert(type: Segment['type'], left = false): void {
    const next = copyTrack(this.track);
    next.segments.splice(this.selected + 1, 0, defaultPiece(type, left));
    this.selected += 1;
    this.keepPitOnTrack(next);
    this.change(next);
    this.scrollToSelected();
  }

  private removePiece(): void {
    if (this.selected === 0) return;
    const next = copyTrack(this.track);
    next.segments.splice(this.selected, 1);
    this.selected -= 1;
    this.keepPitOnTrack(next);
    this.change(next);
  }

  private move(dir: -1 | 1): void {
    const to = this.selected + dir;
    if (to < 1 || to >= this.track.segments.length) return;
    const next = copyTrack(this.track);
    [next.segments[this.selected], next.segments[to]] = [next.segments[to], next.segments[this.selected]];
    this.selected = to;
    this.change(next);
  }

  /** After the length changes, move the pit lane so it still sits at the end of the lap. */
  private keepPitOnTrack(next: TrackFile): void {
    if (next.pit) next.pit = autoPit(next).pit;
  }

  // ---------- Middle column: the list of pieces ----------

  private buildList(): void {
    this.listBox.removeChildren().forEach((c) => c.destroy({ children: true }));
    const w = 300;
    const head = new Text({ text: 'Pieces (click to edit)', style: { fontFamily: theme.font, fontSize: 20, fontWeight: '700', fill: theme.colors.textDim } });
    this.listBox.addChild(head);
    const segs = this.track.segments;
    this.listTop = Math.max(0, Math.min(this.listTop, segs.length - LIST_ROWS));
    let space = 0;
    const startSpace: number[] = [];
    for (const s of segs) {
      startSpace.push(space);
      space += s.spaces;
    }
    for (let row = 0; row < LIST_ROWS; row++) {
      const i = this.listTop + row;
      const seg = segs[i];
      if (!seg) break;
      const picked = i === this.selected;
      const item = new Container();
      const bg = new Graphics().roundRect(0, 0, w, ROW_H - 4, 6).fill(picked ? 0x3a2a12 : 0x1a1f26).stroke({ width: 2, color: picked ? 0xffd23f : 0x2c333c });
      const label =
        seg.type === 'straight'
          ? `${i + 1}. Straight · ${seg.spaces}${heightTag(seg.height)}`
          : `${i + 1}. Corner · ${seg.spaces} · ${Math.abs(seg.turn)}°${seg.turn > 0 ? 'R' : 'L'} · speed ${seg.speed}${heightTag(seg.height)}`;
      const t = new Text({ text: label, style: { fontFamily: theme.font, fontSize: 16, fontWeight: picked ? '800' : '600', fill: seg.type === 'corner' ? 0xffc9a8 : theme.colors.text } });
      t.position.set(10, 4);
      const at = new Text({ text: `#${startSpace[i]}`, style: { fontFamily: theme.font, fontSize: 13, fill: theme.colors.textDim } });
      at.anchor.set(1, 0);
      at.position.set(w - 8, 6);
      item.addChild(bg, t, at);
      item.position.set(0, 34 + row * ROW_H);
      item.eventMode = 'static';
      item.cursor = 'pointer';
      item.on('pointertap', () => {
        this.selected = i;
        this.refresh();
      });
      this.listBox.addChild(item);
    }
    if (segs.length > LIST_ROWS) {
      const scroll = (label: string, y: number, dir: number) => {
        const b = new Button({ label, width: 146, height: 36, fontSize: 16, center: true, onClick: () => {
          this.listTop += dir * 5;
          this.buildList();
        } });
        b.position.set(dir < 0 ? 0 : 154, y);
        this.listBox.addChild(b);
      };
      scroll('▲ Up', 34 + LIST_ROWS * ROW_H + 4, -1);
      scroll('▼ Down', 34 + LIST_ROWS * ROW_H + 4, 1);
    }
  }

  private scrollToSelected(): void {
    if (this.selected < this.listTop) this.listTop = this.selected;
    if (this.selected >= this.listTop + LIST_ROWS) this.listTop = this.selected - LIST_ROWS + 1;
    this.buildList();
  }

  // ---------- Bottom buttons ----------

  private async rename(): Promise<void> {
    const name = await askText('Track name:', this.track.name);
    if (name === null || !name.trim()) return;
    this.change({ ...copyTrack(this.track), name: name.trim().slice(0, 40) });
  }

  /** "Draw a track": a drawing area; the drawing becomes track pieces. */
  private openDrawPad(): void {
    const pad = new DrawPad(
      (made) => {
        made.id = this.track.id;
        // (Removed a moment later: we're still inside the pad's own mouse event.)
        setTimeout(() => pad.destroy({ children: true }), 0);
        this.selected = 0;
        this.listTop = 0;
        this.change(made);
        this.say(isClosed(made) ? 'Track made from your drawing! Change corner speeds and lengths as you like.' : 'Track made. Press "Close the loop" to join it up.');
      },
      () => setTimeout(() => pad.destroy({ children: true }), 0),
    );
    this.addChild(pad);
  }

  /** Change straight lengths (and corner angles a little) so the end meets the start. */
  private close(): void {
    if (isClosed(this.track)) {
      this.say('The loop is already closed.');
      return;
    }
    const closed = closeLoop(this.track);
    if (!closed) {
      this.say("Can't close it by changing straights. Add or change corners so the end points back at the start.", false);
      return;
    }
    this.change(closed);
    this.say('Loop closed by changing straight lengths.');
  }

  private save(): void {
    if (this.blockingProblems().length) {
      this.say('Fix the problems in red first.', false);
      return;
    }
    if (!saveCustomTrack(this.track)) {
      this.say('This browser would not save the track.', false);
      return;
    }
    refreshTracks();
    this.dirty = false;
    this.refresh();
    this.say(`Saved. "${this.track.name}" is now in the track lists.`);
  }

  private testDrive(): void {
    if (this.blockingProblems().length) {
      this.say('Fix the problems in red first.', false);
      return;
    }
    const track = copyTrack(this.track);
    const wasDirty = this.dirty;
    const setup = {
      ...defaultSetup(),
      track,
      laps: 1,
      bots: 3,
      weather: 'dry' as const,
      upgrades: 'off' as const,
      seed: newSeed(),
      onFinish: (game: Game) => game.show(new TrackEditorScreen(track, wasDirty)),
      backToEditor: (game: Game) => game.show(new TrackEditorScreen(track, wasDirty)),
    };
    this.game.show(new RaceScreen(setup));
  }

  private async paste(): Promise<void> {
    const text = await askText('Paste a track file here:', '', { multiline: true, okLabel: 'Load' });
    if (text === null) return;
    const result = trackFromJson(text);
    if (typeof result === 'string') {
      this.say(result, false);
      return;
    }
    if (builtInTracks.some((b) => b.id === result.id)) result.id = `custom-${Date.now().toString(36)}`;
    this.track = copyTrack(result);
    this.selected = 0;
    this.listTop = 0;
    this.dirty = true;
    this.refresh();
    this.say('Track loaded. Save it to keep it.');
  }

  private remove(): void {
    const saved = loadCustomTracks().some((t) => t.id === this.track.id);
    if (!saved) {
      this.say('This track is not saved, so there is nothing to delete.', false);
      return;
    }
    deleteCustomTrack(this.track.id);
    refreshTracks();
    this.dirty = true;
    this.refresh();
    this.say('Deleted from your saved tracks (still open here).');
  }

  private back(): void {
    this.game.show(new TitleScreen());
  }
}
