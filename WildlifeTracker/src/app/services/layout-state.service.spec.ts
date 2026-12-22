import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { LayoutStateService } from './layout-state.service';

describe('LayoutStateService dock', () => {
  let layout: LayoutStateService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    layout = TestBed.inject(LayoutStateService);
    layout.closeAll();
  });

  it('gives Studies and Animals one place: moving between them changes nothing in the dock', () => {
    layout.open('studies');
    layout.open('display');
    const before = layout.visiblePanels();
    layout.open('animals');
    expect(layout.visiblePanels()).toEqual(before);
    expect(layout.visiblePanels()).toEqual(['explore', 'display']);
    expect(layout.slot('explore')).toBe(0);
  });

  it('tells Studies and Animals apart by which half is open', () => {
    layout.open('studies');
    expect(layout.isOpen('studies')).toBe(true);
    expect(layout.isOpen('animals')).toBe(false);
    layout.open('animals');
    expect(layout.isOpen('studies')).toBe(false);
    expect(layout.isOpen('animals')).toBe(true);
  });

  it('toggles a half: the open one closes the panel, the other one switches to it', () => {
    layout.open('studies');
    layout.toggle('animals');
    expect(layout.section()).toBe('animals');
    expect(layout.isOpen('explore')).toBe(true);
    layout.toggle('animals');
    expect(layout.isOpen('explore')).toBe(false);
  });

  it('keeps a fixed order whatever order the panels were opened in', () => {
    layout.open('map');
    layout.open('display');
    expect(layout.visiblePanels()).toEqual(['display', 'map']);
    layout.close('display');
    layout.open('animals');
    expect(layout.visiblePanels()).toEqual(['explore', 'map']);
  });

  it('gives a new panel the seat of the least recently used one when the dock is full', () => {
    layout.open('studies');
    layout.open('map');
    layout.open('studies'); // Used again, so the map is now the one to give way.
    layout.open('display');
    expect(layout.visiblePanels()).toEqual(['explore', 'display']);
  });

  it('lets the panel below move up when the one above closes', () => {
    layout.open('studies');
    layout.open('display');
    layout.close('studies');
    expect(layout.visiblePanels()).toEqual(['display']);
    expect(layout.slot('display')).toBe(0);
  });

  it('steps the phone sheet through its sizes and closes the panel when it is pulled below the smallest', () => {
    layout.open('studies');
    const half = layout.sheetFraction();
    layout.stepSheet(1);
    expect(layout.sheetFraction()).toBeGreaterThan(half);
    layout.snapSheetTo(0.02);
    expect(layout.visiblePanels()).toEqual([]);
  });

  it('reads a layout saved by an earlier version, where Studies and Animals were separate', () => {
    localStorage.setItem('wt.layout', JSON.stringify({ open: ['animals', 'display'] }));
    TestBed.resetTestingModule();
    const restored = TestBed.inject(LayoutStateService);
    expect(restored.visiblePanels()).toEqual(['explore', 'display']);
    expect(restored.section()).toBe('animals');
  });

  it('full screen hides the panels but not the legend, and toggles back', async () => {
    expect(layout.chromeHidden()).toBe(false);
    await layout.toggleFullscreen();
    expect(layout.fullscreen()).toBe(true);
    expect(layout.chromeHidden()).toBe(true);
    expect(layout.cleanView()).toBe(false);
    await layout.toggleFullscreen();
    expect(layout.fullscreen()).toBe(false);
    expect(layout.chromeHidden()).toBe(false);
  });
});
