import type { Page, Route } from '@playwright/test';

// Not a global declaration: app code shares this type check and must not see it.
export type LayoutWindow = typeof window & {
  layoutHarness: {
    openChats: (open: number, minimised?: number) => void;
    closeChats: () => void;
    say: (message: string) => void;
    privateMessage: (from: string, message: string) => void;
    notice: (title: string, message: string) => void;
    /** Player 2 shows us their hand. */
    reveal: () => void;
    /** The server's answer to viewing the top of our library. */
    showTopCards: (...names: string[]) => void;
    /** Answers a registration by asking for the token from the activation email. */
    awaitActivation: () => void;
    startGame: () => void;
    resync: (variant?: 'revealed' | 'hidden' | 'largeHand') => void;
    setTurn: (playerId: number, phase: number) => void;
    /** Turns one of our cards over. The name stays in the store, as it does from a server. */
    flipCard: (cardId: number, faceDown: boolean, zone?: string) => void;
    /** Puts one of our cards in our graveyard. */
    discard: (zone: string, cardId: number) => void;
    gameCommands: string[];
    /** The same commands with what they carried. */
    gameCalls: [name: string, ...args: unknown[]][];
    /** Plays the server accepting the last deck choice or ready change. */
    acceptLastCommand: () => void;
  };
};

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const escapeXml = (text: string) => text.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);

function cardSvg(name: string): string {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="488" height="680" viewBox="0 0 488 680">'
    + '<rect width="488" height="680" rx="24" fill="#3b3b4f"/>'
    + '<rect x="20" y="20" width="448" height="640" rx="12" fill="none" stroke="#8a8aa3" stroke-width="4"/>'
    + `<text x="40" y="84" font-size="40" font-family="sans-serif" fill="#ffffff">${escapeXml(name)}</text>`
    + '</svg>';
}

async function stubExternal(route: Route): Promise<void> {
  const url = new URL(route.request().url());
  const isImage = url.searchParams.get('format') === 'image' || url.hostname.endsWith('scryfall.io');
  if (isImage) {
    await route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      headers: { 'access-control-allow-origin': '*' },
      body: cardSvg(url.searchParams.get('exact') ?? 'Card'),
    });
    return;
  }
  await route.abort();
}

export interface HarnessOptions {
  players?: number;
  busyStack?: boolean;
  as?: 'player' | 'spectator';
  route?: 'game' | 'home' | 'dashboard' | 'room' | 'deck' | 'people' | 'replays' | 'decks';
  lobby?: boolean;
  /** Opens this page instead of the route's own, on the same sample data. */
  path?: string;
  /** The server answers what an account or a staff member asks of it. */
  user?: 'registered' | 'admin' | 'signedOut';
  /** Puts a deck named Bolts and a folder named Modern in the server's storage. */
  storedDecks?: boolean;
  /** Opens a deck stored on the server whose saves end this way. */
  deckSave?: 'failed' | 'tooLarge';
  previewMode?: 'image' | 'text' | 'both';
}

export async function openHarness(page: Page, options: HarnessOptions = {}): Promise<void> {
  const {
    players = 4, as = 'player', route = 'game', lobby = false, path, user, storedDecks, deckSave, previewMode = 'image',
  } = options;
  await page.route((url) => !LOCAL_HOSTS.has(url.hostname), stubExternal);
  // The sign-in page tests its server as soon as it opens.
  await page.routeWebSocket((url) => !LOCAL_HOSTS.has(url.hostname), (socket) => socket.close());
  await page.addInitScript((mode) => {
    window.localStorage.setItem('webatrice.cardPreviewMode', mode);
  }, previewMode);
  const query = new URLSearchParams({
    players: String(players), as, route,
    ...(options.busyStack && { busyStack: '1' }),
    ...(lobby && { lobby: '1' }), ...(path && { path }), ...(user && { user }),
    ...(storedDecks && { storedDecks: '1' }), ...(deckSave && { deckSave }),
  });
  await page.goto(`/layout-tests/harness.html?${query}`);
  if (route === 'game' && !lobby && !path) {
    await page.locator('[data-battlefield-owner]').first().waitFor({ timeout: 90_000 });
  } else {
    await page.locator('#root nav, #root main').first().waitFor({ timeout: 90_000 });
  }
  await settle(page);
}

export async function settle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
  await page.waitForTimeout(250);
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
}

export async function openChats(page: Page, open: number, minimised = 0): Promise<void> {
  await page.evaluate(([o, m]) => (window as LayoutWindow).layoutHarness.openChats(o, m), [open, minimised] as const);
  await settle(page);
}

export async function closeChats(page: Page): Promise<void> {
  await page.evaluate(() => (window as LayoutWindow).layoutHarness.closeChats());
  await settle(page);
}

export async function gameCommands(page: Page): Promise<string[]> {
  return page.evaluate(() => [...(window as LayoutWindow).layoutHarness.gameCommands]);
}

export async function acceptLastCommand(page: Page): Promise<[name: string, ...args: unknown[]]> {
  return page.evaluate(() => {
    const { layoutHarness } = window as LayoutWindow;
    layoutHarness.acceptLastCommand();
    return layoutHarness.gameCalls.at(-1)!;
  });
}

export async function startGame(page: Page): Promise<void> {
  await page.evaluate(() => (window as LayoutWindow).layoutHarness.startGame());
  await page.locator('[data-battlefield-owner]').first().waitFor();
}

export async function showCardInPreview(page: Page): Promise<void> {
  const card = page.locator('[data-battlefield-owner] [data-card]').first();
  await card.hover();
  await page.waitForTimeout(150);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(600);
  await settle(page);
}

/** Answers card lookups after the harness's own stub, so call it once the harness is open. */
export async function answerCards(page: Page, details: (name: string) => object) {
  const card = (name: string) => ({ id: name, name, type_line: 'Sorcery', ...details(name) });
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST',
    'access-control-allow-headers': 'content-type',
  };
  await page.route('https://api.scryfall.com/cards/**', (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('format') === 'image') {
      return route.fallback();
    }
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers });
    }
    const json = url.pathname.endsWith('/collection')
      ? { data: route.request().postDataJSON().identifiers.map(({ name }: { name: string }) => card(name)) }
      : card(url.searchParams.get('exact') ?? url.pathname.split('/').at(-1)!);
    return route.fulfill({ json, headers });
  });
}
