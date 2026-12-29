import type { TFunction } from 'i18next';
import type { LogParamsByKind, LogPlayer, LogSegment } from '@cockatrice/datatrice';
import { ZoneName, type ZoneNameValue } from '@cockatrice/sockatrice';
import { phaseLabel } from '@app/utils';
import { translatedLog, type LogValue } from './logTranslation';

// Players and servers choose these names, so one can match something every object has, such as "constructor".
const lookUp = (names: Record<string, string>, name: string) => Object.hasOwn(names, name) ? names[name] : undefined;

export function createLogContext(t: TFunction) {
  const playerName = (player: LogPlayer) => player.name ?? (
    player.id === undefined ? t('GameLog.player.unknown')
      : player.id < 0 ? t('GameLog.player.server') : t('GameLog.player.number', { id: player.id })
  );
  const c = (name: string | undefined | null): LogSegment => name
    ? { text: name, kind: 'card' } : { text: t('GameLog.card.unknown'), kind: 'plain' };
  const zones: Record<string, string> = {
    [ZoneName.TABLE]: 'battlefield',
    [ZoneName.HAND]: 'hand',
    [ZoneName.GRAVE]: 'graveyard',
    [ZoneName.EXILE]: 'exile',
    [ZoneName.DECK]: 'library',
    [ZoneName.SIDEBOARD]: 'sideboard',
    [ZoneName.STACK]: 'stack',
  } satisfies Record<ZoneNameValue, string>;
  const zoneLabel = (zone: string, form: 'own' | 'other' | 'bare') => {
    const key = lookUp(zones, zone);
    return key ? t(`GameLog.zone.${key}.${form}`) : t('GameLog.zone.custom', { zone });
  };
  const zoneLabelReveal = (zone: string, owner: boolean) => zoneLabel(zone, owner ? 'own' : 'other');
  const zoneLabelBare = (zone: string) => zoneLabel(zone, 'bare');
  // The zones whose line says whose they are. The library has its own texts, for its top and bottom.
  const ownedSources = ['hand', 'graveyard', 'sideboard'];
  const counterKeys: Record<string, string> = {
    life: 'life', w: 'white', u: 'blue', b: 'black', r: 'red', g: 'green', x: 'colorless', storm: 'other',
  };
  const displayCounterName = (name: string) => {
    const key = lookUp(counterKeys, name.toLowerCase());
    return !name ? t('GameLog.counter.unknown') : key ? t(`GameLog.counter.${key}`) : name;
  };

  const fromContext = (data: LogParamsByKind['cardMoved'], own: boolean, hasCardName: boolean) => {
    const ownership = own ? 'own' : 'other';
    const owner = playerName(data.sourceOwner);
    if (data.startZone === ZoneName.DECK) {
      const position = data.position === 0 ? 'top'
        : data.sourceCount > 0 && data.position === data.sourceCount ? 'bottom' : 'any';
      if (!hasCardName && position !== 'any') {
        return { nameOverride: t(`GameLog.sourceCard.${position}.${ownership}`, { owner }), from: '' };
      }
      return { from: t(`GameLog.source.library.${position}.${ownership}`, { owner }) };
    }
    const key = lookUp(zones, data.startZone);
    const source = key && ownedSources.includes(key) ? `${key}.${ownership}` : key;
    return { from: source ? t(`GameLog.source.${source}`, { owner }) : t('GameLog.source.custom', { zone: data.startZone }) };
  };
  return {
    playerName, c, zoneLabelReveal, zoneLabelBare, displayCounterName, fromContext,
    phaseName: (phase: number) => phaseLabel(t, phase, 'log'),
    line: (key: string, values?: Record<string, LogValue>) => translatedLog(t, key, values),
    label: (key: string, values?: Record<string, string | number>) => t(`GameLog.${key}`, values),
  };
}
export type LogContext = ReturnType<typeof createLogContext>;
