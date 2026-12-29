import { createRef, type Ref } from 'react';
import { render } from '@testing-library/react';

import { useMergedRefs } from './useMergedRefs';

function Zone({ refs, shown = true }: { refs: Ref<HTMLElement>[]; shown?: boolean }) {
  const inner = useMergedRefs(...refs);
  const outer = useMergedRefs(inner, undefined);
  return shown ? <section ref={outer} /> : null;
}

describe('useMergedRefs', () => {
  it('attaches every ref once, through nesting and re-renders, and detaches them when the zone goes', () => {
    const object = createRef<HTMLElement>();
    const register = vi.fn();
    const cleanup = vi.fn();
    const withCleanup = vi.fn(() => cleanup);
    const refs = [object, register, withCleanup];
    const { rerender, container } = render(<Zone refs={refs} />);
    const first = container.firstElementChild;
    rerender(<Zone refs={refs} />);
    rerender(<Zone refs={refs} />);
    expect(object.current).toBe(first);
    expect(register.mock.calls).toEqual([[first]]);
    expect(withCleanup.mock.calls).toEqual([[first]]);

    rerender(<Zone refs={refs} shown={false} />);
    expect(object.current).toBeNull();
    expect(register.mock.calls).toEqual([[first], [null]]);
    expect(withCleanup).toHaveBeenCalledOnce();
    expect(cleanup).toHaveBeenCalledOnce();

    rerender(<Zone refs={refs} />);
    expect(object.current).toBe(container.firstElementChild);
    expect(register).toHaveBeenLastCalledWith(container.firstElementChild);
  });

  it('moves the element to a replacement ref', () => {
    const before = createRef<HTMLElement>();
    const after = createRef<HTMLElement>();
    const { rerender, container } = render(<Zone refs={[before]} />);
    rerender(<Zone refs={[after]} />);
    expect(before.current).toBeNull();
    expect(after.current).toBe(container.firstElementChild);
  });
});
