import { describe, expect, it } from 'vitest';
import { selectsEvery } from './track-request';

describe('selectsEvery', () => {
  it('is true only when every listed animal is chosen', () => {
    expect(selectsEvery(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(selectsEvery(['a'], ['a', 'b'])).toBe(false);
  });

  it('is false for a study that lists no animals', () => {
    expect(selectsEvery(['a'], [])).toBe(false);
  });
});
