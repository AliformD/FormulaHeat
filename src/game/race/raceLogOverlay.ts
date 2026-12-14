import { describeEvent, type RaceEvent } from '../../engine/log';

/**
 * The full race log, in a window over the game: one fold per round, and
 * inside it one fold per driver with everything they did. Newest round
 * first and open; older rounds are closed (click to open). It scrolls.
 * A plain HTML window, so scrolling and clicking work like any web page.
 */
export function showRaceLog(events: RaceEvent[], spacesPerLap: number, colors: Map<string, number>): void {
  document.getElementById('fh-race-log')?.remove();
  const shade = document.createElement('div');
  shade.id = 'fh-race-log';
  shade.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;z-index:50;font-family:system-ui,sans-serif';
  const box = document.createElement('div');
  box.style.cssText = 'background:#14181e;border:2px solid #ff5a1f;border-radius:14px;width:min(820px,94vw);height:min(760px,90vh);display:flex;flex-direction:column;color:#f1f3f5';
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid #2c333c';
  head.innerHTML = '<div style="font-size:22px;font-weight:800;flex:1">Race log</div>';
  const button = (text: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.textContent = text;
    b.style.cssText = 'font-size:14px;font-weight:700;padding:6px 14px;border-radius:8px;border:none;cursor:pointer;background:#2c333c;color:#fff';
    b.onclick = onClick;
    head.appendChild(b);
    return b;
  };
  const list = document.createElement('div');
  list.style.cssText = 'overflow-y:auto;padding:10px 18px 18px;flex:1';
  button('Open all', () => list.querySelectorAll('details').forEach((d) => (d.open = true)));
  button('Close all', () => list.querySelectorAll('details').forEach((d) => (d.open = false)));
  button('Close ✕', () => shade.remove());

  // Group: rounds, then drivers in the order they acted.
  type Round = { label: string; race: string[]; drivers: Map<string, string[]> };
  const rounds: Round[] = [{ label: 'Before the start', race: [], drivers: new Map() }];
  for (const e of events) {
    if (e.type === 'round') {
      rounds.push({ label: `Round ${e.round}`, race: [], drivers: new Map() });
      continue;
    }
    const line = describeEvent(e, spacesPerLap);
    if (!line) continue;
    const r = rounds[rounds.length - 1];
    if ('car' in e && typeof e.car === 'string') {
      if (!r.drivers.has(e.car)) r.drivers.set(e.car, []);
      r.drivers.get(e.car)!.push(line);
    } else r.race.push(line);
  }
  const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  rounds
    .filter((r) => r.race.length > 0 || r.drivers.size > 0)
    .reverse()
    .forEach((r, i) => {
      const d = document.createElement('details');
      d.open = i === 0;
      d.style.cssText = 'margin:6px 0;background:#1a1f26;border-radius:10px;padding:6px 12px';
      const count = r.drivers.size;
      d.innerHTML = `<summary style="cursor:pointer;font-weight:800;font-size:16px;padding:4px 0">${esc(r.label)} <span style="color:#8b95a1;font-weight:500;font-size:13px">· ${count} driver${count === 1 ? '' : 's'}</span></summary>`;
      if (r.race.length) {
        const p = document.createElement('div');
        p.style.cssText = 'color:#f5c518;font-size:14px;margin:4px 0 6px';
        p.innerHTML = r.race.map(esc).join('<br>');
        d.appendChild(p);
      }
      for (const [car, lines] of r.drivers) {
        const c = document.createElement('details');
        c.open = i === 0;
        c.style.cssText = 'margin:2px 0 2px 8px';
        const dot = `<span style="display:inline-block;width:10px;height:10px;border-radius:5px;background:${hex(colors.get(car) ?? 0xffffff)};margin-right:6px"></span>`;
        c.innerHTML = `<summary style="cursor:pointer;font-weight:700;font-size:14px">${dot}${esc(car)}</summary><div style="font-size:13px;color:#c9d1d9;line-height:1.5;margin:2px 0 6px 18px">${lines.map(esc).join('<br>')}</div>`;
        d.appendChild(c);
      }
      list.appendChild(d);
    });
  box.append(head, list);
  shade.appendChild(box);
  shade.addEventListener('click', (e) => {
    if (e.target === shade) shade.remove();
  });
  document.body.appendChild(shade);
}
