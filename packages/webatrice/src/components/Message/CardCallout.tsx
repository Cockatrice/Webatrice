import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import { xmlText } from '@app/services';

import { keepPlaced, placeMenu } from '../AnchoredPopover/placement';
import CardDetails from '../CardDetails/CardDetails';
import TokenDetails from '../TokenDetails/TokenDetails';

import { useCardCallout } from './useCardCallout';

import './CardCallout.css';

interface CardCalloutProps {
  name: string;
}

const CardCallout = ({ name }: CardCalloutProps) => {
  const { card, token, anchorEl, open, handlePopoverOpen, handlePopoverClose } =
    useCardCallout(name);
  const previewRef = useRef<HTMLDivElement>(null);
  const summaryId = useId();
  const showPreview = open && Boolean(card || token);
  const props = (card ?? token)?.prop?.value;
  const summary = [xmlText(props?.type) || xmlText(props?.maintype), xmlText(props?.pt)].filter(Boolean).join(', ');

  // The preview goes when the name scrolls out of sight, even if its card is still being looked up.
  useEffect(() => {
    if (!anchorEl) {
      return;
    }
    let seen = false; // Safari reports a name reached by keyboard before it has scrolled it into view.
    const observer = new IntersectionObserver(([entry]) => {
      if (seen && !entry.isIntersecting) {
        handlePopoverClose();
      }
      seen ||= entry.isIntersecting;
    });
    observer.observe(anchorEl);
    return () => observer.disconnect();
  }, [anchorEl, handlePopoverClose]);

  // The preview starts where the name ends, above it if there is room.
  useLayoutEffect(() => {
    const preview = previewRef.current;
    if (!anchorEl || !preview) {
      return;
    }
    return keepPlaced(() => {
      const { right, top, bottom } = anchorEl.getBoundingClientRect();
      preview.style.maxHeight = ''; // Measure the full height, or a preview that has shrunk could never grow back.
      const size = { width: preview.offsetWidth, height: preview.scrollHeight };
      const position = placeMenu({ rect: { left: right, right, top, bottom }, placement: 'above' }, size);
      Object.assign(preview.style, {
        left: `${position.left}px`, top: `${position.top}px`, maxHeight: `${position.maxHeight}px`,
      });
    });
  }, [anchorEl, showPreview]);

  return (
    <span className='callout'>
      <button
        type="button"
        className="callout__name"
        aria-describedby={showPreview && summary ? summaryId : undefined}
        onMouseEnter={handlePopoverOpen}
        onMouseLeave={handlePopoverClose}
        onFocus={handlePopoverOpen}
        onBlur={handlePopoverClose}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            event.stopPropagation();
            handlePopoverClose();
          }
        }}
      >{card?.name?.value || token?.name?.value || name}</button>

      {showPreview && createPortal(
        <div
          ref={previewRef}
          className="pointer-events-none fixed z-[1500] flex flex-col overflow-hidden rounded-sm bg-bg-surface text-text-primary shadow-pop"
        >
          {summary && <span id={summaryId} className="sr-only">{summary}</span>}
          {card && (<CardDetails card={card} />)}
          {token && (<TokenDetails token={token} />)}
        </div>,
        document.body,
      )}
    </span>
  );
};

export default CardCallout;
