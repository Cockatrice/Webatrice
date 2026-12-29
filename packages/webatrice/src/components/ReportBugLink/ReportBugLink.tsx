import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { bugReportUrl } from '@app/utils';

export interface ReportBugLinkProps {
  className?: string;
  icon?: ReactNode;
}

export default function ReportBugLink({ className, icon }: ReportBugLinkProps) {
  const { pathname } = useLocation();
  const { t } = useTranslation();

  return (
    <a href={bugReportUrl(pathname)} target="_blank" rel="noopener noreferrer" title={t('ReportBugLink.hint')} className={className}>
      {icon}
      {t('ReportBugLink.label')}
    </a>
  );
}
