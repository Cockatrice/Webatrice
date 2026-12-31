import { toCardDataError } from './cardDataError';

it.each([
  ['any other error', new Error('IDBDatabase connection is closing'), 'save'],
  ['a full browser', new DOMException('full', 'QuotaExceededError'), 'storageFull'],
  ['a full browser reported by Dexie', Object.assign(new Error('aborted'), {
    name: 'AbortError', inner: new DOMException('full', 'QuotaExceededError'),
  }), 'storageFull'],
  ['a thrown value without details', undefined, 'save'],
])('explains %s without its technical text, which it logs', (_case, error, key) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(toCardDataError('save', error)).toEqual({ key });
  expect(log).toHaveBeenCalledWith('Card data save failed', error);
  log.mockRestore();
});
