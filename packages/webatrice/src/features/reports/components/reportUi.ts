import type { TFunction } from 'i18next';

import type { ReportListLoadState } from '../hooks/useReportListLoad';

export function listStatusText(t: TFunction, loadState: ReportListLoadState, count: number): string {
  if (loadState === 'loading') {
    return t('Reports.loading');
  }
  if (loadState === 'failed') {
    return t('Reports.loadFailed');
  }
  return t('Reports.count', { count });
}
