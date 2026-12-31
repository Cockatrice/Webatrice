import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  cardDatabaseService,
  CUSTOM_TOKEN_SET,
  StaleTokenError,
  TokenNameConflictError,
  writeCockatriceXml,
  type Card,
  type Token,
} from '@app/services';

import { toCardDataError, type CardDataError } from './cardDataError';
import { applyTokenData, createCustomToken, type TokenData } from './customTokens';

export type AddTokenOutcome = 'added' | 'conflict' | 'cancelled' | 'failed';
type TokenEditError = CardDataError | { key: 'propertyText' | 'stale' | 'nameCheck' };

export interface EditTokens {
  loading: boolean;
  saving: boolean;
  error: TokenEditError | null;
  tokens: Token[];
  selected: Token | null;
  select: (name: string | null) => void;
  /** `confirm` runs once the name is known to be free, and again before the new token replaces the selected one. */
  addToken: (name: string, confirm?: () => Promise<boolean>) => Promise<AddTokenOutcome>;
  updateSelected: (data: TokenData) => Promise<void>;
  removeSelected: () => Promise<void>;
  exportXml: () => string;
}

const byName = (a: Token, b: Token) => a.name.value.localeCompare(b.name.value);

function tokenForExport(token: Token): Card {
  // V3 imports put prop last and display settings before the token flag. Write a v4 copy
  // for every token, preserving explicit flags and supplying only the implicit legacy flag.
  const {
    name, text, prop, localizations, set, token: flag = { value: '1' },
    tablerow, cipt, upsidedown, landscapeOrientation, ...relationsAndExtensions
  }: Card & { localizations?: unknown } = token;
  const card = {
    name, text, prop, localizations, set, ...relationsAndExtensions,
    token: flag, tablerow, cipt, upsidedown, landscapeOrientation,
  };
  return card;
}

export function useEditTokens(): EditTokens {
  const [tokens, setTokens] = useState<Token[]>([]);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingWrites, setPendingWrites] = useState(0);
  const [error, setError] = useState<TokenEditError | null>(null);

  useEffect(() => {
    let cancelled = false;
    cardDatabaseService.getCustomTokens().then((loaded) => {
      if (!cancelled) {
        setTokens([...loaded].sort(byName));
        setLoading(false);
      }
    }).catch((e: Error) => {
      if (!cancelled) {
        setError(toCardDataError('load', e));
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback(async (
    changed: Token[], removed: string[], mode: 'add' | { original: Token },
  ): Promise<'saved' | 'conflict' | 'failed'> => {
    // An edit and a removal can overlap. Export must wait for both.
    setPendingWrites(count => count + 1);
    setError(null);
    let saved: Token[];
    try {
      saved = await cardDatabaseService.saveCustomTokens(changed, removed, mode);
    } catch (e) {
      if (mode === 'add' && e instanceof TokenNameConflictError) {
        return 'conflict';
      }
      setError(e instanceof StaleTokenError ? { key: 'stale' } : toCardDataError('save', e));
      return 'failed';
    } finally {
      setPendingWrites(count => count - 1);
    }
    setTokens([...saved].sort(byName));
    if (removed.length) {
      setSelectedName(name => name && removed.includes(name) ? null : name);
    }
    return 'saved';
  }, []);

  const selected = useMemo(
    () => tokens.find((token) => token.name.value === selectedName) ?? null,
    [tokens, selectedName],
  );

  const addToken = async (rawName: string, confirm = () => Promise.resolve(true)): Promise<AddTokenOutcome> => {
    if (loading) {
      throw new Error('Custom tokens are still loading');
    }
    const name = rawName.trim();
    const local = tokens.some((token) => token.name.value.toLowerCase() === name.toLowerCase());
    setError(null);
    try {
      if (local || await cardDatabaseService.isNameTaken(name)) {
        return 'conflict';
      }
    } catch (e) {
      console.error('Could not check a token name', e);
      setError({ key: 'nameCheck' });
      return 'failed';
    }
    if (!await confirm()) {
      return 'cancelled';
    }
    const outcome = await persist([createCustomToken(name)], [], 'add');
    if (outcome !== 'saved') {
      return outcome;
    }
    if (await confirm()) {
      setSelectedName(name);
    }
    return 'added';
  };

  const updateSelected = async (data: TokenData) => {
    if (loading || !selected) {
      return;
    }
    const updated = applyTokenData(selected, data);
    if (!updated) {
      setError({ key: 'propertyText' });
      return;
    }
    if (updated !== selected) {
      await persist([updated], [], { original: selected });
    }
  };

  const removeSelected = async () => {
    if (loading || !selected) {
      return;
    }
    await persist([], [selected.name.value], { original: selected });
  };

  return {
    loading,
    saving: pendingWrites > 0,
    error,
    tokens,
    selected,
    select: setSelectedName,
    addToken,
    updateSelected,
    removeSelected,
    exportXml: () => writeCockatriceXml({ sets: [CUSTOM_TOKEN_SET], cards: tokens.map(tokenForExport) }),
  };
}
