import { expect, type Locator, type Page } from '@playwright/test';

// Page object for pre-game deck selection: `GameLobby`, the full-page view
// (data-testid="game-lobby") Game.tsx renders whenever the game exists but
// hasn't started, including after a started game reverts to its lobby. It
// follows desktop's DeckViewContainer states:
//   • deck-select: a hidden `<input type="file" accept=".cod,...">` behind the
//     "Choose .cod file" button. Selecting a file dispatches
//     `deckSelect(gameId, { deck: xml })` directly.
//   • deck-loaded (after the server returns the deck): the deck view plus
//     "Unload deck", "Ready to start" (toggle, aria-pressed),
//     "Sideboard locked"/"Sideboard unlocked" (toggle) and, for the host,
//     "Force start".
//   • a "Leave game" button in both states.

export class DeckSelectPage {
  constructor(private readonly page: Page) {}

  get lobby(): Locator {
    return this.page.getByTestId('game-lobby');
  }

  get lobbyReadyButton(): Locator {
    return this.lobby.getByRole('button', { name: /^ready to start$/i });
  }

  get deckView(): Locator {
    return this.page.getByTestId('lobby-deck-view');
  }

  async openLobbyGameInfo(): Promise<Locator> {
    await this.lobby.getByRole('button', { name: /^game info$/i }).click();
    const dialog = this.page.getByRole('dialog').filter({ hasText: /who can join/i });
    await expect(dialog).toBeVisible();
    return dialog;
  }

  async waitForOpen(): Promise<void> {
    await expect(this.lobby).toBeVisible({ timeout: 30_000 });
  }

  async loadDeckFile(filePath: string): Promise<void> {
    await this.lobby.locator('input[type="file"][accept*=".cod"]').setInputFiles(filePath);
  }

  // The lobby submits a picked file itself; this waits for the server to accept it.
  async waitForDeck(): Promise<void> {
    await expect(this.lobbyReadyButton).toBeEnabled({ timeout: 15_000 });
  }

  async setReady(): Promise<void> {
    const unpressed = this.lobby.getByRole('button', { name: /^ready to start$/i, pressed: false });
    await expect(unpressed).toBeEnabled({ timeout: 15_000 });
    await unpressed.click();
    await expect(unpressed).toHaveCount(0, { timeout: 30_000 });
  }

  async unlockSideboard(): Promise<void> {
    const locked = this.lobby.getByRole('button', { name: /^sideboard locked$/i });
    await expect(locked).toBeEnabled({ timeout: 15_000 });
    await locked.click();
    await expect(this.lobby.getByRole('button', { name: /^sideboard unlocked$/i })).toBeVisible({ timeout: 15_000 });
  }

  async moveDeckCard(cardName: string, from: 'main' | 'side'): Promise<void> {
    const to = from === 'main' ? 'side' : 'main';
    const row = this.page.getByTestId(`lobby-deck-${from}`).getByRole('button', { name: new RegExp(cardName, 'i') });
    await expect(row).toBeEnabled({ timeout: 15_000 });
    await row.click();
    await expect(this.page.getByTestId(`lobby-deck-${to}`).getByText(cardName, { exact: true })).toBeVisible();
  }

  async forceStart(): Promise<void> {
    await this.lobby.getByRole('button', { name: /^force start$/i }).click();
    const confirm = this.page.getByRole('dialog').filter({ hasText: /force start/i });
    await confirm.getByRole('button', { name: /^yes$/i }).click();
  }

  // Leaves directly, without a confirmation.
  async leaveGame(): Promise<void> {
    const leave = this.lobby.getByRole('button', { name: /^leave game$/i });
    await expect(leave).toBeEnabled({ timeout: 10_000 });
    await leave.click();
  }
}
