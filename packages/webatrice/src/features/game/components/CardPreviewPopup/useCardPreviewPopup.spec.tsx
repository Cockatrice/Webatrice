import { act, renderHook } from '@testing-library/react';

import { postCardPreviewMessage } from './cardPreviewChannel';
import { useCardPreviewPopup } from './useCardPreviewPopup';

vi.mock('./cardPreviewChannel', () => ({ postCardPreviewMessage: vi.fn(), subscribeToCardPreviewChannel: () => () => {} }));

describe('useCardPreviewPopup', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clears an open popup when the game goes away, and sends nothing if it was never opened', () => {
    vi.spyOn(window, 'open').mockReturnValue({ closed: false } as Window);
    const mount = () => renderHook(() => useCardPreviewPopup({ name: 'Ogre' }, 'text', null, 'loading'));
    mount().unmount();
    expect(postCardPreviewMessage).not.toHaveBeenCalled();

    const { result, unmount } = mount();
    act(() => result.current.toggle());
    expect(postCardPreviewMessage).toHaveBeenCalledWith({ kind: 'card', card: { name: 'Ogre' } });
    unmount();
    expect(postCardPreviewMessage).toHaveBeenLastCalledWith({ kind: 'card', card: null });
  });
});
