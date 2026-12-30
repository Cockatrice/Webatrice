import { memo, useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, CheckboxField, InputField, SelectField, TextInput } from '@app/components';
import { DialogShell } from '@app/dialogs';
import { xmlText } from '@app/services';
import { cx } from '@app/utils';
import { useGameDialogsContext } from '../../components/ui/GameDialogsContext';
import {
  MAX_ANNOTATION_LEN,
  MAX_NAME_LEN,
  MAX_PT_LEN,
  useCreateTokenDialog,
} from './useCreateTokenDialog';

export interface CreateTokenSubmit {
  name: string;
  color: string;
  pt: string;
  annotation: string;
  destroyOnZoneChange: boolean;
  faceDown: boolean;
  providerId?: string;
}

const COLOR_OPTIONS = [
  { value: 'w', key: 'w' },
  { value: 'u', key: 'u' },
  { value: 'b', key: 'b' },
  { value: 'r', key: 'r' },
  { value: 'g', key: 'g' },
  { value: 'm', key: 'm' },
  { value: '', key: 'c' },
] as const;

function CreateTokenDialog() {
  const { t } = useTranslation();
  const formId = useId();
  const {
    createTokenOpen: isOpen,
    createTokenInitial: initial,
    handleCreateTokenSubmit: onSubmit,
    closeCreateToken: onCancel,
  } = useGameDialogsContext();
  const {
    name,
    color,
    pt,
    annotation,
    destroyOnZoneChange,
    faceDown,
    error,
    search,
    filteredTokens,
    selectedTokenName,
    setSearch,
    selectPredefinedToken,
    handleNameChange,
    setColor,
    setPT,
    setAnnotation,
    setDestroyOnZoneChange,
    setFaceDown,
    handleSubmit,
  } = useCreateTokenDialog({ isOpen, onSubmit, initial });

  return (
    <DialogShell
      isOpen={isOpen}
      handleClose={onCancel}
      title={t('CreateTokenDialog.title')}
      maxWidth="max-w-3xl"
      footer={(
        <>
          <Button variant="quiet" onClick={onCancel}>{t('Common.action.cancel')}</Button>
          <Button type="submit" form={formId} variant="primary">{t('Common.action.create')}</Button>
        </>
      )}
    >
      <form id={formId} onSubmit={handleSubmit} className="grid gap-5 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <TextInput label={t('CreateTokenDialog.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="h-32 flex-auto overflow-y-auto rounded-md border border-border-subtle sm:h-[240px]">
            {filteredTokens.length === 0 ? (
              <p className="p-3 italic text-text-muted">{t('CreateTokenDialog.noTokens')}</p>
            ) : (
              <ul>
                {filteredTokens.map((token) => {
                  const tokenName = token.name?.value ?? '';
                  const selected = tokenName === selectedTokenName;
                  return (
                    <li key={tokenName}>
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => selectPredefinedToken(token)}
                        className={cx(
                          'block w-full px-3 py-1.5 text-left [overflow-wrap:anywhere]',
                          'focus-visible:outline-solid focus-visible:outline-2',
                          'focus-visible:-outline-offset-2 focus-visible:outline-accent',
                          selected ? 'bg-accent/20 text-text-primary' : 'hover:bg-bg-elevated hover:text-text-primary',
                        )}
                      >
                        {tokenName}
                        <span className="block text-xs text-text-muted">{xmlText(token.prop?.value?.type)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {selectedTokenName && (
            <p className="rounded-md bg-bg-elevated px-3 py-2 text-xs [overflow-wrap:anywhere]">
              <strong>{selectedTokenName}</strong>
              {pt ? ` — ${pt}` : ''}
            </p>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <InputField
            data-autofocus
            label={t('EditTokens.label.name')}
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
            error={error ?? undefined}
            touched
            disabled={faceDown}
            maxLength={MAX_NAME_LEN}
          />
          <SelectField
            label={t('EditTokens.label.color')}
            value={color}
            onChange={(e) => setColor(e.target.value)}
            options={COLOR_OPTIONS.map(({ value, key }) => ({ value, label: t(`EditTokens.color.${key}`) }))}
            disabled={faceDown}
          />
          <InputField
            label={t('EditTokens.label.pt')}
            placeholder={t('CreateTokenDialog.placeholder.powerToughness')}
            value={pt}
            onChange={(e) => setPT(e.target.value.slice(0, MAX_PT_LEN))}
            disabled={faceDown}
            maxLength={MAX_PT_LEN}
          />
          <InputField
            label={t('EditTokens.label.annotation')}
            value={annotation}
            onChange={(e) => setAnnotation(e.target.value.slice(0, MAX_ANNOTATION_LEN))}
            maxLength={MAX_ANNOTATION_LEN}
          />
          <CheckboxField
            label={t('CreateTokenDialog.destroyOnZoneChange')}
            value={destroyOnZoneChange}
            onChange={(e) => setDestroyOnZoneChange(e.target.checked)}
          />
          <CheckboxField
            label={t('CreateTokenDialog.faceDown')}
            value={faceDown}
            onChange={(e) => setFaceDown(e.target.checked)}
          />
        </div>
      </form>
    </DialogShell>
  );
}

export default memo(CreateTokenDialog);
