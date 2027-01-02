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
    const mount = () => renderHook(() => useCardPreviewPopup({ name: 'Ogre' }, 'text', null, 'loading', 'v1'));
    mount().unmount();
    expect(postCardPreviewMessage).not.toHaveBeenCalled();

    const { result, unmount } = mount();
    act(() => result.current.toggle());
    expect(postCardPreviewMessage).toHaveBeenCalledWith({ kind: 'card', card: { name: 'Ogre' } });
    unmount();
    expect(postCardPreviewMessage).toHaveBeenLastCalledWith({ kind: 'card', card: null });
  });

  it('sends the text and Back again after every new card, which clears them in the popup', () => {
    vi.spyOn(window, 'open').mockReturnValue({ closed: false } as Window);
    const { result, rerender } = renderHook(
      ({ name, view }) => useCardPreviewPopup({ name }, 'text', null, 'loading', view, undefined, 'Secret'),
      { initialProps: { name: 'Ogre', view: 'v1' } },
    );
    act(() => result.current.toggle());
    vi.mocked(postCardPreviewMessage).mockClear();
    rerender({ name: 'Bears', view: 'v2' });
    expect(vi.mocked(postCardPreviewMessage).mock.calls.map(([message]) => message)).toEqual([
      { kind: 'card', card: { name: 'Bears' } },
      { kind: 'mode', mode: 'text', detail: null, fetchState: 'loading', previousName: 'Secret', view: 'v2' },
    ]);
  });
});
