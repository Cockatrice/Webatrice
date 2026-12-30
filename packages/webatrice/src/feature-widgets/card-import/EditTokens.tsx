import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { Button, InputField, SelectField } from '@app/components';
import { useGridRows } from '@app/hooks';
import { askBeforeLeaving, setLeaveGuard, type Token } from '@app/services';

import {
  buildAddTokenSchema,
  buildTokenDataSchema,
  readTokenData,
  TOKEN_COLORS,
  type AddTokenValues,
  type TokenData,
} from './customTokens';
import { focusIsLost } from './focusIsLost';
import LossPrompt from './LossPrompt';
import { useEditTokens } from './useEditTokens';

import './CardDatabase.css';

function saveTextFile(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/xml' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

interface TokenDataFormProps {
  token: Token;
  onSubmit: (data: TokenData) => Promise<void>;
  onRemove: () => Promise<void>;
}

const TokenDataForm = ({ token, onSubmit, onRemove }: TokenDataFormProps) => {
  const { t } = useTranslation();
  const original = useMemo(() => readTokenData(token), [token]);
  const resolver = useMemo(() => zodResolver(buildTokenDataSchema(t, original)), [t, original]);
  const { control, handleSubmit, reset, formState } = useForm<TokenData>({
    defaultValues: original,
    resolver,
  });

  // Compared with the token as last saved, so anything typed while a save runs stays and still counts as unsaved.
  const values = useWatch({ control });
  const dirty = values.color !== original.color || values.pt !== original.pt || values.annotation !== original.annotation;
  const [leaving, setLeaving] = useState<{ go: () => void; stay?: () => void } | null>(null);
  const editedField = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => setLeaveGuard((go, stay) => {
    if (dirty) {
      leaving?.stay?.();
      setLeaving({ go, stay });
    } else {
      go();
    }
  }));

  // A save that was still running when they left has finished, so there is nothing to ask.
  useEffect(() => {
    if (leaving && !dirty) {
      setLeaving(null);
      leaving.go();
    }
  }, [leaving, dirty]);

  // Both answers close the prompt first, so that focus is back in the window before they move it.
  const keep = () => {
    flushSync(() => setLeaving(null));
    leaving?.stay?.();
    editedField.current?.focus();
  };
  const discard = () => {
    flushSync(() => {
      setLeaving(null);
      reset(original);
    });
    leaving?.go();
  };

  const colorOptions = TOKEN_COLORS.map((color) => ({
    value: color,
    label: t(`EditTokens.color.${color}`),
  }));

  return (
    <form
      className="cardDatabase-tokenForm"
      onSubmit={handleSubmit(onSubmit)}
      onChange={(e) => {
        editedField.current = e.target as HTMLElement;
      }}
      aria-label={t('EditTokens.data')}
    >
      <InputField label={t('EditTokens.label.name')} value={token.name.value} onChange={() => {}} disabled />
      <Controller
        name="color"
        control={control}
        render={({ field }) => (
          <SelectField
            label={t('EditTokens.label.color')}
            options={colorOptions}
            value={field.value}
            onChange={field.onChange}
          />
        )}
      />
      <Controller
        name="pt"
        control={control}
        render={({ field, fieldState }) => (
          <InputField
            {...field}
            label={t('EditTokens.label.pt')}
            error={fieldState.error?.message}
            touched={fieldState.isTouched || formState.isSubmitted}
          />
        )}
      />
      <Controller
        name="annotation"
        control={control}
        render={({ field, fieldState }) => (
          <InputField
            {...field}
            label={t('EditTokens.label.annotation')}
            error={fieldState.error?.message}
            touched={fieldState.isTouched || formState.isSubmitted}
          />
        )}
      />
      <div className="cardDatabase-actions">
        <Button variant="danger" onClick={onRemove}>{t('EditTokens.button.remove')}</Button>
        <Button type="submit" variant="primary" disabled={!dirty || formState.isSubmitting}>
          {t('EditTokens.button.apply')}
        </Button>
      </div>
      {leaving && !formState.isSubmitting && (
        <LossPrompt
          title={t('EditTokens.unsaved.title')}
          message={t('EditTokens.unsaved.message', { name: token.name.value })}
          cancelLabel={t('EditTokens.unsaved.keep')}
          confirmLabel={t('EditTokens.unsaved.discard')}
          onCancel={keep}
          onConfirm={discard}
        />
      )}
    </form>
  );
};

