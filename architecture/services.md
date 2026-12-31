# Browser storage and external services

Opening a server deck can contact several services. Servatrice supplies the deck. Webatrice can look up the cards and prices on Scryfall automatically, even if you never export the list. Commander Spellbook receives card names and quantities only when you allow bracket lookups.

## What survives a reload

| Where | What Webatrice keeps there |
|---|---|
| [Redux](../.github/instructions/webatrice-store.instructions.md) and component memory | Live session, rooms, games and interface state. Reloading starts a new client. A game draft held only in memory can be lost. |
| [IndexedDB through Dexie](../packages/webatrice/src/services/dexie/DexieSchemas/) | The browser's Webatrice database holds settings, saved hosts and remembered credentials, imported card sources and records, set preferences, local replays, Scryfall card and price caches and deck summaries. |
| [localStorage](../packages/webatrice/src/services/storage/) | Preferences, last route and room, public server list, sign-in art choice, [Home previews](../packages/webatrice/src/services/storage/homeSnapshot.ts) by host and username and [recent deck summaries](../packages/webatrice/src/services/storage/recentDecks.ts) by endpoint and owner. A recent entry can include a commander or banner card. It cannot restore the whole list. |
| [Service worker caches](../packages/webatrice/src/services/serviceWorker/worker.ts) | App files by build and a separate cache of up to 1,000 images from `cards.scryfall.io`. These can speed up later visits. Live play still needs Servatrice. |

[Startup](../packages/webatrice/src/boot.tsx) prepares the session and starts optional analytics without waiting for the configuration request. During [automatic sign-in](../packages/webatrice/src/BootSession.tsx), a saved Home preview can show old room counts while users, rooms and automatic joins settle. A failed connection or login clears the displayed preview. Only the live session establishes room membership.

In production, [registration](../packages/webatrice/src/services/serviceWorker/register.ts) runs after paint. Installation fetches the build's precache list. The app asks for each language file by a version made from its content, and the list holds the same URLs, so an older worker can't give a newer app an outdated translation. The worker does not take control of the first page immediately. On controlled pages, it tries the network first for documents, falls back to cached HTML and serves cached hashed assets and eligible images first. It refreshes cached [public files](../packages/webatrice/src/services/serviceWorker/policy.ts) in the background. Loading with `?sw-disable` requests removal of this app's worker and caches.

Separately, [route prefetching](../packages/webatrice/src/RoutePrefetch.tsx) schedules JavaScript imports during idle time after connection. [Decks](../packages/webatrice/src/features/decks/Decks.tsx) and [Recent decks](../packages/webatrice/src/features/server/components/RecentDecks.tsx) have a separate editor preload. Importing a route can execute code even when the worker already has the file.

## Finding and using a server

