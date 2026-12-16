import { Container, Graphics, Text } from 'pixi.js';
import { sound } from '../audio/sound';
import { songs } from '../audio/music';
import { saveSettings, settings, type BotSpeed } from '../settings';
import { theme } from '../theme';
import { Button } from '../ui/Button';
import { Stepper } from '../ui/Stepper';

const percents = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const pct = (v: number) => `${Math.round(v * 100)}%`;
const near = (list: number[], v: number) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

/**
 * The settings window. Shows on top of whatever screen opened it.
 * Changes are saved in the browser straight away.
 */
export class SettingsPanel extends Container {
  constructor(onClose: () => void) {
    super();
    const c = theme.colors;
    const shade = new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill({ color: 0x000000, alpha: 0.7 });
    shade.eventMode = 'static';
    const w = 760;
    const h = 700;
    const x = (theme.designWidth - w) / 2;
    const y = (theme.designHeight - h) / 2;
    const box = new Graphics().roundRect(x, y, w, h, 18).fill(c.panel).stroke({ width: 3, color: c.accent });
    const title = new Text({ text: 'Settings', style: { fontFamily: theme.font, fontSize: 44, fontWeight: '900', fill: c.text } });
    title.position.set(x + 40, y + 28);
    this.addChild(shade, box, title);

    const changed = () => {
      saveSettings();
      sound.applyVolumes();
    };
    const rows = [
      new Stepper('Master volume', percents, near(percents, settings.masterVolume), pct, (v) => {
        settings.masterVolume = v;
        changed();
      }, 680),
      new Stepper('Music volume', percents, near(percents, settings.musicVolume), pct, (v) => {
        settings.musicVolume = v;
        changed();
      }, 680),
      new Stepper('Race music', ['shuffle', ...songs.map((m) => m.id)], settings.raceMusic, (v) => (v === 'shuffle' ? 'Shuffle all' : (songs.find((m) => m.id === v)?.name ?? v)), (v) => {
        settings.raceMusic = v;
        changed();
        sound.refreshRaceMusic();
      }, 680),
      new Stepper('Effects volume', percents, near(percents, settings.effectsVolume), pct, (v) => {
        settings.effectsVolume = v;
        changed();
        sound.play('cardFlip');
      }, 680),
      new Stepper('Animation speed', [0.5, 0.75, 1, 1.5, 2, 3], near([0.5, 0.75, 1, 1.5, 2, 3], settings.animationSpeed), (v) => `${v}x`, (v) => {
        settings.animationSpeed = v;
        changed();
      }, 680),
      new Stepper<BotSpeed>('Bot turns', ['normal', 'fast', 'instant'], settings.botSpeed, (v) => v[0].toUpperCase() + v.slice(1), (v) => {
        settings.botSpeed = v;
        changed();
      }, 680),
      new Stepper('Name tags on cars', [true, false], settings.carTags, (v) => (v ? 'On' : 'Off'), (v) => {
        settings.carTags = v;
        changed();
      }, 680),
    ];
    rows.forEach((r, i) => {
      r.position.set(x + 40, y + 110 + i * 68);
      this.addChild(r);
    });

    const full = new Button({
      label: 'Fullscreen on/off',
      width: 300,
      height: 54,
      fontSize: 20,
      center: true,
      onClick: () => {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen?.().catch(() => {});
      },
    });
    full.position.set(x + 40, y + h - 90);
    const close = new Button({ label: 'Done', width: 200, height: 54, fontSize: 22, center: true, primary: true, onClick: () => {
      sound.endMusicPreview();
      this.destroy({ children: true });
      onClose();
    } });
    close.position.set(x + w - 240, y + h - 90);
    this.addChild(full, close);
  }
}
