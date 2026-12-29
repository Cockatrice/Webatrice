import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';

export default function Spinner({ size }: { size: number }) {
  const { t } = useTranslation();
  return <Loader2 size={size} role="progressbar" aria-label={t('RouteLoading.loading')} className="animate-spin text-accent" />;
}
