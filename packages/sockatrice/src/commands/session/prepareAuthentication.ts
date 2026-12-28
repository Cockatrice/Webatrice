import { WebClient } from '../../WebClient';

// Every password derivation can yield to a disconnect, a new host, or a new client.
// Only the originating attempt may send a command or report an error.
export async function prepareAuthentication<T>(
  prepare: (signal: AbortSignal) => Promise<T>,
  onLost: () => void,
  onError: (error: unknown) => void,
  send: (value: T) => void,
): Promise<void> {
  const { signal, complete } = WebClient.instance.beginAuthentication(onLost);
  let value: T;
  try {
    value = await prepare(signal);
  } catch (error) {
    if (complete()) {
      onError(error);
    }
    return;
  }
  if (complete()) {
    send(value);
  }
}
