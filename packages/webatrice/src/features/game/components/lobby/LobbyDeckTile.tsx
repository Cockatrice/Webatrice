import { BracketBadge, DeckArt } from '@app/components';

interface LobbyDeckTileProps {
  name: string;
  artUrl: string | null;
  bracket?: number;
  onSelect: () => void;
}

export default function LobbyDeckTile({ name, artUrl, bracket, onSelect }: LobbyDeckTileProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      onFocus={({ currentTarget }) => {
        // Firefox can leave a tile half hidden. A mouse press must not move it before the click lands.
        if (currentTarget.matches(':focus-visible')) {
          currentTarget.scrollIntoView({ block: 'nearest' });
        }
      }}
      className={[
        // The scroll margin keeps a focused tile clear of the sticky format heading.
        'group relative flex h-28 w-full scroll-mt-9 scroll-mb-2 items-end overflow-hidden rounded-ui text-left',
        'border border-border-subtle hover:border-accent board-motion transition-colors',
        'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
      ].join(' ')}
    >
      <DeckArt
        url={artUrl}
        // A whole long name can reach above the gradient, so the art dims behind it.
        className="absolute inset-0 h-full w-full group-hover:brightness-60 group-focus-visible:brightness-60"
      />
      <span
        className={[
          'relative flex w-full items-end gap-1.5 px-2 pb-1.5 pt-5',
          'bg-linear-to-t/srgb from-over-art-backdrop/90 via-over-art-backdrop/70 via-70% to-transparent',
        ].join(' ')}
      >
        <span
          title={name}
          className={[
            'line-clamp-3 min-w-0 flex-1 wrap-break-word text-[13px] font-semibold leading-tight text-over-art-text',
            // Decks can differ only at the end of a long name. The tile keeps its size, so nothing moves.
            'group-hover:line-clamp-none group-focus-visible:line-clamp-none',
          ].join(' ')}
        >
          {name}
        </span>
        {bracket != null && <BracketBadge level={bracket} solid />}
      </span>
    </button>
  );
}
