import { useTranslation } from 'react-i18next';

import { Button, Checkbox } from '@app/components';
import type { DeckUploadDestination } from '../hooks/useDeckList';

export function uploadBlocked(destination?: DeckUploadDestination): boolean {
  return !!destination && (destination.pending || !!destination.error || (!!destination.publicPath && !destination.confirmed));
}

export function DeckUploadNotice({ destination, review = true }: { destination?: DeckUploadDestination; review?: boolean }) {
  const { t } = useTranslation();
  if (!destination) {
    return null;
  }
  const { error, pending, retry, publicPath, confirmed, confirm } = destination;
  if (error) {
    return (
      <div role="alert" className="mt-3 flex items-center gap-2 text-sm text-danger">
        <span>{error}</span>
        {retry && <Button size="sm" onClick={retry}>{t('Decks.retry')}</Button>}
      </div>
    );
  }
  if (pending) {
    return <p role="status" className="mt-3 text-sm text-text-secondary">{t('Decks.checkingFolder')}</p>;
  }
  if (!publicPath || !review) {
    return null;
  }
  return (
    <div className="mt-3 space-y-2 rounded-ui border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-text-primary">
      <p role="alert">{t('Decks.publicFolder')}</p>
      <p className="break-all font-medium"><bdi>{publicPath}</bdi></p>
      <Checkbox checked={confirmed} onChange={confirm} label={t('Decks.confirmPublic')} />
    </div>
  );
}