const EditTokens = () => {
  const { t } = useTranslation();
  const editor = useEditTokens();
  const resolver = useMemo(() => zodResolver(buildAddTokenSchema(t)), [t]);
  const { control, handleSubmit, reset, setError, formState: { isSubmitted, isSubmitting } } = useForm<AddTokenValues>({
    defaultValues: { name: '' },
    resolver,
  });

  const list = useRef<HTMLUListElement>(null);
  const selectedName = editor.selected?.name.value;
  const select = (name: string) => {
    if (name === selectedName) {
      return;
    }
    askBeforeLeaving(() => {
      editor.select(name);
      const index = editor.tokens.findIndex((token) => token.name.value === name);
      list.current?.querySelectorAll<HTMLElement>('[role="option"]')[index]?.focus();
    });
  };

  // The field a new token is named in is disabled while it's added, so it can't keep focus.
  useEffect(() => {
    if (selectedName !== undefined && focusIsLost()) {
      list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    }
  }, [selectedName]);

  const { getRowProps } = useGridRows({
    keys: editor.tokens.map((token) => token.name.value),
    selectedKey: selectedName ?? null,
    onSelect: select,
    onActivate: select,
  });

  const add = handleSubmit(async ({ name }) => {
    const confirm = () => new Promise<boolean>((resolve) => {
      askBeforeLeaving(() => resolve(true), () => resolve(false));
    });
    const outcome = await editor.addToken(name, confirm);
    if (outcome === 'conflict') {
      setError('name', { type: 'server', message: t('EditTokens.validation.conflict') });
    } else if (outcome === 'added') {
      reset({ name: '' });
    }
  });

  return (
    <div className="cardDatabase-tokens">
      <div className="cardDatabase-tokenList">
        <h3>{t('EditTokens.list')}</h3>
        {editor.tokens.length === 0 && !editor.loading ? (
          <div className="cardDatabase-empty">{t('EditTokens.empty')}</div>
        ) : (
          <ul ref={list} role="listbox" aria-label={t('EditTokens.list')}>
            {editor.tokens.map((token) => (
              <li
                key={token.name.value}
                {...getRowProps(token.name.value)}
                role="option"
                aria-selected={editor.selected === token}
                className={editor.selected === token ? 'is-selected' : ''}
                onClick={() => select(token.name.value)}
              >
                {token.name.value}
              </li>
            ))}
          </ul>
        )}
        <form className="cardDatabase-addToken" onSubmit={add} aria-label={t('EditTokens.button.add')}>
          <Controller
            name="name"
            control={control}
            render={({ field, fieldState }) => (
              <InputField
                {...field}
                label={t('EditTokens.label.newName')}
                disabled={editor.loading || isSubmitting}
                error={fieldState.error?.message}
                touched={fieldState.isTouched || isSubmitted}
              />
            )}
          />
          <Button type="submit" className="self-start" disabled={editor.loading || isSubmitting}>{t('EditTokens.button.add')}</Button>
        </form>
        <Button
          className="mt-3"
          disabled={editor.tokens.length === 0}
          onClick={() => saveTextFile('TK.xml', editor.exportXml())}
        >
          {t('EditTokens.button.export')}
        </Button>
      </div>

      <div className="cardDatabase-tokenData">
        <h3>{t('EditTokens.data')}</h3>
        {editor.selected ? (
          <TokenDataForm
            key={selectedName}
            token={editor.selected}
            onSubmit={editor.updateSelected}
            onRemove={editor.removeSelected}
          />
        ) : (
          <div className="cardDatabase-empty">{t('EditTokens.selectHint')}</div>
        )}
      </div>

      {editor.error && (
        <div className="cardDatabase-error" role="alert">
          {t(`EditTokens.error.${editor.error.key}`, { error: editor.error.detail })}
        </div>
      )}
    </div>
  );
};

export default EditTokens;
