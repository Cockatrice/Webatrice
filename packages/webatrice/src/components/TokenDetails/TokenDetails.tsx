import { useTranslation } from 'react-i18next';

import { cardProperties, xmlText, type TokenDTO } from '@app/services';

import Token from '../Token/Token';

import './TokenDetails.css';

interface TokenProps {
  token: TokenDTO;
}

const TokenDetails = ({ token }: TokenProps) => {
  const { t } = useTranslation();
  const { pt, colors, maintype, type } = cardProperties(token ?? {});
  const text = xmlText(token?.text);

  return (
    <div className='tokenDetails'>
      <div className='tokenDetails-token'>
        <Token token={token} />
      </div>

      {
        token && token.prop?.value && (
          <div>
            <div className='tokenDetails-attributes'>
              <div className='tokenDetails-attribute'>
                <span className='tokenDetails-attribute__label'>{t('CardDetails.label.name')}</span>
                <span className='tokenDetails-attribute__value'>{token.name?.value}</span>
              </div>

              {pt && (
                <div className='tokenDetails-attribute'>
                  <span className='tokenDetails-attribute__label'>{t('CardDetails.label.pt')}</span>
                  <span className='tokenDetails-attribute__value'>{pt}</span>
                </div>
              )}

              {colors && (
                <div className='tokenDetails-attribute'>
                  <span className='tokenDetails-attribute__label'>{t('CardDetails.label.colors')}</span>
                  <span className='tokenDetails-attribute__value'>{colors}</span>
                </div>
              )}

              {maintype && (
                <div className='tokenDetails-attribute'>
                  <span className='tokenDetails-attribute__label'>{t('CardDetails.label.mainType')}</span>
                  <span className='tokenDetails-attribute__value'>{maintype}</span>
                </div>
              )}

              {type && (
                <div className='tokenDetails-attribute'>
                  <span className='tokenDetails-attribute__label'>{t('CardDetails.label.type')}</span>
                  <span className='tokenDetails-attribute__value'>{type}</span>
                </div>
              )}
            </div>

            {text && (
              <div className='tokenDetails-text'>
                <div className='tokenDetails-text__current'>
                  {text}
                </div>
              </div>
            )}
          </div>
        )
      }

    </div>
  );
}

export default TokenDetails;
