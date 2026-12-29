import { useTranslation, Trans } from 'react-i18next';
import { Navigate } from 'react-router-dom';

import { Layout } from '@app/feature-wrappers/layout';
import { Images } from '@app/images';
import { server } from '@cockatrice/datatrice';
import { RouteEnum } from '@app/types';
import { useAppSelector } from '@app/store';

import './Initialize.css';

const Initialize = () => {
  const initialized = useAppSelector(state => server.Selectors.getInitialized(state));
  const { t } = useTranslation();

  return initialized
    ? <Navigate to={RouteEnum.LOGIN} />
    : (
      <Layout>
        <div className="Initialize">
          <div className="Initialize-content">
            <img src={Images.Logo} alt="" />
            <h1 className="mb-2.5 mt-5 font-medium">{t('Initialize.title')}</h1>
            <Trans
              i18nKey="Initialize.subtitle"
              components={{ 1: <p />, 2: <p /> }}
            />
          </div>

          <div className="Initialize-graphics">
            <div className="topLeft Initialize-graphics__square" />
            <div className="topRight Initialize-graphics__square" />
            <div className="bottomRight Initialize-graphics__square" />
            <div className="bottomLeft Initialize-graphics__square" />
            <div className="topBar Initialize-graphics__bar" />
            <div className="bottomBar Initialize-graphics__bar" />
          </div>
        </div>
      </Layout>
    );
}

export default Initialize;
