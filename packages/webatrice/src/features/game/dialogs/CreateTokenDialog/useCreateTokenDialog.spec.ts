import { act, renderHook, waitFor } from '@testing-library/react';

import { TokenDTO, cockatriceXmlParser, type Token } from '@app/services';

import { CREATE_TOKEN_DEFAULT_COLOR, type UseCreateTokenDialogArgs, useCreateTokenDialog } from './useCreateTokenDialog';

const hoisted = vi.hoisted(() => ({
  toArray: vi.fn<() => Promise<TokenDTO[]>>(() => Promise.resolve([])),
  annotateTokens: false,
  overrides: {} as Record<string, string>,
}));

vi.mock('@app/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/hooks')>()),
  useCardOverride: (name: string) => ({ pinnedPrintingId: hoisted.overrides[name] }),
  usePreference: (key: string) => (key === 'annotateTokens' ? hoisted.annotateTokens : undefined),
}));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

vi.mock('@app/services', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/services')>()),
  dexieService: { tokens: { toArray: hoisted.toArray } },
}));

const tokenDTO = (token: Token): TokenDTO => Object.assign(new TokenDTO(), token);

function renderOpenDialog(options: Omit<UseCreateTokenDialogArgs, 'isOpen'>) {
  return act(async () => renderHook(() => useCreateTokenDialog({ ...options, isOpen: true })));
}

