import { useTranslation } from 'react-i18next';

import { cardProperties, xmlText, type CardDTO } from '@app/services';

import Card from '../Card/Card';

import './CardDetails.css';

interface CardProps {
  card: CardDTO;
}

const CardDetails = ({ card }: CardProps) => {
  const { t } = useTranslation();
  const { manacost, cmc, coloridentity, colors, maintype, type, side, layout, pt } = cardProperties(card ?? {});
  const text = xmlText(card?.text);

  return (
    <div className='cardDetails'>
      <div className='cardDetails-card'>
        <Card card={card} />
      </div>

      {
        card && (
          <div>
            <div className='cardDetails-attributes'>
              <div className='cardDetails-attribute'>
                <span className='cardDetails-attribute__label'>{t('CardDetails.label.name')}</span>
                <span className='cardDetails-attribute__value'>{card.name?.value}</span>
              </div>

              {pt && (
                <div className='cardDetails-attribute'>
                  <span className='cardDetails-attribute__label'>{t('CardDetails.label.pt')}</span>
                  <span className='cardDetails-attribute__value'>{pt}</span>
                </div>
              )}

              {manacost && (
                <div className='cardDetails-attribute'>
                  <span className='cardDetails-attribute__label'>{t('CardDetails.label.cost')}</span>
                  <span className='cardDetails-attribute__value'>{manacost.replace(/\{|\}/g, '')}</span>
                </div>
              )}

              {cmc && (
                <div className='cardDetails-attribute'>
                  <span className='cardDetails-attribute__label'>{t('CardDetails.label.cmc')}</span>
                  <span className='cardDetails-attribute__value'>{cmc}</span>
                </div>
              )}

              {coloridentity && (
                <div className='cardDetails-attribute'>
                  <span className='cardDetails-attribute__label'>{t('CardDetails.label.identity')}</span>
                  <span className='cardDetails-attribute__value'>{coloridentity}</span>
                </div>
              )}

              {colors && (
                <div className='cardDetails-attribute'>
                  <span className='cardDetails-attribute__label'>{t('CardDetails.label.colors')}</span>
                  <span className='cardDetails-attribute__value'>{colors}</span>
                </div>
              )}

              {maintype && (
                <div className='cardDetails-attribute'>
                  <span className='cardDetails-attribute__label'>{t('CardDetails.label.mainType')}</span>
                  <span className='cardDetails-attribute__value'>{maintype}</span>
                </div>
              )}

              {type && (
                <div className='cardDetails-attribute'>
                  <span className='cardDetails-attribute__label'>{t('CardDetails.label.type')}</span>
                  <span className='cardDetails-attribute__value'>{type}</span>
                </div>
              )}

              {side && (
                <div className='cardDetails-attribute'>
                  <span className='cardDetails-attribute__label'>{t('CardDetails.label.side')}</span>
                  <span className='cardDetails-attribute__value'>{side}</span>
                </div>
              )}

              {layout && (
                <div className='cardDetails-attribute'>
                  <span className='cardDetails-attribute__label'>{t('CardDetails.label.layout')}</span>
                  <span className='cardDetails-attribute__value'>{layout}</span>
                </div>
              )}
            </div>

            {text && (
              <div className='cardDetails-text'>
                <div className='cardDetails-text__current'>
                  {text.trim()}
                </div>
              </div>
            )}
          </div>
        )
      }
    </div>
  );
};

export default CardDetails;
