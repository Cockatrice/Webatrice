import { useCallback, type Ref, type RefCallback } from 'react';

// Gives one element to several refs. The result changes only when one of them does, so a zone isn't
// detached and registered again on every render.
export function useMergedRefs<T>(...refs: (Ref<T> | undefined)[]): RefCallback<T> {
  return useCallback((element: T) => {
    const cleanups = refs.map((ref) => attach(ref, element));
    return () => cleanups.forEach((cleanup) => cleanup());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the refs are the dependencies
  }, refs);
}

function attach<T>(ref: Ref<T> | undefined, element: T | null): () => void {
  if (typeof ref === 'function') {
    const cleanup = ref(element);
    return typeof cleanup === 'function' ? cleanup : () => {
      ref(null);
    };
  }
  if (ref) {
    ref.current = element;
  }
  return () => attach(ref, null);
}
