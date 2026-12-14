import type { Rng } from './random';

/**
 * Made-up driver surnames for the bots. They are common surnames from all
 * over the world, picked so that none of them is a famous racing driver.
 */
export const driverNamePool = [
  'Vega', 'Okafor', 'Lindqvist', 'Moreau', 'Tanaka', 'Rossi', 'Kowalski', 'Haddad', 'Silva', 'Brandt',
  'Nakamura', 'Duarte', 'Fischer', 'Osei', 'Castillo', 'Novak', 'Reyes', 'Larsen', 'Ivanova', 'Achebe',
  'Marchetti', 'Dubois', 'Kaur', 'Sato', 'Varga', 'Holm', 'Petrakis', 'Mendez', 'Quinn', 'Barros',
  'Kim', 'Laurent', 'Ortega', 'Nyberg', 'Falk', 'Ruiz', 'Costa', 'Romano', 'Jansen', 'Bauer',
  'Kovac', 'Horvat', 'Yilmaz', 'Demir', 'Aziz', 'Farah', 'Nunez', 'Pereira', 'Valdez', 'Lindgren',
  'Strand', 'Moretti', 'Conti', 'Greco', 'Ferrara', 'Delgado', 'Navarro', 'Ibarra', 'Keller', 'Ricci',
  'Esposito', 'Galli', 'Fontaine', 'Girard', 'Mercier', 'Lambert', 'Okada', 'Mori', 'Ishida', 'Fujita',
  'Hayashi', 'Park', 'Choi', 'Han', 'Singh', 'Rao', 'Mehta', 'Adeyemi', 'Mensah', 'Owusu',
  'Diallo', 'Sokolova', 'Volkov', 'Orlova', 'Dvorak', 'Svoboda', 'Blom', 'Visser', 'Dekker', 'Murphy',
  'Byrne', 'Walsh', 'Doyle', 'Fraser', 'Munro', 'Hale', 'Sterling', 'Cruz', 'Rojas', 'Fuentes',
];

/** The longest name allowed (so it fits in the standings and on the car tag). */
export const MAX_NAME_LENGTH = 14;

/** Pick `count` different random names, leaving out any in `taken`. */
export function pickNames(count: number, rng: Rng, taken: string[] = []): string[] {
  const free = rng.shuffle(driverNamePool.filter((n) => !taken.includes(n)));
  const out = free.slice(0, count);
  // More bots than names in the pool: number the extra ones.
  for (let i = out.length; i < count; i++) out.push(`Driver ${i + 1}`);
  return out;
}

/**
 * Tidy a typed name: trim it, cut it to the max length, and make it
 * different from the other names (by adding a number). Empty = null.
 */
export function cleanName(name: string, others: string[]): string | null {
  let base = name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
  if (!base) return null;
  if (!others.includes(base)) return base;
  base = base.slice(0, MAX_NAME_LENGTH - 2);
  for (let i = 2; ; i++) if (!others.includes(`${base} ${i}`)) return `${base} ${i}`;
}
