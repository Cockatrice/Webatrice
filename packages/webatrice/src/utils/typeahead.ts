export const TYPEAHEAD_TIMEOUT = 500;

export interface Typed {
  text: string;
  at: number;
}

export function isTyping({ text, at }: Typed, timeout = TYPEAHEAD_TIMEOUT): boolean {
  return text !== '' && Date.now() - at <= timeout;
}

// The index of the label a typed key jumps to, or -1. Repeating one letter steps through its matches.
export function findTyped(typed: Typed, key: string, labels: string[], current: number, timeout?: number): number {
  const letter = key.toLocaleLowerCase();
  const text = isTyping(typed, timeout) ? typed.text + letter : letter;
  Object.assign(typed, { text, at: Date.now() });
  const cycling = [...text].every((typedLetter) => typedLetter === letter);
  const prefix = cycling ? letter : text;
  const start = cycling ? current + 1 : Math.max(current, 0);
  const order = labels.map((_, offset) => (start + offset) % labels.length);
  return order.find((index) => labels[index].toLocaleLowerCase().startsWith(prefix)) ?? -1;
}
