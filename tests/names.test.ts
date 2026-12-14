import { describe, expect, it } from 'vitest';
import { cleanName, driverNamePool, MAX_NAME_LENGTH, pickNames } from '../src/engine/names';
import { createRng } from '../src/engine/random';

describe('driver names', () => {
  it('picks different random names, never ones already taken', () => {
    const names = pickNames(20, createRng(4), ['Vega']);
    expect(new Set(names).size).toBe(20);
    expect(names).not.toContain('Vega');
    expect(pickNames(20, createRng(5))).not.toEqual(pickNames(20, createRng(6)));
  });

  it('has no duplicates in the pool', () => {
    expect(new Set(driverNamePool).size).toBe(driverNamePool.length);
  });

  it('cleans typed names: trims, cuts to length, and keeps them different', () => {
    expect(cleanName('  Speedy   Sam ', [])).toBe('Speedy Sam');
    expect(cleanName('   ', [])).toBeNull();
    expect(cleanName('A very very long driver name', [])!.length).toBeLessThanOrEqual(MAX_NAME_LENGTH);
    expect(cleanName('Vega', ['Vega'])).toBe('Vega 2');
    expect(cleanName('Vega', ['Vega', 'Vega 2'])).toBe('Vega 3');
  });
});
