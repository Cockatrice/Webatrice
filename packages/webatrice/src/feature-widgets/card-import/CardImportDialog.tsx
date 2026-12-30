import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { tabIds, Tabs } from '@app/components';
import { DialogShell } from '@app/dialogs';
import { askBeforeLeaving, leaveAfterSaving } from '@app/services';

import CardDatabaseOverview from './CardDatabaseOverview';
import CardImportForm from './CardImportForm';
import EditTokens from './EditTokens';
import ManageSets from './ManageSets';

export const CARD_DATABASE_TABS = ['import', 'database', 'sets', 'tokens'] as const;
export type CardDatabaseTab = (typeof CARD_DATABASE_TABS)[number];

export interface CardImportDialogProps {
  isOpen: boolean;
  handleClose: () => void;
  initialTab?: CardDatabaseTab;
}

const CardImportDialog = ({ isOpen, ...props }: CardImportDialogProps) => (
  isOpen ? <OpenCardImportDialog {...props} /> : null
);

const OpenCardImportDialog = ({ handleClose, initialTab = 'import' }: Omit<CardImportDialogProps, 'isOpen'>) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<CardDatabaseTab>(initialTab);
  const tabsId = useId();
  const ids = tabIds(tabsId, tab);

  const viewSets = () => {
    setTab('sets');
    document.getElementById(tabIds(tabsId, 'sets').tab)?.focus(); // The button that led here goes with its tab.
  };

  return (
    <DialogShell
      isOpen
      handleClose={() => askBeforeLeaving(handleClose)}
      title={t('CardImportDialog.title')}
      maxWidth="max-w-[900px]"
      contentClassName="flex flex-col !p-0"
    >
      <Tabs
        tabsId={tabsId}
        manual
        label={t('CardImportDialog.title')}
        items={CARD_DATABASE_TABS.map((value) => ({ value, label: t(`CardImportDialog.tab.${value}`) }))}
        value={tab}
        onChange={(next) => next !== tab && askBeforeLeaving(() => setTab(next))}
      />
      <div id={ids.panel} role="tabpanel" aria-labelledby={ids.tab} className="min-h-0 overflow-y-auto px-5 py-4">
        {tab === 'import' && <CardImportForm onSubmit={handleClose} onViewSets={viewSets} />}
        {tab === 'database' && <CardDatabaseOverview onViewSets={viewSets} />}
        {tab === 'sets' && <ManageSets onSaved={() => leaveAfterSaving(handleClose)} onCancel={handleClose} />}
        {tab === 'tokens' && <EditTokens />}
      </div>
    </DialogShell>
  );
};

export default CardImportDialog;
