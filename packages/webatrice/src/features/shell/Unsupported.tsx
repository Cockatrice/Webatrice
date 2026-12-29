import { useTranslation } from 'react-i18next';

import { Layout } from '@app/feature-wrappers/layout';

const Unsupported = () => {
  const { t } = useTranslation();

  return (
    <Layout className="flex items-center justify-center p-5">
      <div className="w-[600px] max-w-full rounded-ui border border-border-subtle bg-bg-surface p-10 text-center">
        <h1 className="mb-2 font-display text-[32px] font-semibold leading-tight">{t('Unsupported.title')}</h1>
        <p className="mb-10">{t('Unsupported.subtitle1')}</p>
        <p className="text-text-secondary">{t('Unsupported.subtitle2')}</p>
      </div>
    </Layout>
  );
};

export default Unsupported;