describe('useCreateTokenDialog', () => {
  beforeEach(() => {
    hoisted.toArray.mockReset();
    hoisted.toArray.mockResolvedValue([]);
    hoisted.annotateTokens = false;
    hoisted.overrides = {};
  });

  it.each(['valid-pin', 'stale-pin'])('sends the exact %s for manual and predefined tokens', async (providerId) => {
    hoisted.overrides = { Soldier: providerId };
    const onSubmit = vi.fn();
    const { result } = await renderOpenDialog({ onSubmit });
    act(() => result.current.handleNameChange('Soldier'));
    act(() => result.current.handleSubmit());
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Soldier', providerId }));

    const soldier = tokenDTO({ name: { value: 'Soldier' }, set: [{ value: 'SET', uuid: 'other' }] });
    act(() => result.current.selectPredefinedToken(soldier));
    act(() => result.current.handleSubmit());
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Soldier', providerId }));
  });

  it('sends no provider id without an exact-name pin', async () => {
    hoisted.overrides = { Soldier: 'pin' };
    const onSubmit = vi.fn();
    const initial = {
      name: 'soldier', color: 'w', pt: '1/1', annotation: '', destroyOnZoneChange: true, faceDown: false, providerId: 'old',
    };
    const { result } = await renderOpenDialog({ initial, onSubmit });
    act(() => result.current.handleSubmit());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ providerId: '' }));
  });

  it('seeds default fields and color when the dialog opens', async () => {
    const { result } = await renderOpenDialog({ onSubmit: vi.fn() });

    expect(result.current.name).toBe('');
    expect(result.current.color).toBe(CREATE_TOKEN_DEFAULT_COLOR);
    expect(result.current.destroyOnZoneChange).toBe(true);
    expect(result.current.faceDown).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.scope).toBe('all');
  });

  it('opens on the given token but derives its provider only from the current pin', async () => {
    const onSubmit = vi.fn();
    const initial = {
      name: 'Soldier', color: 'w', pt: '1/1', annotation: 'x', destroyOnZoneChange: false, faceDown: false, providerId: 'abc',
    };
    const { result } = await renderOpenDialog({ onSubmit, initial });

    expect(result.current).toMatchObject({ name: 'Soldier', pt: '1/1', annotation: 'x', destroyOnZoneChange: false });
    act(() => result.current.handleSubmit());
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ providerId: '' }));

    act(() => result.current.handleNameChange('Knight'));
    act(() => result.current.handleSubmit());
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ providerId: '' }));
  });

  it('resets the form fields when the dialog is reopened', async () => {
    const { result, rerender } = renderHook(
      ({ isOpen }) => useCreateTokenDialog({ isOpen, onSubmit: vi.fn() }),
      { initialProps: { isOpen: true } },
    );

    act(() => result.current.handleNameChange('temp'));
    expect(result.current.name).toBe('temp');

    rerender({ isOpen: false });
    await act(async () => rerender({ isOpen: true }));

    expect(result.current.name).toBe('');
  });

  it('starts the chooser in deck scope when predefinedTokenNames are supplied', async () => {
    const { result } = await renderOpenDialog({ onSubmit: vi.fn(), predefinedTokenNames: ['Soldier'] });

    expect(result.current.scope).toBe('deck');
  });

  it('rejects submission when the name is blank and surfaces an error', async () => {
    const onSubmit = vi.fn();
    const { result } = await renderOpenDialog({ onSubmit });

    act(() => result.current.handleSubmit());

    expect(onSubmit).not.toHaveBeenCalled();
    expect(result.current.error).toBe('CreateTokenDialog.validation.nameRequired');
  });

  it('invokes onSubmit with trimmed payload fields on a valid submit', async () => {
    const onSubmit = vi.fn();
    const { result } = await renderOpenDialog({ onSubmit });

    act(() => result.current.handleNameChange('  Goblin  '));
    act(() => result.current.setColor('r'));
    act(() => result.current.setPT(' 1/1 '));
    act(() => result.current.setAnnotation(' note '));
    act(() => result.current.setFaceDown(true));
    act(() => result.current.handleSubmit());

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Goblin',
      color: 'r',
      pt: '1/1',
      annotation: 'note',
      destroyOnZoneChange: true,
      faceDown: true,
      providerId: '',
    });
  });

  it('loads available tokens from dexieService once when opened and filters by search', async () => {
    hoisted.toArray.mockResolvedValueOnce([
      tokenDTO({ name: { value: 'Soldier' } }),
      tokenDTO({ name: { value: 'Zombie' } }),
    ]);

    const { result } = renderHook(() => useCreateTokenDialog({ isOpen: true, onSubmit: vi.fn() }));

    await waitFor(() => {
      expect(result.current.availableTokens).toHaveLength(2);
    });

    act(() => result.current.setSearch('zom'));
    expect(result.current.filteredTokens.map((t) => t.name?.value)).toEqual(['Zombie']);
  });

  describe('picking a token from the database', () => {
    const treasure = tokenDTO({
      name: { value: 'Treasure' },
      text: { value: 'Sacrifice this artifact: Add one mana of any color.' },
      prop: { value: { pt: { value: '' } } },
    });

    it('fills in its rules text as the annotation with "Annotate card text on tokens" on', async () => {
      hoisted.annotateTokens = true;
      const { result } = await renderOpenDialog({ onSubmit: vi.fn() });
      act(() => result.current.selectPredefinedToken(treasure));
      expect(result.current.annotation).toBe('Sacrifice this artifact: Add one mana of any color.');
    });

    it('ignores nested XML while preserving the spaces and limits of valid fields', async () => {
      hoisted.annotateTokens = true;
      const long = ' ' + 'x'.repeat(260);
      const { tokens } = cockatriceXmlParser.parseSource(`
        <cockatrice_tokens>
          <card><name>First</name><text><b>Rules</b></text><prop><colors>WU</colors><pt>${long}</pt></prop></card>
          <card><name>Second</name><text>${long}</text><prop><colors><b>W</b></colors><pt><b>2/2</b></pt></prop></card>
        </cockatrice_tokens>
      `);
      const { result } = await renderOpenDialog({ onSubmit: vi.fn() });
      act(() => result.current.selectPredefinedToken(tokenDTO(tokens[0])));
      expect(result.current).toMatchObject({ name: 'First', color: 'm', pt: long.slice(0, 255), annotation: '' });
      act(() => result.current.selectPredefinedToken(tokenDTO(tokens[1])));
      expect(result.current).toMatchObject({ name: 'Second', color: '', pt: '', annotation: long.slice(0, 255) });
    });

    it('leaves the annotation alone with the option off, as desktop does', async () => {
      const { result } = await renderOpenDialog({ onSubmit: vi.fn() });
      act(() => result.current.setAnnotation('mine'));
      act(() => result.current.selectPredefinedToken(treasure));
      expect(result.current.annotation).toBe('mine');
    });

    it.each(['M', 'm', 'WU'])('recognizes the literal %s color code as multicolor', async (colorCode) => {
      const token = tokenDTO({
        ...treasure,
        prop: { value: { colors: { value: colorCode }, pt: { value: '' } } },
      });
      const { result } = await renderOpenDialog({ onSubmit: vi.fn() });

      act(() => result.current.selectPredefinedToken(token));

      expect(result.current.color).toBe('m');
    });
  });
});
