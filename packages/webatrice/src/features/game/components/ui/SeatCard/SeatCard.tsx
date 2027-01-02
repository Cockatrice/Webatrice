import { memo, useState } from 'react';
import { CornerDownRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePreference } from '@app/hooks';
import { CardImage } from '@app/components';
import { useGameCardImage } from '../../../hooks/useGameCardImage';
import { CARD_BACK_URL, CARD_CORNER_RADIUS, CARD_HEIGHT, CARD_WIDTH } from './cardSize';
import type { CardKey } from '../../../utils/CardRegistry/CardRegistryContext';
import { anchorOf, useCardPreviewActions } from '../CardPreviewContext';
import { type AttachmentLabelEdge, counterLetter } from './cardLabel';
import { counterColorForId, counterTextColorForId } from './counterColors';

import './SeatCard.css';

interface Props {
  name: string;
  /** Keep floating previews clear of a containing control, such as the library count. */
  previewAnchor?: typeof anchorOf;
  /** Set for a hand, battlefield or stack card, so its preview follows the card. */
  previewSource?: CardKey;
  scryfallId?: string;
  /** Power/toughness pill rendered in the bottom-right — e.g. `"2/2"`
   *  for creatures/vehicles, or a modified value like `"3/4"` when
   *  Cockatrice's `AttrPT` has been applied. Undefined / empty
   *  suppresses the pill (non-creature cards). */
  pt?: string;
  /** Printed base PT from the card face (Scryfall lookup). Used to
   *  color-code the pill: white when `pt` matches the base, dark
   *  orange when it differs (or when the card is face-down). Matches
   *  Cockatrice's `CardItem::paint` behavior for modified P/T. */
  basePT?: string;
  /** Free-form player-set annotation (Cockatrice's `AttrAnnotation`)
   *  rendered as a centered pill over the card art. Also used by
   *  Clone to label a copy as `"token"`. Undefined / empty
   *  suppresses the pill. */
  annotation?: string;
  /** Numeric card id (server-assigned). When rendered face-down, the
   *  name pill shows `"# {id}"` in place of the card name — matches
   *  Cockatrice's `AbstractCardItem::paintPicture` behavior for
   *  morphed / manifested cards. */
  id?: string;
  /** Face-down cards render the MTG card back in place of the art,
   *  and swap the name pill for a `"# {id}"` label. PT + annotation
   *  pills still render (Cockatrice keeps them visible) so a
   *  manifested creature's P/T remains readable. */
  faceDown?: boolean;
  /** Only battlefield cards and their drag ghosts have an orientation.
   *  The parent rotates the art, hit target and selection together. */
  tapped?: boolean;
  /** The exposed edge of an attachment with a visible parent. */
  attachmentEdge?: AttachmentLabelEdge;
  counters?: readonly { id: number; value: number }[];
  imageUri?: string;
}

