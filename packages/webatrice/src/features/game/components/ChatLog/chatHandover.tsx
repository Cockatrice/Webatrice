import { createContext, useState, type ReactNode } from 'react';

export interface HeldChat {
  draft: string;
  caret: { start: number; end: number } | null;
}

export const ChatHandoverContext = createContext<Map<number, HeldChat> | null>(null);

/** Carries an unsent message, and the caret if it was being typed, between the lobby's chat and the board's. */
export function ChatHandoverProvider({ children }: { children: ReactNode }) {
  const [held] = useState(() => new Map<number, HeldChat>());
  return <ChatHandoverContext.Provider value={held}>{children}</ChatHandoverContext.Provider>;
}
