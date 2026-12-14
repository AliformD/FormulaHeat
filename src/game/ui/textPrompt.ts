/**
 * Ask for some text with a small box over the game (a real HTML text box,
 * so typing, copy and paste all work normally). Resolves with the text,
 * or null if the player pressed Cancel / Escape.
 */
export function askText(title: string, initial = '', options: { multiline?: boolean; okLabel?: string; readOnly?: boolean } = {}): Promise<string | null> {
  return new Promise((resolve) => {
    const shade = document.createElement('div');
    shade.style.cssText =
      'position:fixed;inset:0;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;z-index:50;font-family:system-ui,sans-serif';
    const box = document.createElement('div');
    box.style.cssText = 'background:#1a1f26;border:2px solid #2c333c;border-radius:12px;padding:20px;width:min(560px,90vw);color:#f1f3f5';
    const label = document.createElement('div');
    label.textContent = title;
    label.style.cssText = 'font-size:18px;font-weight:700;margin-bottom:12px';
    const field = options.multiline ? document.createElement('textarea') : document.createElement('input');
    field.value = initial;
    field.readOnly = options.readOnly ?? false;
    field.style.cssText = `width:100%;box-sizing:border-box;font-size:16px;padding:8px;border-radius:8px;border:1px solid #444;background:#0f1216;color:#f1f3f5;${options.multiline ? 'height:280px;font-family:monospace;font-size:12px' : ''}`;
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;margin-top:14px';
    const button = (text: string, primary: boolean, onClick: () => void) => {
      const b = document.createElement('button');
      b.textContent = text;
      b.style.cssText = `font-size:16px;font-weight:700;padding:8px 18px;border-radius:8px;border:none;cursor:pointer;background:${primary ? '#e63946' : '#2c333c'};color:#fff`;
      b.onclick = onClick;
      row.appendChild(b);
      return b;
    };
    const close = (value: string | null) => {
      shade.remove();
      resolve(value);
    };
    if (!options.readOnly) button('Cancel', false, () => close(null));
    button(options.okLabel ?? 'OK', true, () => close(options.readOnly ? null : field.value));
    field.addEventListener('keydown', (e) => {
      const ev = e as KeyboardEvent;
      if (ev.key === 'Escape') close(null);
      if (ev.key === 'Enter' && !options.multiline) close(field.value);
    });
    box.append(label, field, row);
    shade.appendChild(box);
    document.body.appendChild(shade);
    field.focus();
    if (field instanceof HTMLInputElement || options.readOnly) field.select();
  });
}
