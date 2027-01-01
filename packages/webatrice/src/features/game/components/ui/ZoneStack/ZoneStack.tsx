import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Hand, Layers, Skull, Sparkles, type LucideIcon } from 'lucide-react';

import { CardImage } from '@app/components';
import { cx } from '@app/utils';
import { useGameCardImage } from '../../../hooks/useGameCardImage';
import { anchorOf, useCardPreviewActions } from '../CardPreviewContext';
import { GAME_FOCUS_RING } from '../focusRing';
import { usePlayerSeatContext } from '../PlayerBoard/PlayerSeatContext';
import { CARD_BACK_URL, CARD_CORNER_RADIUS, CARD_HEIGHT, CARD_WIDTH } from '../SeatCard/cardSize';
import Card from '../SeatCard/SeatCard';
import { INFO_GAP_EM } from '../seatFit';
import { useSeatPiles, type SeatPile } from './useSeatPiles';
import './ZoneStack.css';

const ICON = { library: Layers, graveyard: Skull, exile: Sparkles };

function ZoneReadout({ icon: Icon, label, count, placement = 'row' }: {
  icon: LucideIcon;
  label?: string;
  count: number;
  placement?: 'row' | 'below' | 'beside';
}) {
  return (
    <span
      aria-hidden
      className={cx(
        'flex items-center justify-center bg-bg-sunken text-text-secondary pointer-events-none gap-0.5 leading-none',
        placement === 'row' && 'absolute inset-0 px-1',
        placement === 'below' && 'absolute inset-x-0 bottom-0 py-0.5',
        placement === 'below' && count >= 10 && 'text-[min(1em,24cqw)]',
        placement === 'beside' && 'flex-col',
      )}
    >
      <Icon size="1.35em" className="shrink-0" />
      {label && <span className="min-w-0 grow truncate text-[1.1em]">{label}</span>}
      <span className="font-bold tabular-nums text-text-primary" style={{ fontSize: !label && count >= 100 ? '1.2em' : '1.55em' }}>
        {count}
      </span>
    </span>
  );
}

type FaceProps = { card: NonNullable<SeatPile['topCard']> };

const libraryAnchor = (face: Element) => anchorOf(face.closest('[data-pile-count]') ?? face);

function RevealedLibraryFace({ card }: FaceProps) {
  const { endHover } = useCardPreviewActions();
  const hovered = useRef(false);
  // A reveal can end under a stationary pointer. The unmounted Card
  // never gets mouseleave, so dismiss its floating zoom here.
  useLayoutEffect(() => () => {
    if (hovered.current) {
      endHover();
    }
  }, [endHover]);
  return (
    <div
      className="revealed-library-face"
      onMouseEnter={() => {
        hovered.current = true;
      }}
      onMouseLeave={() => {
        hovered.current = false;
      }}
    >
      <Card name={card.name} scryfallId={card.scryfallId} previewAnchor={libraryAnchor} />
    </div>
  );
}

function PileFace({ card }: FaceProps) {
  const image = useGameCardImage(card);
  return (
    <CardImage
      src={image.src}
      onError={image.onError}
      name={card.name}
      draggable={false}
      className="pointer-events-none select-none absolute inset-0 h-full w-full object-cover"
    />
  );
}

function Pile({ pile, playerId }: { pile: SeatPile; playerId: number }) {
  const { setHoveredCard } = useCardPreviewActions();
  const { topCard, onPointerDown } = pile;
  const library = pile.name === 'library';
  return (
    <>
      <div
        ref={pile.ref}
        data-pile-count={pile.count}
        data-drag-source
        data-arrow-anchor-owner={pile.arrowAnchorZone ? String(playerId) : undefined}
        data-arrow-anchor-zone={pile.arrowAnchorZone}
        {...pile.pileProps}
        onPointerDown={onPointerDown}
        onMouseEnter={topCard && !library ? () => setHoveredCard(topCard) : undefined}
        className={cx(
          'relative min-w-0 shrink-0 rounded-md overflow-hidden border border-border-subtle bg-bg-sunken select-none',
          library && topCard && 'grid grid-cols-[minmax(0,1fr)_3.2em]',
          onPointerDown && 'cursor-grab touch-none',
          pile.pileProps.role === 'button' && 'hover:border-accent',
          GAME_FOCUS_RING,
        )}
        style={{ minHeight: CARD_WIDTH, containerType: 'inline-size' }}
        title={pile.label}
      >
        {topCard && (library ? (
          <RevealedLibraryFace key={topCard.name} card={topCard} />
        ) : <PileFace card={topCard} />)}
        <ZoneReadout
          icon={ICON[pile.name]}
          label={library && !topCard ? pile.zoneLabel : undefined}
          count={pile.count}
          placement={!library ? 'below' : topCard ? 'beside' : 'row'}
        />
      </div>
      {pile.popup}
    </>
  );
}

const HAND_FAN = [-12, 0, 12] as const;

function HandTile() {
  const { t } = useTranslation();
  const { handCount, handPlacement } = usePlayerSeatContext();
  const label = t('ZoneStack.hand', { count: handCount });
  const backs = handPlacement === 'tray' ? HAND_FAN.slice(0, handCount) : [];
  return (
    <>
      <div
        role="img"
        aria-label={label}
        title={label}
        data-hand-tile
        className="relative shrink-0 overflow-hidden rounded-md border border-border-subtle bg-bg-sunken select-none"
        style={{ height: `min(${CARD_WIDTH}, 3.6em)` }}
      >
        <ZoneReadout icon={Hand} label={t('ZoneLabel.title.hand')} count={handCount} />
      </div>
      {backs.length > 0 && (
        <div
          aria-hidden
          className="relative grow overflow-hidden rounded-md border border-border-subtle bg-bg-sunken"
          style={{ containerType: 'size', maxHeight: `calc(${CARD_HEIGHT} * 1.8)` }}
        >
          {backs.map((angle, i) => (
            <span
              key={angle}
              className="absolute top-1/2 border border-border-strong bg-bg-surface bg-center bg-cover shadow-md"
              style={{
                backgroundImage: `url(${CARD_BACK_URL})`,
                width: 'min(52cqw, 56cqh)',
                aspectRatio: '72 / 102',
                left: `${50 + (i - (backs.length - 1) / 2) * 14}%`,
                borderRadius: CARD_CORNER_RADIUS,
                transform: `translate(-50%, -50%) rotate(${angle}deg)`,
              }}
            />
          ))}
        </div>
      )}
    </>
  );
}

export default function ZoneStack() {
  const { playerId, handPlacement } = usePlayerSeatContext();
  const { library, graveyard, exile } = useSeatPiles();

  return (
    <>
      <HandTile />
      {handPlacement !== 'tray' && (
        <>
          <Pile pile={library} playerId={playerId} />
          <div className="grid grow grid-cols-2" style={{ gap: `${INFO_GAP_EM}em`, maxHeight: `calc(${CARD_HEIGHT} * 1.35)` }}>
            <Pile pile={graveyard} playerId={playerId} />
            <Pile pile={exile} playerId={playerId} />
          </div>
        </>
      )}
    </>
  );
}
