import { useContext, useLayoutEffect, useState, type RefObject } from 'react';

import { ChatHandoverContext, type HeldChat } from './chatHandover';

export function useHeldDraft(gameId: number | undefined): string {
  const held = useContext(ChatHandoverContext);
  return (gameId != null && held?.get(gameId)?.draft) || '';
}

interface ChatHandoverArgs {
  gameId: number | undefined;
  draft: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onReveal?: () => void;
}

// Layout effects run in the commit that swaps the lobby for the board, so no key press can fall between the two inputs.
export function useChatHandover({ gameId, draft, inputRef, onReveal }: ChatHandoverArgs): void {
  const held = useContext(ChatHandoverContext);
  const [caret, setCaret] = useState<HeldChat['caret']>(null);

  useLayoutEffect(() => {
    if (held && gameId != null) {
      held.set(gameId, { caret: null, ...held.get(gameId), draft });
    }
  }, [held, gameId, draft]);

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!held || gameId == null || !input) {
      return undefined;
    }
    const chatHeld = held.get(gameId);
    const typing = chatHeld?.caret;
    if (typing) {
      chatHeld.caret = null;
      onReveal?.();
      setCaret(typing);
    }
    return () => {
      const chat = held.get(gameId);
      if (!chat || document.activeElement !== input) {
        return;
      }
      const end = input.value.length;
      chat.caret = { start: input.selectionStart ?? end, end: input.selectionEnd ?? end };
      // Only the chat that replaces this one in the same commit takes over the typing.
      queueMicrotask(() => {
        chat.caret = null;
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hands over on mount and unmount only
  }, []);

  useLayoutEffect(() => {
    if (caret) {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(caret.start, caret.end);
    }
  }, [caret, inputRef]);
}
