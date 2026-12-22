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

  it('stacks panels in the order they were opened', () => {
    layout.open('animals');
    layout.open('studies');
    expect(layout.visiblePanels()).toEqual(['animals', 'studies']);
    expect(layout.slot('animals')).toBe(0);
    expect(layout.slot('studies')).toBe(1);
    expect(layout.slot('map')).toBe(-1);
  });

  it('gives a new panel the seat of the least recently used one when the dock is full, and moves nothing else', () => {
    layout.open('studies');
    layout.open('animals');
    layout.open('studies'); // Used again, so Animals is now the one to give way.
    layout.open('display');
    expect(layout.visiblePanels()).toEqual(['studies', 'display']);
  });

  it('lets the panel below move up when the one above closes', () => {
    layout.open('studies');
    layout.open('animals');
    layout.close('studies');
    expect(layout.visiblePanels()).toEqual(['animals']);
    expect(layout.slot('animals')).toBe(0);
  });

  it('steps the phone sheet through its sizes and closes the panel when it is pulled below the smallest', () => {
    layout.open('studies');
    const half = layout.sheetFraction();
    layout.stepSheet(1);
    expect(layout.sheetFraction()).toBeGreaterThan(half);
    layout.snapSheetTo(0.02);
    expect(layout.visiblePanels()).toEqual([]);
  });
});
