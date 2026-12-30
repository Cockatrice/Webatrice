import { act, renderHook, waitFor } from '@testing-library/react';

import { cockatriceXmlParser, type Token } from '@app/services';

const hoisted = vi.hoisted(() => ({
  getCustomTokens: vi.fn(),
  saveCustomTokens: vi.fn(),
  isNameTaken: vi.fn(),
}));

vi.mock('@app/services', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/services')>()),
  cardDatabaseService: hoisted,
}));

import { createCustomToken } from './customTokens';
import { useEditTokens } from './useEditTokens';

async function renderLoaded(tokens: Token[] = [createCustomToken('Spirit')]) {
  hoisted.getCustomTokens.mockResolvedValue(tokens);
  let stored = tokens;
  hoisted.saveCustomTokens.mockImplementation(async (changed, removed) => {
    stored = [
      ...stored.filter(token => !removed.includes(token.name.value) && !changed.some(item => item.name.value === token.name.value)),
      ...changed,
    ];
    return stored;
  });
  hoisted.isNameTaken.mockResolvedValue(false);
  const hook = renderHook(() => useEditTokens());
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

describe('useEditTokens', () => {
  it('adds a token, persists it and selects it', async () => {
    const { result } = await renderLoaded();

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.addToken(' Angel ');
    });

    expect(outcome).toBe('added');
    expect(result.current.tokens.map((t) => t.name.value)).toEqual(['Angel', 'Spirit']);
    expect(result.current.selected?.name.value).toBe('Angel');
    expect(hoisted.saveCustomTokens).toHaveBeenCalledWith([createCustomToken('Angel')], [], 'add');
  });

  it('refuses names used by another card, token or custom token', async () => {
    const { result } = await renderLoaded();

    await act(async () => {
      expect(await result.current.addToken('spirit')).toBe('conflict');
    });
    hoisted.isNameTaken.mockResolvedValue(true);
    await act(async () => {
      expect(await result.current.addToken('Lightning Bolt')).toBe('conflict');
    });
    expect(hoisted.saveCustomTokens).not.toHaveBeenCalled();
  });

  it('updates and removes the selected token', async () => {
    const { result } = await renderLoaded([createCustomToken('Spirit'), createCustomToken('Zombie')]);
    act(() => result.current.select('Zombie'));

    await act(async () => {
      await result.current.updateSelected({ color: 'b', pt: '2/2', annotation: 'Decayed' });
    });
    expect(result.current.selected?.prop?.value.pt).toEqual({ value: '2/2' });
    expect(hoisted.saveCustomTokens).toHaveBeenLastCalledWith([result.current.selected], [], { original: createCustomToken('Zombie') });

    const edited = result.current.selected;
    await act(async () => {
      await result.current.removeSelected();
    });
    expect(result.current.tokens.map((t) => t.name.value)).toEqual(['Spirit']);
    expect(hoisted.saveCustomTokens).toHaveBeenLastCalledWith([], ['Zombie'], { original: edited });
    expect(result.current.selected).toBeNull();
  });

  it('stays busy until the last overlapping token write settles, even if it fails', async () => {
    const { result } = await renderLoaded();
    act(() => result.current.select('Spirit'));
    const removal = Promise.withResolvers<Token[]>();
    hoisted.saveCustomTokens.mockImplementationOnce(async changed => changed).mockReturnValueOnce(removal.promise);

    let removing: Promise<void>;
    await act(async () => {
      const saving = result.current.updateSelected({ color: 'w', pt: '2/3', annotation: '' });
      removing = result.current.removeSelected();
      await saving;
    });
    expect(result.current.saving).toBe(true);
    await act(async () => {
      removal.reject(new Error('quota'));
      await removing;
    });
    expect(result.current.saving).toBe(false);
    expect(result.current.exportXml()).toContain('<pt>2/3</pt>');
  });

  it('keeps the selection and reports a failed removal', async () => {
    const { result } = await renderLoaded();
    act(() => result.current.select('Spirit'));
    hoisted.saveCustomTokens.mockRejectedValueOnce(new Error('quota'));

    await act(() => result.current.removeSelected());

    expect(result.current.selected).toEqual(createCustomToken('Spirit'));
    expect(result.current.error).toEqual({ key: 'save', detail: 'quota' });
  });

  it('does not mutate tokens while the source is loading', async () => {
    hoisted.getCustomTokens.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useEditTokens());
    expect(result.current.loading).toBe(true);
    await act(async () => {
      await expect(result.current.addToken('Angel')).rejects.toThrow('loading');
    });
    expect(hoisted.saveCustomTokens).not.toHaveBeenCalled();
  });

  it('exports the tokens as Cockatrice XML', async () => {
    const { result } = await renderLoaded();
    expect(result.current.exportXml()).toContain('<name>Spirit</name>');
  });

  it('exports edited and untouched v3 tokens in v4 field order', async () => {
    const source = `<cockatrice_carddatabase version="3"><cards>
      <card><name>Spirit</name><set num="3">TK</set><type>Token</type><pt>1/1</pt>
        <tablerow>2</tablerow><text>Flying</text><cipt>1</cipt><token>1</token><related count="2">Wisp</related></card>
      <card><name>Wisp</name><set>TK</set><type>Token</type><tablerow>1</tablerow>
        <upsidedown>1</upsidedown><token>1</token><reverse-related>Spirit</reverse-related></card>
    </cards></cockatrice_carddatabase>`;
    const { result } = await renderLoaded(cockatriceXmlParser.parseSource(source).tokens);
    act(() => result.current.select('Spirit'));
    await act(() => result.current.updateSelected({ color: 'c', pt: '2/2', annotation: 'Flying' }));

    const xml = result.current.exportXml();
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    expect(Array.from(doc.querySelectorAll('card'), card => Array.from(card.children, node => node.tagName))).toEqual([
      ['name', 'text', 'prop', 'set', 'related', 'token', 'tablerow', 'cipt'],
      ['name', 'prop', 'set', 'reverse-related', 'token', 'tablerow', 'upsidedown'],
    ]);
    const expected = cockatriceXmlParser.parseSource(source.replace('1/1', '2/2')).tokens;
    expect(cockatriceXmlParser.parseSource(xml).tokens).toEqual(expected);
  });

  it('retains explicit markers, localizations, relation order and extensions on export', async () => {
    const { tokens } = cockatriceXmlParser.parseSource(`<cockatrice_tokens>
      <card><name>Spirit</name><localizations><localization lang="fr"><name>Esprit</name></localization></localizations>
        <set>TK</set><reverse-related>Wisp</reverse-related><related>Ghost</related>
        <token origin="custom">1</token><landscapeOrientation>1</landscapeOrientation><extra label="kept"/></card>
    </cockatrice_tokens>`);
    const { result } = await renderLoaded(tokens);
    const xml = result.current.exportXml();
    expect(cockatriceXmlParser.parseSource(xml).tokens).toEqual(tokens);
    expect(xml.indexOf('<localizations>')).toBeLessThan(xml.indexOf('<set>TK</set>'));
    expect(xml.indexOf('<reverse-related>')).toBeLessThan(xml.indexOf('<related>'));
  });

  it('keeps the old list and reports when saving fails', async () => {
    const { result } = await renderLoaded();
    hoisted.saveCustomTokens.mockRejectedValue(new Error('quota'));

    await act(async () => {
      await result.current.addToken('Angel').catch(() => undefined);
    });
    expect(result.current.tokens.map((t) => t.name.value)).toEqual(['Spirit']);
    expect(result.current.error).toEqual({ key: 'save', detail: 'quota' });
  });
});