- **Directory.** Opening the [server picker](../packages/webatrice/src/feature-widgets/known-hosts/KnownHosts.tsx) can fetch `cockatrice.github.io/public-servers.json`. The request needs no account details. [Discovery](../packages/webatrice/src/services/PublicServersService.ts) skips malformed entries. On failure or a ten-second timeout, it returns a stale saved list if available. Otherwise the picker offers a retry. Players can also add a host manually.
- **Connection check.** The [host selector](../packages/webatrice/src/feature-widgets/known-hosts/useKnownHostsComponent.ts) can automatically test the selected server before sign-in. The [probe](../packages/sockatrice/src/commands/authentication/testConnection.ts) takes only host and port. A failed status can be refreshed.
- **Server announcement.** Home shows the server’s message as [filtered HTML](../packages/sockatrice/src/utils/sanitizeHtml.util.ts), which can include links and images from any site. The browser requests those images when the [announcement](../packages/webatrice/src/features/server/components/ServerAnnouncement.tsx) appears.
- **Account.** Manual sign-in or opt-in automatic sign-in sends the selected Servatrice server a username, client details and [login credentials](../packages/sockatrice/src/commands/session/login.ts) over WebSocket. Webatrice supports a challenge response and older salted hashes. A server advertising neither can receive the typed password directly. Saving a credential and signing in automatically are separate choices. A rejected login disconnects and reports the reason. [Registration and recovery](../packages/webatrice/src/features/login/useLogin.ts) also send the relevant form details, such as email, activation or reset token and new password, to that server.
- **Play and storage.** Successful login requests users and rooms. [Sockatrice commands](../packages/sockatrice/src/commands/) carry room and game IDs, chat, moves, deck selections and replay requests. See the [room trace](README.md) for timeouts and recovery. Editing can [automatically upload deck XML](../packages/webatrice/src/features/decks/hooks/useDeckAutosave.ts). If it exceeds the [65,535-byte limit](../README.md#saving-large-decks), export a local Cockatrice file to preserve the edits.

## Cards and artwork

| Trigger and choice | What leaves the browser | What happens on failure |
|---|---|---|
| [Sign-in art](../packages/webatrice/src/features/login/art/useLoginArt.ts), on by default and optional | Scryfall gets a card name from a fixed list for the displayed crop and can get another for the next visit. | The page hides failed art and clears the matching saved choice. |
| [Card database actions](../packages/webatrice/src/feature-widgets/card-import/useCardDatabaseOverview.ts) | [Update requests](../packages/webatrice/src/feature-widgets/card-import/CardUpdateService.ts) fetch fixed URLs for Cockatrice token XML or the spoiler season flag and XML on GitHub. The MTGJSON version check fetches only metadata. Custom files are parsed locally. | The panel reports update errors. A 404 on the season flag specifically means the season ended and removes any existing spoiler source. |
| Displaying or preloading [card images](../packages/webatrice/src/services/cardDatabase/cardImageUrls.ts) | A printing can provide its own URL. Editable [templates](../packages/webatrice/src/services/cardDatabase/pictureUrlTemplates.ts) default to Scryfall and Gatherer and can include card name, ID, face and language. Scryfall also serves [backs and symbols](../packages/webatrice/src/services/scryfall/imageUrls.ts). | The resolver includes a final Scryfall name lookup. [CardImage](../packages/webatrice/src/components/CardImage/CardImage.tsx) shows a placeholder when an image fails. |
| Choosing **Show art from Scryfall** in the [game lobby](../packages/webatrice/src/features/game/GameLobby.tsx)'s deck picker, off by default and remembered only for the [signed-in session](../packages/webatrice/src/features/game/hooks/useLobbyDeckArt.ts) | Scryfall gets the banner card, or else the commander, of the decks in or near view, by name or printing ID. The [URLs](../packages/webatrice/src/services/decks/deckArt.ts) are the ones the Decks page uses, and hold no deck name, list or account details. | The deck keeps its name on a placeholder and can still be picked. |
| Typing a [search](../packages/webatrice/src/features/decks/search.ts), looking up a card or opening and editing a [deck](../packages/webatrice/src/features/decks/DeckEditor.tsx) | Scryfall receives search terms or printing details. [Card lookups](../packages/webatrice/src/services/cards/catalog/lookup.ts) and [automatic pricing](../packages/webatrice/src/features/decks/pricing.ts) can POST [batches of up to 75 identifiers](../packages/webatrice/src/services/scryfall/client.ts), including names, IDs or set and collector number. | Search can return no suggestions or an error. Lookups use local or cached data first. A card without an answer is marked as [not checked](../packages/webatrice/src/services/cards/catalog/types.ts) in deck imports, apart from cards Scryfall doesn't know, and [printings](../packages/webatrice/src/features/decks/hooks/useCardPrintings.ts) from earlier pages or the local database stay usable with a warning. Both offer a retry. Prices can be incomplete. |

### Commander bracket estimates

The [bracket panel](../packages/webatrice/src/features/decks/components/breakdown/BracketSection.tsx) first reuses a matching complete assessment. By default it asks before new lookups. Players can allow estimates on request or choose automatic checks. This [choice](../packages/webatrice/src/features/decks/bracketConsent.ts) applies only to bracket analysis.

[Analysis](../packages/webatrice/src/features/decks/bracketSources.ts) queries Scryfall for Game Changers and can send [names from every zone](../packages/webatrice/src/features/decks/bracket.ts) for Oracle text. It posts main-deck names and quantities to Commander Spellbook's `find-my-combos` endpoint, separating commanders and excluding the sideboard. Timeouts, missing data or malformed results can produce a partial estimate with a retry option. [Only complete assessments](../packages/webatrice/src/features/decks/hooks/useBracketAssessment.ts) are saved for reuse.

## Deck links and exports

Pasting a [deck link](../packages/webatrice/src/features/decks/components/DeckLinkHandoff.tsx) parses it locally. Unsupported URLs show an alert. Following a recognised link opens an Archidekt or Moxfield page, or a Deckstats or TappedOut text export, using the deck ID or path. The player copies the list back into Webatrice. The app makes no direct API import from these sites.

Choosing an [online service](../packages/webatrice/src/features/decks/components/editor/DeckOnlineServices.tsx) or the [buy button](../packages/webatrice/src/features/decks/components/editor/DeckBuyButton.tsx) sends deck data to the destination. Printing uses a local document.

| Destination | Browser action |
|---|---|
| [decklist.org or decklist.xyz](../packages/webatrice/src/features/decks/deckServices.ts) | Open a URL containing main and sideboard quantities, names and available printing details. |
| [TCGplayer](../packages/webatrice/src/features/decks/pricing.ts) | Open a mass-entry URL with quantities, names and available set and collector numbers. |
| [Deckstats or TappedOut](../packages/webatrice/src/features/decks/deckServices.ts) | Submit a form by POST with the deck title and recognised main and sideboard cards. |

URL exports can leave the list in browser history. [Webatrice opens a new tab](../packages/webatrice/src/features/decks/browserHandoff.ts) and does not verify that the destination accepted the list. If the tab is blocked or the site fails, a local file export remains available.

## Reporting a bug

**Report a bug** in the user menu, on the sign-in page and on error screens opens a GitHub form in a new tab. Opening the [link](../packages/webatrice/src/utils/bugReport.ts) sends GitHub the client version, browser user agent and page in the URL. The page is a route pattern, such as `/player/:name`, so it leaves out the player’s name. Nothing is posted until the player submits the form with a GitHub account. Reports are public.

## Optional analytics

The [host operator](../README.md#analytics-on-custom-hosts) controls Google Analytics. It ships disabled. On startup [Webatrice](../packages/webatrice/src/services/analytics.ts) requests a fresh `env.json?sw-disable` from its own host. A valid `RR_GA_KEY` allows it to load Google's tag with the measurement ID. The one custom event, [deck_opened](../packages/webatrice/src/features/decks/hooks/useDeckEditor.ts), carries the deck format. Missing or invalid configuration drops events. Analytics failures do not block play.
