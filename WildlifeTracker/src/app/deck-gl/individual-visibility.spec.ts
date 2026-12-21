import { describe, expect, it } from 'vitest';
import { allHidden, everyoneHidden, groupToggled, isolated, toggled } from './individual-visibility';

describe('toggled', () => {
  it('hides a visible animal and shows a hidden one', () => {
    expect([...toggled(new Set(), 'a')]).toEqual(['a']);
    expect([...toggled(new Set(['a', 'b']), 'a')]).toEqual(['b']);
  });

  it('does not change the set it was given', () => {
    const hidden = new Set(['a']);
    toggled(hidden, 'b');
    expect([...hidden]).toEqual(['a']);
  });
});

describe('isolated', () => {
  const all = ['a', 'b', 'c'];

  it('hides everyone but the chosen animal', () => {
    expect([...isolated(all, new Set(), 'b')].sort()).toEqual(['a', 'c']);
  });

  it('brings everyone back when that animal is already alone', () => {
    expect(isolated(all, new Set(['a', 'c']), 'b').size).toBe(0);
  });

  it('isolates a hidden animal by showing it and hiding the rest', () => {
    expect([...isolated(all, new Set(['b']), 'b')].sort()).toEqual(['a', 'c']);
  });
});

describe('hiding everyone and groups', () => {
  it('hides every animal and knows when nobody is shown', () => {
    const hidden = allHidden(['a', 'b']);
    expect(everyoneHidden(['a', 'b'], hidden)).toBe(true);
    expect(everyoneHidden(['a', 'b', 'c'], hidden)).toBe(false);
  });

  it('hides a group, and shows it again once it is all hidden', () => {
    const hidden = groupToggled(new Set(['x']), ['a', 'b']);
    expect([...hidden].sort()).toEqual(['a', 'b', 'x']);
    expect([...groupToggled(hidden, ['a', 'b'])]).toEqual(['x']);
  });

  it('hides the rest of a half-hidden group instead of showing it', () => {
    expect([...groupToggled(new Set(['a']), ['a', 'b'])].sort()).toEqual(['a', 'b']);
  });
});
