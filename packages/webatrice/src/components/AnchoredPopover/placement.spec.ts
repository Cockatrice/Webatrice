import { placeMenu, placePopover } from './placement';

describe('placeMenu', () => {
  const viewport = { width: 1024, height: 768 };
  const size = { width: 200, height: 300 };

  it('drops below a control, and flips above it near the bottom of the screen', () => {
    expect(placeMenu({ rect: { left: 100, top: 100, right: 180, bottom: 120 }, placement: 'below' }, size, viewport))
      .toMatchObject({ left: 100, top: 122 });
    expect(placeMenu({ rect: { left: 100, top: 700, right: 180, bottom: 720 }, placement: 'below' }, size, viewport))
      .toMatchObject({ left: 100, top: 398 });
  });

  it('opens a submenu to the right, flipping left at the right edge and up at the bottom', () => {
    expect(placeMenu({ rect: { left: 100, top: 100, right: 300, bottom: 124 }, placement: 'right' }, size, viewport))
      .toMatchObject({ left: 300, top: 96 });
    expect(placeMenu({ rect: { left: 824, top: 600, right: 1024, bottom: 624 }, placement: 'right' }, size, viewport))
      .toMatchObject({ left: 624, top: 328 });
  });

  it('opens above a control on request, dropping below it near the top of the screen', () => {
    const rect = { left: 300, top: 500, right: 300, bottom: 520 };
    expect(placeMenu({ rect, placement: 'above' }, size, viewport)).toMatchObject({ left: 300, top: 198 });
    expect(placeMenu({ rect: { ...rect, top: 100, bottom: 120 }, placement: 'above' }, size, viewport))
      .toMatchObject({ left: 300, top: 122 });
  });

  it('clamps when neither side has room', () => {
    expect(placeMenu({ rect: { left: 0, top: 300, right: 1024, bottom: 324 }, placement: 'right' }, size, viewport))
      .toMatchObject({ left: 816, top: 296 });
    expect(placeMenu({ x: 500, y: 300 }, { width: 200, height: 760 }, viewport)).toMatchObject({ left: 500, top: 8 });
  });

  it('flips a point anchor like a zero-size control, to the other side of the point', () => {
    expect(placeMenu({ x: 100, y: 100 }, size, viewport)).toMatchObject({ left: 100, top: 100 });
    expect(placeMenu({ x: 1000, y: 700 }, size, viewport)).toMatchObject({ left: 800, top: 400 });
    expect(placeMenu({ x: 150, y: 100, align: 'end' }, size, viewport)).toMatchObject({ left: 150, top: 100 });
    expect(placeMenu({ x: 1000, y: 100, align: 'end' }, size, viewport)).toMatchObject({ left: 800, top: 100 });
  });

  it('lines an end-aligned menu up with the right edge of its control', () => {
    expect(placeMenu({ rect: { left: 900, top: 10, right: 1000, bottom: 40 }, placement: 'below', align: 'end' }, size, viewport))
      .toMatchObject({ left: 800, top: 42 });
  });
});

describe('placePopover', () => {
  const viewport = { width: 1000, height: 600 };

  it('opens below the anchor and caps its height at the viewport bottom', () => {
    expect(placePopover({ top: 100, bottom: 130, left: 50, right: 150 }, { width: 300, height: 900 }, 'start', viewport))
      .toEqual({ top: 138, left: 50, maxHeight: 454 });
  });

  it('flips above when there is more room above a low anchor', () => {
    expect(placePopover({ top: 500, bottom: 530, left: 50, right: 150 }, { width: 300, height: 300 }, 'start', viewport))
      .toEqual({ top: 192, left: 50, maxHeight: 484 });
  });

  it('keeps an end-aligned panel inside the left and right edges', () => {
    expect(placePopover({ top: 10, bottom: 40, left: 0, right: 100 }, { width: 300, height: 100 }, 'end', viewport).left).toBe(8);
    expect(placePopover({ top: 10, bottom: 40, left: 900, right: 1100 }, { width: 300, height: 100 }, 'start', viewport).left)
      .toBe(692);
  });

  it('stays inside the window when its control has scrolled out of it', () => {
    for (const top of [-900, 900]) {
      const rect = { top, bottom: top + 30, left: 50, right: 150 };
      const { top: placedTop, maxHeight } = placePopover(rect, { width: 300, height: 900 }, 'start', viewport);
      expect(placedTop).toBeGreaterThanOrEqual(8);
      expect(placedTop + maxHeight).toBeLessThanOrEqual(592);
    }
  });
});
