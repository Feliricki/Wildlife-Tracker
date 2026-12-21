import { describe, expect, it } from 'vitest';
import { dragEnd, dragStart, effectiveWindow, fractionOf, nudge, pan, selectBetween, timeAt } from './timeline-model';

const extent = { start: 0, end: 1000 };

describe('timeline model', () => {
  it('converts between times and positions', () => {
    expect(fractionOf(extent, 250)).toBe(0.25);
    expect(timeAt(extent, 0.75)).toBe(750);
    expect(fractionOf(extent, 5000)).toBe(1);
    expect(timeAt(extent, -1)).toBe(0);
  });

  it('keeps the start and the end from crossing or leaving the extent', () => {
    expect(dragStart(extent, [200, 600], -50)).toEqual([0, 600]);
    expect(dragStart(extent, [200, 600], 900)[0]).toBeLessThan(600);
    expect(dragEnd(extent, [200, 600], 5000)).toEqual([200, 1000]);
    expect(dragEnd(extent, [200, 600], 0)[1]).toBeGreaterThan(200);
  });

  it('pans without changing the length and stops at the edges', () => {
    expect(pan(extent, [200, 600], 100)).toEqual([300, 700]);
    expect(pan(extent, [200, 600], 900)).toEqual([600, 1000]);
    expect(pan(extent, [200, 600], -900)).toEqual([0, 400]);
  });

  it('makes a window from a drag, and none from a click', () => {
    expect(selectBetween(extent, 700, 300)).toEqual([300, 700]);
    expect(selectBetween(extent, 500, 500)).toBeNull();
    expect(selectBetween(extent, -100, 400)).toEqual([0, 400]);
  });

  it('treats a window over everything as no window', () => {
    expect(effectiveWindow(extent, [0, 1000])).toBeNull();
    expect(effectiveWindow(extent, [0, 999])).toEqual([0, 999]);
    expect(effectiveWindow(extent, null)).toBeNull();
  });

  it('nudges an edge by a share of the extent', () => {
    expect(nudge(extent, [200, 600], 'end', 0.1)).toEqual([200, 700]);
    expect(nudge(extent, [200, 600], 'start', -0.1)).toEqual([100, 600]);
  });
});
