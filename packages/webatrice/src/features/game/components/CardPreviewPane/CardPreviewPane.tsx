import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronLeft, ChevronUp, ExternalLink, X } from 'lucide-react';

import { CardRelatedLinks, IconButton, ManaSymbols, Segmented, SymbolText } from '@app/components';
import { cx } from '@app/utils';

import { GAME_FOCUS_RING } from '../ui/focusRing';
import { CARD_CORNER_RADIUS } from '../ui/SeatCard/cardSize';
import PreviewCardImage from '../ui/PreviewCardImage/PreviewCardImage';
import { useCardPreviewPane, type PreviewMode } from './useCardPreviewPane';

const MODES: ReadonlyArray<{ mode: PreviewMode; key: string }> = [
  { mode: 'image', key: 'modeImage' },
  { mode: 'text', key: 'modeDescription' },
  { mode: 'both', key: 'modeBoth' },
];

export default function CardPreviewPane() {
  const { t } = useTranslation();
  const pane = useCardPreviewPane();
  const { mode, activeCard, override, hoveredCard, text, detail } = pane;
  const showImage = mode === 'image' || mode === 'both';
  const showText = mode === 'text' || mode === 'both';

  return (
    <section
      ref={pane.paneRef}
      aria-label={t('CardPreviewPane.label')}
      data-testid="card-preview-pane"
      className={cx(
        'flex flex-col gap-1.5 border-b border-border-subtle px-2 pb-2 pt-1.5 [container-type:inline-size]',
        pane.hidden || pane.isPopupOpen ? 'shrink-0' : 'min-h-[11rem]',
      )}
    >
      <div className="flex h-7 shrink-0 items-center gap-1">
        <h2 className="mr-auto truncate px-1 text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
          {t('CardPreviewPane.title')}
        </h2>
        <IconButton
          size="sm"
          className="h-6 w-6 board-motion"
          onClick={pane.togglePopup}
          active={pane.isPopupOpen}
          label={pane.isPopupOpen ? t('CardPreviewPane.closePreview') : t('CardPreviewPane.openPreview')}
        >
          {pane.isPopupOpen ? <X size={14} /> : <ExternalLink size={14} />}
        </IconButton>
        <IconButton
          size="sm"
          className="h-6 w-6 board-motion"
          onClick={pane.toggleHidden}
          aria-expanded={!pane.hidden}
          label={pane.hidden ? t('CardPreviewPane.show') : t('CardPreviewPane.hide')}
        >
          {pane.hidden ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </IconButton>
      </div>
      {!pane.hidden && (
        <Segmented<PreviewMode>
          label={t('CardPreviewPane.modes')}
          value={mode}
          onChange={pane.setMode}
          items={MODES.map(({ mode: m, key }) => ({ value: m, label: t(`CardPreviewPane.${key}`) }))}
          className={cx(
            'board-motion max-w-full shrink-0 self-start [&>button]:px-2 [&>button]:py-0.5 [&>button]:wrap-anywhere',
            '@max-[16rem]:flex-wrap @max-[16rem]:[&>button]:px-1 @max-[16rem]:[&>button]:min-h-6',
            'forced-colors:[&>button[aria-checked=true]]:underline',
          )}
        />
      )}
      {!pane.hidden && (
        <div className={cx(
          'flex min-h-0 flex-col gap-2',
          // Reserve the same slot through loading and clearing. Let it shrink for the log.
          !pane.isPopupOpen && mode === 'image' && 'h-[min(42vh,100cqw*7/5)]',
          !pane.isPopupOpen && mode === 'text' && 'h-[32vh]',
          !pane.isPopupOpen && mode === 'both' && 'h-[44vh]',
          mode === 'both' && '@min-[28rem]:flex-row',
        )}>
          {pane.isPopupOpen ? (
            <button
              type="button"
              onClick={pane.togglePopup}
              className={cx(
                'flex min-h-20 w-full flex-col items-center justify-center gap-1 rounded-ui border border-dashed border-accent/40',
                'bg-accent/5 p-2 text-center text-[11px] text-text-muted hover:bg-accent/10 board-motion transition-colors',
                'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-accent',
              )}
              style={{ borderRadius: CARD_CORNER_RADIUS }}
            >
              <ExternalLink size={18} className="text-accent" aria-hidden />
              <span className="italic">{t('CardPreviewPane.previewInWindow')}</span>
              <span className="text-[10px] uppercase tracking-widest text-accent">{t('CardPreviewPane.bringBack')}</span>
            </button>
          ) : !activeCard ? (
            <div className="flex flex-1 items-center justify-center rounded-ui bg-bg-sunken/40 p-2 text-center text-xs text-text-muted">
              {t('CardPreviewPane.hoverToPreview')}
            </div>
          ) : (
            <>
              {showImage && (
                <div className="flex min-h-0 min-w-0 flex-[1.2] items-center justify-center [container-type:size]">
                  <PreviewCardImage
                    src={pane.imageUrl}
                    onError={pane.onImageError}
                    name={activeCard.name}
                    className="h-[min(100cqh,100cqw*7/5)] shrink-0 shadow-md data-sideways:h-[min(100cqh,100cqw*5/7)]"
                    style={{ borderRadius: CARD_CORNER_RADIUS, imageRendering: '-webkit-optimize-contrast' }}
                  />
                </div>
              )}
              {showText && (
                <div
                  // Its own element, never the empty message's, so losing the preview removes it.
                  key="description"
                  ref={pane.descriptionRef}
                  onFocus={pane.onDescriptionFocus}
                  onBlur={pane.onDescriptionBlur}
                  role="group"
                  aria-label={t('CardPreviewPane.modeDescription')}
                  tabIndex={0}
                  className={cx(
                    'scrollable flex min-h-0 min-w-0 flex-1 flex-col gap-1.5 wrap-anywhere',
                    'rounded-ui border border-border-subtle bg-bg-sunken/60 p-2 text-xs text-text-primary',
                    GAME_FOCUS_RING,
                  )}
                >
                  {pane.previousInStack && (
                    <button
                      type="button"
                      onClick={pane.back}
                      className={cx(
                        'inline-flex max-w-full items-center gap-1 self-start font-medium text-text-secondary hover:text-text-primary',
                        'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-accent',
                      )}
                      title={t('CardPreviewPane.backTo', { name: pane.previousInStack.name })}
                    >
                      <ChevronLeft size={12} aria-hidden />
                      <span className="truncate">{t('CardPreviewPane.backTo', { name: pane.previousInStack.name })}</span>
                    </button>
                  )}
                  <div className="flex flex-wrap items-start justify-between gap-1">
                    <span className="text-[13px] font-semibold leading-tight">{text.name}</span>
                    {text.mana && (
                      <ManaSymbols cost={text.mana} size={14} className="max-w-full flex-wrap" />
                    )}
                  </div>
                  {text.type && <div className="italic text-text-secondary">{text.type}</div>}
                  {text.oracle && (
                    <div className="whitespace-pre-line leading-snug">
                      <SymbolText text={text.oracle} />
                    </div>
                  )}
                  {text.flavor && (
                    <div className="whitespace-pre-line border-t border-border-subtle pt-1.5 italic leading-snug text-text-muted">
                      {text.flavor}
                    </div>
                  )}
                  {!override && hoveredCard?.annotation && (
                    <div className="italic text-text-secondary">{hoveredCard.annotation}</div>
                  )}
                  {(text.pt || text.loyalty) && (
                    <div className="text-right font-semibold tabular-nums">{text.pt ?? text.loyalty}</div>
                  )}
                  {!override && !text.pt && !text.loyalty && hoveredCard?.pt && (
                    <div className="text-right font-semibold tabular-nums">{hoveredCard.pt}</div>
                  )}
                  {pane.detailFetchState === 'loading' && (
                    <div className="italic text-text-muted">{t('CardPreviewPane.loading')}</div>
                  )}
                  {detail && (
                    <CardRelatedLinks
                      key={pane.activeKey}
                      faces={detail.card_faces}
                      allParts={detail.all_parts}
                      parentName={detail.name}
                      parentTypeLine={text.type || detail.type_line}
                      currentFaceName={text.name}
                      onNavigate={pane.navigate}
                    />
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