function Card({
  name, scryfallId, pt, basePT, annotation, id, faceDown, tapped, attachmentEdge, counters, imageUri,
  previewAnchor = anchorOf, previewSource,
}: Props) {
  // Cockatrice's rule (card_item.cpp): PT is orange when face-down or
  // when the current PT differs from the printed base; otherwise white.
  // A missing basePT (non-creature with no printed PT) can't be
  // "different," so the pill stays white unless the card is face-down.
  const ptModified = !!pt && (faceDown || (!!basePT && pt !== basePT));
  const image = useGameCardImage(faceDown ? null : { name, scryfallId, imageUri });
  const imageUrl = faceDown ? CARD_BACK_URL : image.src;

  // Cockatrice paints a face-down card's label as `"# {id}"` (see
  // `AbstractCardItem::paintPicture`). We use the same "# " prefix so
  // players who bounce between the clients see a familiar tag.
  const displayName = faceDown ? `# ${id ?? '?'}` : name;
  const battlefield = tapped != null || !!counters?.length || attachmentEdge != null;
  const sideName = attachmentEdge === 'left' && !faceDown && !counters?.length && !annotation;
  // Keep counters clear even if a note runs to several lines. The
  // tooltip and the option's accessible label retain the full text.
  const noteInFooter = !!(annotation && counters?.length);
  const arrowByName = tapped && noteInFooter && !!pt;
  const tapArrow = tapped && (
    <CornerDownRight
      aria-hidden="true"
      className={`${arrowByName ? 'seat-card-top-arrow' : 'shrink-0'} bg-over-art-backdrop text-over-art-text rounded-sm`}
      size={arrowByName ? '1em' : '1.2em'}
      strokeWidth={3}
    />
  );
  const displayCardNames = usePreference('displayCardNames');
  const [loadedImageUrl, setLoadedImageUrl] = useState<string | null>(null);
  const showName = displayCardNames || !!faceDown || !imageUrl || loadedImageUrl !== imageUrl;

  const { setHoveredCard, endHover, openBigPreview, closeBigPreview } = useCardPreviewActions();
  const { t } = useTranslation();

  return (
    <div
      className={
        'seat-card relative shadow-md select-none overflow-hidden board-motion transition-transform duration-150 ease-out '
        + 'hover:scale-[var(--card-hover-scale,1.1)]'
      }
      style={{
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        borderRadius: CARD_CORNER_RADIUS,
      }}
      title={[
        displayName,
        ...(counters ?? []).map((c) => t('SeatCard.counterBadge', { letter: counterLetter(c.id), count: c.value })),
        annotation,
      ].filter(Boolean).join('\n')}
      onMouseEnter={(e) => {
        // Face-down cards don't publish to the hover preview — the true
        // face isn't shown while the card is flipped down (matches
        // Cockatrice, which paints only the back until the card is
        // turned face-up). PT + annotation ride along
        // so the sidebar's text-mode preview can render them when the
        // Scryfall fetch fails (user-created tokens without a
        // matching Scryfall record).
        if (faceDown) {
          return;
        }
        setHoveredCard({ name, scryfallId, imageUri, pt, annotation, source: previewSource }, previewAnchor(e.currentTarget));
      }}
      onMouseLeave={endHover}
      // Press-and-hold middle mouse to zoom the card (image + full
      // description). Opens on mousedown, dismisses on release —
      // matches Cockatrice's `card_zone.cpp` middle-button hold
      // behavior. Face-down cards skip it (there's nothing to zoom
      // to). preventDefault suppresses the browser's autoscroll
      // cursor. The mouseup listener is attached to `window` because
      // the user may drag off the card before releasing, and React's
      // onMouseUp only fires when the release happens on the same
      // element.
      onMouseDown={(e) => {
        if (e.button !== 1 || faceDown) {
          return;
        }
        e.preventDefault();
        openBigPreview({ name, scryfallId, imageUri, source: previewSource }, previewAnchor(e.currentTarget));
        const handleUp = (ev: MouseEvent) => {
          if (ev.button !== 1) {
            return;
          }
          closeBigPreview();
          window.removeEventListener('mouseup', handleUp);
        };
        window.addEventListener('mouseup', handleUp);
      }}
      // Also suppress the auxclick that Chrome/Firefox fire on middle
      // button release — without this a synthetic auxclick can bubble
      // to ancestor listeners that treat middle-click as "open in new
      // tab" or similar.
      onAuxClick={(e) => {
        if (e.button === 1) {
          e.preventDefault();
        }
      }}
    >
      <CardImage
        src={imageUrl}
        onError={image.onError}
        // Don't pass `name` — this card already renders its name
        // (or "# {id}" for face-down) in the name overlay
        // below. A duplicate name inside the fallback would read as
        // redundant. Surfaces without their own name overlay
        // (sidebar preview, popped-out window, pile top-card) still
        // pass `name` so their placeholder identifies the card.
        draggable={false}
        className="w-full h-full"
        style={{ imageRendering: '-webkit-optimize-contrast' }}
        onLoad={() => setLoadedImageUrl(imageUrl ?? null)}
      />
      {/* Keep the art in the rotating frame. Only the readouts turn back,
          around the same centre, including on the slightly tilted drag ghost. */}
      <div
        className="seat-card-info absolute inset-0 pointer-events-none font-semibold"
        data-tapped={battlefield ? !!tapped : undefined}
      >
        {arrowByName && tapArrow}
        {showName && displayName && (
          <div
            className={battlefield
              ? sideName ? 'seat-card-spine' : 'seat-card-name'
              : 'seat-card-title absolute top-1 left-1 right-1 leading-tight line-clamp-2'}
            data-attachment-edge={attachmentEdge}
          >
            <span className="bg-over-art-backdrop text-over-art-text rounded-sm box-decoration-clone">
              {displayName}
            </span>
          </div>
        )}
        {counters && counters.length > 0 && (
          <div className="seat-card-counters">
            {counters.map((c) => (
              <div key={c.id}>
                <span
                  className="flex items-center justify-center font-bold tabular-nums rounded-full"
                  // Each tabular digit needs about 2/3 em. Fit the
                  // whole value to the width of this counter's cell.
                  style={{
                    backgroundColor: counterColorForId(c.id),
                    color: counterTextColorForId(c.id),
                    fontSize: `min(var(--count-size), ${150 / String(c.value).length}cqw)`,
                  }}
                >
                  {c.value}
                </span>
              </div>
            ))}
          </div>
        )}
        {(tapped || pt || noteInFooter) && (
          <div className={battlefield ? 'seat-card-stats' : 'absolute bottom-1 right-1 flex justify-end'}>
            {!arrowByName && tapArrow}
            {noteInFooter && (
              <span className="truncate mx-auto bg-over-art-backdrop text-over-art-text rounded-sm">{annotation}</span>
            )}
            {pt && (
              <span
                className={[
                  'bg-over-art-backdrop leading-none rounded-sm tabular-nums',
                  battlefield ? 'seat-card-pt ml-auto shrink-0' : 'px-1.5 py-0.5',
                  ptModified ? 'text-pt-modified' : 'text-over-art-text',
                ].join(' ')}
                style={battlefield ? undefined : { fontSize: '0.85em' }}
              >
                {pt}
              </span>
            )}
          </div>
        )}
        {annotation && !noteInFooter && (
          <div
            className={battlefield
              ? 'seat-card-note row-start-2 self-center text-center line-clamp-2'
              : 'absolute inset-x-1 top-1/2 -translate-y-1/2 text-center leading-tight line-clamp-3'}
          >
            <span className="bg-over-art-backdrop text-over-art-text rounded-sm box-decoration-clone">
              {annotation}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(Card);
