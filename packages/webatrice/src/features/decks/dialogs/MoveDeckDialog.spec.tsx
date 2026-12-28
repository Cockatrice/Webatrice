import { fireEvent, render, screen } from '@testing-library/react';

import { MoveDeckDialog } from './MoveDeckDialog';

const deck = { id: 3, name: 'Burn', path: 'Modern', creationTime: 0, visibility: 'private' as const };
const moveTarget = (path: string) => path === 'Cube' || path === 'Cube/Old' ? 'public' as const : 'private' as const;

describe('MoveDeckDialog', () => {
  it('offers every folder except the current one and moves to the chosen one', () => {
    const props = { onCancel: vi.fn(), onMove: vi.fn() };
    render(<MoveDeckDialog deck={deck} folderPaths={['', 'Cube', 'Modern', 'Modern/Old']} moveTarget={() => 'private'} {...props} />);

    const select = screen.getByRole('combobox', { name: 'MoveDeck.target' }) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(['DeckFolders.root', 'Cube', 'Modern/Old']);

    fireEvent.change(select, { target: { value: 'Modern/Old' } });
    fireEvent.click(screen.getByRole('button', { name: /MoveDeck.move/ }));
    expect(props.onMove).toHaveBeenCalledWith('Modern/Old');
  });

  it('cannot move when there is no other folder', () => {
    const props = { deck: { ...deck, path: '' }, folderPaths: [''], moveTarget };
    render(<MoveDeckDialog {...props} onCancel={vi.fn()} onMove={vi.fn()} />);
    expect(screen.getByRole('button', { name: /MoveDeck.move/ })).toBeDisabled();
  });

  it('explains why a private deck cannot move into a public folder or its children', () => {
    const props = { deck: { ...deck, path: '' }, folderPaths: ['', 'Cube', 'Cube/Old'], moveTarget };
    render(<MoveDeckDialog {...props} onCancel={vi.fn()} onMove={vi.fn()} />);
    expect(screen.getByText('MoveDeck.privateOnly')).toBeVisible();
    expect(screen.getByRole('combobox')).toBeDisabled();
    expect(screen.getByRole('button', { name: /MoveDeck.move/ })).toBeDisabled();
  });

  it('requires a new choice if the selected folder becomes public', () => {
    const props = { deck, folderPaths: ['', 'Cube', 'Cube/Old'], onCancel: vi.fn(), onMove: vi.fn() };
    const { rerender } = render(<MoveDeckDialog {...props} moveTarget={() => 'private'} />);
    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'Cube/Old' } });
    rerender(<MoveDeckDialog {...props} moveTarget={moveTarget} />);
    expect(select).toHaveDisplayValue('MoveDeck.chooseFolder');
    const move = screen.getByRole('button', { name: /MoveDeck.move/ });
    expect(move).toBeDisabled();
    fireEvent.submit(move.closest('form')!);
    expect(props.onMove).not.toHaveBeenCalled();
    fireEvent.change(select, { target: { value: '' } });
    fireEvent.click(move);
    expect(props.onMove).toHaveBeenCalledWith('');
  });

  it('requires a new choice before an inherited deck can stay public instead of becoming private', () => {
    const props = {
      deck: { ...deck, visibility: 'inherited' as const }, folderPaths: ['', 'Cube', 'Cube/Old'],
      onCancel: vi.fn(), onMove: vi.fn(),
    };
    const { rerender } = render(<MoveDeckDialog {...props} moveTarget={() => 'private'} />);
    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'Cube/Old' } });
    expect(screen.getByText('MoveDeck.becomesPrivate')).toBeVisible();
    rerender(<MoveDeckDialog {...props} moveTarget={moveTarget} />);
    expect(select).toHaveDisplayValue('MoveDeck.chooseFolder');
    const submit = screen.getByRole('button', { name: 'MoveDeck.move' });
    expect(submit).toBeDisabled();
    fireEvent.submit(submit.closest('form')!);
    expect(props.onMove).not.toHaveBeenCalled();
    fireEvent.change(select, { target: { value: 'Cube/Old' } });
    expect(screen.getByText('MoveDeck.staysPublic')).toBeVisible();
    fireEvent.click(submit);
    expect(props.onMove).toHaveBeenCalledExactlyOnceWith('Cube/Old');
  });

  it('explains when a deck will lose its inherited visibility', () => {
    const props = { deck: { ...deck, visibility: 'inherited' as const }, folderPaths: ['', 'Cube'], moveTarget };
    render(<MoveDeckDialog {...props} onCancel={vi.fn()} onMove={vi.fn()} />);
    expect(screen.getByText('MoveDeck.becomesPrivate')).toBeVisible();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Cube' } });
    expect(screen.queryByText('MoveDeck.becomesPrivate')).not.toBeInTheDocument();
  });
});
