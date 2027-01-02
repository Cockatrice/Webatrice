# @cockatrice/webatrice

## 5.5.1

### Patch Changes

- 3a4702f: Card info, its pop-out and the card zoom stop showing a card from a hand, the battlefield or the stack once it is turned face down, moves to another zone or leaves the game, and hovering or focusing a hidden card doesn't bring it back. If the card changes, they show what it is now. Related cards and Back go away with the card they came from.

  A card you open by itself is the exception. One opened from "View related cards", the stack in the turn bar or a reveal stays in Card info, even if the card it came from is hidden or leaves, until you preview another card.

- 2898eb6: Clicking a related card or Back in the card info pop-out no longer fails when the card was previewed from the keyboard. The card now stays in Card info and its pop-out while you are in another window, until you preview another one.

## 5.5.0

### Minor Changes

- 978a96b: You can now see deck art when choosing a deck in a game lobby. Tick "Show art from Scryfall" above your decks to switch from the list to pictures of each deck's banner card or commander. Your browser then asks Scryfall for those pictures. The choice is off by default and lasts until you sign out or disconnect. Long deck names now wrap in the list, so you can read all of them. A picture shows more of a long name when you point at it or reach it with the keyboard.
- d772ae8: Report a bug from the user menu, the sign-in screen or an error screen. The GitHub form opens with your version, browser and page filled in for you to check before sending. The user menu also links to the forms for suggesting ideas.
- 3634f21: Firefox 128 is now the oldest supported Firefox, up from 114. Chrome and Edge 111 and Safari 16.4 stay the same. The app's styles now use Tailwind CSS 4 and should look the same as before.

### Patch Changes

- d36f6ed: Pressing Tab quickly in Edit User no longer skips OK. When changing your avatar, Tab now moves on from Browse reliably. Failed sign-up, activation and password messages are now red and read out by screen readers. Buttons on the account, player and sign-in screens match the rest of Webatrice and have a clear outline when they have keyboard focus.
- 1fc45b3: Webatrice is now fully in Brazilian Portuguese, Dutch, French, German, Italian and Spanish. Where nobody has translated a text yet, it can show an AI translation. The language picker and Settings mark those languages "Includes AI translations", and a human translation always replaces an AI one. Country names that were still in English in those languages are now translated. Keyboard shortcut names now appear in your language where desktop Cockatrice has them. Texts that are still in English now follow English plurals in every language, so a Russian player sees "21 cards" and not "21 card". The side bar now shows the German "Wiederholungen" and "Einstellungen", the Spanish "Repeticiones", the Italian "Impostazioni" and the Portuguese "Configurações" in full.
- 193e928: Keyboard and screen reader players no longer lose their place when they concede, when a player whose battlefield they're on concedes or leaves, or when they close a message that was open as the game started. Focus moves to a battlefield, or to the lobby once the game ends.
- 4b8620f: Keyboard players now start on their own battlefield when a game begins or is opened from its tab. F6 and Shift+F6 move from there to the other controls. If you're typing in lobby chat when the game starts, you carry on typing the same message in game chat.
- 7c93578: The turn bar now names the current phase and groups the phase buttons. An outline and a pointer mark the active player. Pass turn is filled on your turn and outlined when you can pass on someone else's turn.
- 2aca382: When Scryfall can't be reached during a game, the board now waits a little longer after each failed try before asking again. Before, every board update asked for the same cards again, which used more and more memory in a long game. Card details still load once Scryfall answers.
- 64c2113: Notifications that arrive while the card database is open can now be read by a screen reader. After you answer the question about new sets, keyboard focus goes to a button you can use next. The last set in Manage sets no longer spills over the edge of the list. A card preview in chat no longer opens for a card name that has already scrolled out of view.
- 0b27706: The game log now names the player whose zone a card enters or leaves. It only reports a change of control when a card moves between players’ battlefields.
- a2771d4: The card database window now asks before unsaved changes to a custom token are lost. Removing a file from Loaded data asks first too, so a double-click can no longer remove a second one. Webatrice also starts in the right light or dark theme, without a dark flash while it loads.
- d1be180: You can choose your country with the keyboard when registering or editing your profile. A saved country Webatrice doesn't recognize now shows its code. In a room, the game filter and password panels take keyboard focus when they open, and Escape closes them.
- c9ed8c5: Removing a custom token no longer leaves Add token disabled if the unsaved changes prompt was open. If you choose another tab or token while Webatrice checks a name or saves a new token, it now respects that choice.

  If Webatrice can't check or save a new token, it shows an error and keeps the name so you can try again.

- b3b4418: Webatrice now uses desktop Cockatrice's translations wherever both apps say the same thing. Menus, settings and messages show much more French, German, Italian, Spanish, Dutch, Polish, Portuguese, Russian, Finnish and Cantonese. Longer words no longer spill out of the side bar or the game buttons.
- 21cf6aa: Cards dragged on a scrolled battlefield or hand stay under the pointer and land where the preview shows. The preview also follows when you scroll the battlefield while holding a card. Tapped cards no longer jump away from the pointer when you drag them.
- 627749e: The phase bar switches to icons when the names would overflow. Tab to a phase to see its name. Pile names and active room filters wrap instead of cutting off the text.
- 7238890: Game card flags now show and announce the country name in English and Brazilian Portuguese instead of a two-letter code.
- c4fc872: The game log says "1 counter" or "2 cards" in place of "counter(s)" and "card(s)". Looking at the bottom cards of a library is no longer logged as looking at the top, and the sideboard is named instead of "custom zone 'sb'". When a card leaves another player's hand, graveyard or sideboard, the log now says whose it was.
- bbba2ca: Right-click a card in your graveyard or exile to play it, play it face down, move it or attach it, as on desktop. If the card is one of several you've selected in that view, the menu acts on all of them. Attaching a card from the stack now puts it on the battlefield first, so the attachment works. Judges moving several cards to another player's library no longer shuffle their own, and the moved cards are now really in random order. Choosing Play or Move to Table before a card's details have loaded no longer puts it in the wrong place. Moving several cards from an open library view to the table now moves the cards you picked. Switching to another game closes open card views and clears the selection, so a command can't reach the wrong game.
- 05df949: In Firefox, the first game in a room stays in full view when several filters are on in a small or zoomed-in window. Before, the filters could cover the whole list.
- 77fb770: Clicking Roll die or another quick action in the game tray no longer clears the selected cards. This matches the keyboard shortcuts.
- bc12a82: The language picker and Settings now mark languages that aren't fully translated as "Partly in English".
- 978a96b: The message about a deck file that can't be used in the game lobby is now marked as an alert, so screen readers can pick it up when it appears.
- a6f1bdd: A long game log now slows the board down much less when new lines arrive. A full log keeps following the newest line, and resizing the sidebar no longer loses your place. Once the log is full, its oldest lines disappear in groups of 50.
- 2feda41: Moderators can no longer ban someone for ever by choosing a temporary ban of 0 days, 0 hours and 0 minutes. The ban form now asks for at least 1 minute. When you look at the top or bottom cards of a library, the second card from the top is now numbered 2. The questions before you delete a replay now show "Cancel" in your language. If renaming a deck fails and you then choose "Edit tags", Webatrice asks you to retry or discard the new name first, so it is no longer lost. Discarding a failed change to a deck's name, tags or banner brings the saved value back. If someone changed the same detail or the deck's cards elsewhere in the meantime, a retry no longer overwrites that change. You see what is on the server instead.

  When you select a replay, all of its buttons are now within reach in a narrow window. In several languages the last ones were off the screen. The lobby and the create game window no longer say that spectators need a password when the game has none.

  About 40 texts now say what really happens. For example, deleting a match takes all its replays off your own list, and you need a share code to get them back. A note a moderator adds when closing a report says that the person who sent the report can read it. Before you turn on the Commander bracket estimate, Webatrice now lists everything it sends to Scryfall and Commander Spellbook: the names of all cards in the deck, and the main deck's quantities and commanders.

- 05ca434: Before you restore default settings, Webatrice now says what will be deleted: your playmat collection and zone backgrounds in Appearance, and your message macros and alert words in Chat. Other texts now say what really happens, such as what a click on the untap or draw step does, that a deck edit was not saved, and that a deck in a public folder is visible to other users. The button that reveals cards to another player now says "Reveal".
- cbc9458: When Webatrice asks whether to enable new sets and can't save your answer, the question now stays open and says why, so you can try again. The import dialog used to show nothing, and "View sets" opened the set list as if your answer had been saved.
- db7c705: Moved development, CI and releases to Node.js 26. The core libraries still support Node.js 20.19.0 and later.
- 5814296: - When a dialog covers the chat, room, game or notification list that shows a new private message, mention or full game, that news is now marked up for screen readers. We haven't tested this with a screen reader yet.
  - The page behind a deck dialog can no longer take focus.
  - When a deck can't be saved, dialogs you opened from the deck editor say so. If trying again can help, they offer Retry, or Save when they ask about your changes.
  - The Export deck dialog scrolls in a low window instead of being cut off.
  - A pop-up notification behind a deck dialog, or another of our standard dialogs, no longer shows buttons, and clicking the notification leaves the dialog open.
- 9e5ebdc: Space now presses the focused button in the replay controls instead of always playing or pausing. Opening the connection details no longer dims the page. A card preview in chat stays inside a short window, shrinking the picture so the rules stay readable, and closes when its message scrolls out of view. When editing a deck's playmat, each slider shows its value, and Page Up and Page Down move it in larger steps instead of jumping to the end.
- 36f6802: The browser tab now says People on the People page and Open shared decks on a shared deck link. Both used to say Lobby.
- b77d506: Double-click a card in a zone view to play it, or hold Shift to play it face down. Zone views now follow your settings for single-click play, playing all selected cards and playing nonlands onto the stack.
- f228888: A card let go of quickly now lands where you release it. Before, it could go to the zone it had just passed over, such as back into the hand instead of the graveyard.
- 3da945c: Make card names easier to read in the hand tray and keep translated actions, shortcuts and pile counts aligned in narrow windows.
- 9e664de: Player names and life totals are easier to read. The hand and library now have labels, and the graveyard and exile keep their icons and counts visible even when the piles contain cards. Mana symbols work offline.
- c4f8396: Using “Reduce life by power” on an opponent’s card now shows your life dropping immediately. The shortcut also works with cards selected on another player’s battlefield. When a judge uses it on another player’s card, that player loses life.
- 1396e24: Renaming a deck back to its old name after a change elsewhere now saves it on the server.
- 41f2072: Focus no longer jumps from Card info to the battlefield when you open a related card, go back or move the pointer over another card. The next Tab or Shift+Tab moves to a nearby control instead of changing the phase, drawing a card or passing the turn.
- 6e5cb59: When Scryfall can't be reached or is limiting requests, a deck import no longer calls the affected cards unknown. It lists them as not checked, says why and lets you retry just those cards or import anyway. An import also no longer drops the printing you chose because a lookup failed, and it says when that printing couldn't be checked. Importing from desktop Cockatrice does the same.

  The printing picker now loads every printing of cards with more than 175, such as basic lands. If Scryfall fails partway, you can still use the printings that loaded. The picker says some may be missing and offers a retry. When you choose a playmat, a failed lookup no longer says the card doesn't exist.

  If saving custom tokens, sets or download URLs fails, the message is now fully in your language, and it says so when the browser is out of storage space.

- a79f872: - Viewing the top or bottom cards of a library now moves keyboard focus to that window. Focus returns when you close it, and Escape closes it from inside. Pressing Escape while you drag a card out of a game window cancels only the drag.
  - Closing a revealed hand or library from inside its window returns focus to where you were before you moved into it.
  - When several server notices, moderation results, log search results, or failures to create a game or upload a deck arrive together, focus moves into each one so screen readers have the new text to read. We haven't tested this with a screen reader yet.
  - Closing a dialog you opened from a chat profile returns focus to that profile's button. Pressing Escape in a dialog no longer closes the chat profile behind it.
  - Cancelling the removal of a share link returns focus to that link. The questions asked before removing a share link or a folder are now marked up for screen readers, and so is the code in the replay share code window.
- e37270d: The account menu no longer offers "Auto-hide phase tracker". It stopped having any effect when the turn bar replaced the old phase column. The turn bar and "Snap grid" work as before.
- d33591b: Keep the replay date, room, game number and duration together by moving the buttons below them when space is tight.
- 1c74fd0: Roll Dice now uses the same dialog controls as other game actions. Invalid entries show an error linked to the field that needs correcting.
- 6ebe985: In a very narrow window, game names in a room get more space and seats show as a number. The Spectate and Join buttons no longer run into the seats in languages with longer words, such as Russian. Games for seven or more players always show seats as a number, which no longer runs into the Watching column.
- aa28d36: In a small or zoomed-in window, the details of each game in a room now have their own line. Before, they ran into the seats and the Spectate and Join buttons.
- 9bec06c: Touching the screen with a second finger while you hold or drag a card no longer moves a different card or ends the drag.
- ecade4d: Download identical sound effects only once during offline setup. If a sound fails to load, try again the next time an event needs it.
- f9bb1c9: Notifications can be read out and reached while a message, question, prompt, share code or Create token window is open. These windows now have a close button and match the rest of Webatrice. On the board, using one of them no longer cancels an arrow you are still aiming, and pressing Escape on a notification keeps your selected cards. Holding Enter no longer confirms a question it has just opened, or repeats the answer. A very long server notice title now scrolls, so its message and buttons stay in view.
- 5d3f675: Updated the `typescript-eslint` development dependency to 8.79.0 across all three packages.
- bedd9a3: You can now edit keyboard shortcuts without a mouse. The editor records one key combination, then lets you move to Save, Remove or Add another combination. It also shows an action's default shortcuts, so saving no longer clears them.
- 30c2d51: The game log stays in place when you preview a card. Sideways cards and preview controls fit narrow sidebars. Turn changes, card links and the selected tab are easier to spot.
- b47fedd: When the printing picker can't load a card's printings, or an error stops a deck import from looking up its cards, the message is now in your language instead of in technical English. If Scryfall is limiting requests, the printing picker says so and asks you to wait a minute. The deck editor's card search and card details now also say when printings couldn't be loaded. When a token, spoiler or card version download is too large or can't be read, Webatrice now says that and that nothing was changed. A download that was too large used to be reported as a connection problem. The card update check no longer says you're up to date when the file it downloaded has no version.
- 76bddef: Switched development typechecks, the library declaration script and the app’s translation checks to TypeScript 7.
- e30460d: Manage sets now asks before unsaved changes are lost, and keeps a change you make while a save is still running. Save stays off when nothing has changed.
- 0ff0438: Update form validation to `@hookform/resolvers` 7.1.0 and icons to `lucide-react` 1.97.0. The People and player list icons have a new design.
- b52b2a3: Card names, counters, notes and power and toughness stay upright when you tap a card. An arrow marks the tapped card. Counter numbers switch between black and white to suit the colour you choose. Untapped attachments with no counters or notes show their names along the exposed edge.
- 92c454a: Card previews and custom tokens now show text inside nested v4 XML tags and use the last value of a repeated property, as in desktop Cockatrice. Exporting a token keeps earlier entries and the markup in fields you leave unchanged.

  For earlier imports, choose **Reload card database** to read the saved XML again. If Webatrice only has the old records, including custom tokens from TK.xml, import the original file again to recover missing text. Export any token edits first. Importing TK.xml replaces tokens with matching names.

- bf39901: Attached cards are easier to identify when some cards in the stack are tapped. Their names follow the edge left visible by the cards above them.
- 29e79e8: Export TK.xml now waits for custom tokens to finish saving so the download includes the latest saved edits.
- e2a941f: Use TypeScript to check server selection in account forms and the game actions that trigger sounds. Sign-in requirements, alert sounds and card grouping stay the same.
- 5d3f675: If two translation files use the same top-level key, the Webatrice build now fails even when the first value is empty. The build uses Node.js file operations in place of the `fs-extra` development dependency. Webatrice no longer lists `@dnd-kit/utilities` as a direct runtime dependency. It still comes with `@dnd-kit/core`.
- f9eba2b: Fix crashes caused by nested XML in imported card details and database versions. Editing a custom token now preserves the imported fields you leave unchanged. If the token changes elsewhere, Webatrice blocks saves and removals from an outdated copy. When you export custom tokens from older files, Webatrice adds any missing token markers to TK.xml.
- c3c9b52: The list of your own decks in the Decks side bar is now called "Your decks" and no longer "Private decks", because it can also hold public folders.
- Updated dependencies [0b27706]
- Updated dependencies [c4fc872]
- Updated dependencies [5dc774a]
- Updated dependencies [37e2c32]
- Updated dependencies [db7c705]
- Updated dependencies [5430eaf]
- Updated dependencies [c80676f]
- Updated dependencies [5d3f675]
- Updated dependencies [dc03ea4]
- Updated dependencies [2356e44]
- Updated dependencies [76bddef]
  - @cockatrice/datatrice@5.1.0
  - @cockatrice/sockatrice@5.1.0

## 5.4.0

### Minor Changes

- a6e28ed: Keyboard and screen-reader fixes across the platform screens. Dialogs now take focus when they open, keep Tab inside, close on Escape, and return focus to the control that opened them, or to its list when that control is gone. The game filter and shortcut-recording dialogs now share that behaviour. The user context menu (private chat, buddy and ignore lists, report, every moderator action, and "Show games") opens from the keyboard with Shift+F10 or the Menu key on a user's name. It and the user menu in the top bar are now real menus: arrow keys, Home and End move between items, typing jumps to an item, Escape closes the menu, and focus goes back to where it was. Menus open on the side of the name or pointer that has room, so near the bottom or right of the screen they open above or to the left instead of covering it or shrinking to a scroll box. Unavailable entries stay reachable and say why they are off, and a submenu opened by hovering waits briefly before closing so the pointer can reach it; moving to another entry with the arrow keys closes it. A space typed while searching a menu by its letters is part of the search rather than choosing the item. Toasts are announced reliably. Their countdown pauses while the pointer or focus is on them, and toasts that lead somewhere, such as an incoming private message or a report update, stay until dismissed; only the newest three stay on screen, with the rest behind a "+N more" button, and a toast that has focus is never folded away. Screen readers now read room and private chat as they arrive and announce connection changes in the top bar. Form errors are attached to their fields. The page language follows the chosen UI language, and the browser tab names the current page. Primary buttons and form-field borders now meet WCAG contrast in both palettes, and error text uses the theme's danger colour.
- 2ce0933: Settings gains desktop's General and Storage sections, and Appearance gains a theme choice: it offers a Light, Dark or System palette that switches live and follows the operating system in System mode; existing users keep the dark palette. Every shipped translation (12 languages) can be chosen in General › Language or on the login page, and browsers reporting a regional language such as `pt-BR` now reach its catalogue. The Storage section shows browser storage usage and per-table counts, requests persistent storage, and clears the Scryfall cache or the imported card database without touching settings, shortcuts or servers. A "View debug log" dialog, reachable from the login page, the user menu and Settings › General, shows recent client messages with passwords, credentials and email addresses redacted, and can copy or clear them. The Account page's labels are now translated.
- 6b1565f: Declare the supported browsers (Chrome/Edge 111, Firefox 114, Safari 16.4 or newer) and check, before the app loads, that the browser can run it. `browserslist` now lists those versions, and it drives autoprefixer, so the CSS carries fewer vendor prefixes. The Vite build target is pinned to the same versions.

  A small classic script (`public/preflight.js`) runs before the app bundle. A browser that cannot parse modern JavaScript, has no ES module support, or lacks BigInt, WebSocket, secure random numbers, TextEncoder, structuredClone, fetch, IndexedDB or ResizeObserver gets an "Unsupported Browser" screen naming what is missing. The app bundle is not downloaded, where before the page stayed blank or the client failed later. The screen uses the app's theme colours and the user's language when a translation is available.

  When Web Workers, BroadcastChannel or the clipboard are unavailable, the app starts with a warning that names the missing features.

- 09f5f21: Sign in with typed or saved passwords on Servatrice 3.1, including strict servers, while retaining support for 3.0. Registration, password changes and resets create verifiers on servers that support them. Login failures now show the server's reason and any retry time.

  Sockatrice and Datatrice require Node.js 20.19.0 or later. `ISessionResponse.loginFailed` now receives an optional `LoginFailure` object. Existing handlers that take no arguments still work. Registration failures can also include a response code. Sockatrice now exports `buildWebSocketUrl(host, port)` for callers that need to compare server endpoints. Set the optional `LoginConnectOptions.requirePasswordHash` flag to reject direct password transmission if login capabilities differ from a previous probe. When activation succeeds without a supplied password or hash, Sockatrice disconnects and waits for an explicit sign-in.

  Datatrice adds failure details to server state. Its login success action no longer contains a reusable password credential. Synchronous subscribers that save credentials must call `withLoginCredential(store, loginId, receive)` during dispatch.

- 49ddf91: Waiting on the server can no longer hang the UI, and server notices reach the user.

  **Command failures settle with a reason.** My Decks shows why the deck list failed, with a Retry button, instead of spinning forever. The deck editor leaves its loading skeleton when the download fails, and autosave shows "Save failed" and resends on the next change instead of "Saving…" forever. Joining a room yourself (not an autojoin, which fails silently as on desktop), creating a game and creating or importing a deck report failures in a dialog, and the dialogs still queued are dropped once you are disconnected, with desktop's messages for server rejections and a timed-out / connection-lost reason when the server never answered. Log search and the moderation dialogs (ban/warn history, admin notes, replay access, force activation, role changes) show the same timed-out / connection-lost reason in their existing notices.

  **Crash containment.** A page that throws while rendering shows a recovery panel ("Reload page", "Return to lobby") instead of a blank app, and a game board crash keeps the top bar and your seat ("Reload board").

  **Server notices.** A scheduled server shutdown shows its reason and a live countdown, and Event_NotifyUser messages (idle timeout, promotion, moderator warning, custom server messages, unknown events) appear as desktop's message boxes.

- 3101917: Edit deck banners and tags directly from storage previews and author per-deck playmats with desktop-compatible XML.
- 72fbe99: The deck list, deck editor, card search, deck breakdown and deck dialogs are now fully translatable: their remaining English text moved into the translation catalogue, counts use proper plural forms, and deck ages follow the UI language. Lint now rejects new hard-coded text in the decks feature.

  Decks can now be built and shared with the keyboard and a screen reader alone. The deck list is one tab stop: the arrows, Home and End move between cards, Enter, + and Shift+→ add a copy, − and Shift+← remove one, Delete removes the card and Shift+S moves it between main deck and sideboard. Each card has an actions menu (Shift+F10 or the Menu key) with a new "Card details" entry. Quick add is a proper combobox that announces its suggestions, the advanced search field is named, and deck dialogs take focus, keep it inside and give it back when they close. New rebindable shortcuts in the deck editor: Save (Ctrl+S), New deck (Ctrl+Alt+N, since browsers keep desktop's Ctrl+N), Load deck (Ctrl+O), and add or remove a copy (+ / −).

- ed798dc: Deck share links and public decks on Servatrice 3.1 servers (Cockatrice #7241). My Decks can share a deck or a folder's decks by link, publish or unpublish a deck or folder (shown as Public or Public (inherited)), list and revoke your share links, and open a pasted link, Webatrice's or desktop's `cockatrice://opendeck`. The deck editor gains "Share deck...". A Webatrice share link (`#share=<token>&hostname=<host>&port=<port>`, kept in the fragment so the token never reaches the web host) shows the shared decks after login, read-only, with "Import to my decks". The user menu offers "View this user's public decks". None of it appears on a 3.0 server.
- e9965ad: Keyboard and screen-reader fixes on the game board. The game log is now read out as it happens: draws, moves, life changes and chat are announced once each, politely, and lines are not read again when the log drops its oldest one. Your life total is a spin button that says whose life it is and its value: Up and Down change it by one and Enter opens the set-life prompt. The mana pool is one tab stop, with Left and Right moving between colours and Up and Down adding or removing mana. Phase bar buttons are named even while the bar is collapsed, the current phase is marked, the bar expands while it has focus, and a player who may not change phases can still focus the buttons to read the current phase. Library, graveyard and other zone views take focus when they open (unless typing is kept in the game chat), name their search box and close button, close on Escape and give focus back. The game info, user details and "Put top cards on stack until…" dialogs now keep focus inside and return it on close. Each player in the player list has a "More actions" button that opens their menu from the keyboard, and the hand button opens the hand menu under itself from the keyboard; both menus support arrow keys, type-ahead and Escape. Game controls show a visible focus ring, and each seat is a landmark with its battlefield, stack and hand named by owner and card count.
- c3bd575: More of desktop Cockatrice's in-game menus. Hand cards and library / sideboard view cards get desktop's card menu, including "Reveal to..." a player or everyone (plus an unbound "Reveal selected cards to all players" shortcut). Every card menu offers "View related cards", which shows the related card in the card-info pane. A read-only reveal window lets you hide cards from your view (Alt+H). "Open deck in deck editor" now opens the deck you are playing as an unsaved draft, whatever its origin. The player menu gains a Tally of the selected cards' subtypes or total power / toughness (shown over the board with the selection count), a Custom Zones submenu for servers that add zones, and a Say menu (Alt+1 … Alt+0) that sends the message macros you set up in Settings.
- 07f0f74: The game board works from the keyboard. Cards in the hand, on the battlefield, on the stack and in card views are focusable (arrow keys move and select, Shift+arrows extend, Ctrl+arrows move without selecting and Space marks or unmarks a card, Enter plays or taps, M moves cards to any zone and position, a lent card included, Shift+F10 opens the card menu, hold Z to zoom), and are read out with their state. Library, graveyard and exile piles are buttons named by their count and top card that open their menus, and each player block has a player menu button. An arrow or attach pick is announced and can be resolved with Enter on a card or a player's life. Tab stays Next Phase on the board; F6 leaves a zone. Every game menu now uses the shared accessible menu.
- 95f9141: The pre-game lobby now follows desktop's deck view. Once a deck is loaded it shows the Maindeck and Sideboard with Unload deck, Ready to start, a Sideboard locked/unlocked toggle and, for the host, Force start. While the sideboard is unlocked and you are not ready, clicking a card moves it between Maindeck and Sideboard and sends your sideboard plan, both before the first game and between games. Force start asks for confirmation and then sends a single force-start ready command, so the server removes unready players and starts the game in one step instead of the lobby kicking each player. If the server rejects a deck, or never answers, the lobby stays on the deck picker and says why.

  The lobby and the in-game player list now offer "Copy game link" and "Invite to Game...". Both use desktop's `cockatrice://joingame` link, so desktop players can open it too. An invite sends that link as a private message to an online user you pick (buddies only for a buddies-only game). Game links in room, game and private chat become "Join game" buttons that confirm, join the room if needed, ask for a password or offer spectating when needed, and open the game.

- 1570677: Adds desktop's Game menu to the battlefield sidebar: Next phase, Next phase with action, Next turn, Reverse turn order, and Rotate view clockwise / counterclockwise. "Next phase with action" takes desktop's Shift+Tab, so the Webatrice-only "Previous phase" shortcut is now unbound by default (rebind it in Settings → Shortcuts if you used it). Reverse turn order and the two rotations are listed unbound, as on desktop. Also fixes "Transform into" missing on the first card of a game, P/T zone sorting leaving non-creatures in arbitrary order, and "reveal to all players" from the game-level reveal dialogs being rejected by the server.
- d2e09e5: Adds the rest of desktop's game shortcuts (75 new actions) and groups the Shortcuts settings tab the way desktop does (Card Counters, Player Counters, Power and Toughness, Game Phases, Playing Area, Move Selected Card, View, Move Top Card, Move Bottom Card, Gameplay, Drawing, Hand). New actions include tap / untap, play and play face down, create all related tokens, moving the selection to exile, hand, top of library or battlefield, viewing the hand and exile, sorting and revealing the hand, every top- and bottom-of-library move, shuffling the top or bottom cards, the D / E / F card counters, life and mana-pool counters, the P/T flows and setting a phase directly. Desktop keys the browser keeps for itself are remapped: Create all related tokens is Ctrl+Shift+K (desktop Ctrl+Shift+T), and add / remove life are Shift+F12 / Shift+F11 (desktop F12 / F11). The direct phase actions ship unbound, because desktop's F5-F10 reload the page or drive the browser. Most new actions are unbound, as on desktop, and the menus show each action's current key. The card menu gains "All tokens" when a card has more than one related token. The move-to-graveyard and move-to-bottom-of-library shortcuts now also move selected hand cards, as desktop's do. Create all related tokens now follows desktop: it skips relations cards.xml marks `exclude` (an empty attribute included), asks how many when the one token it creates has an "x" count, and "Create another token" then repeats it, built from the token's card. Moving cards onto the battlefield from the hand, the stack, the library or a zone view lets the server pick the column, stacking a card on a pile of the same name; moving selected cards there places each card in its cards.xml row with its printed P/T, tapped when it comes into play tapped; moving several cards to the top or bottom of the library shuffles them there so their order stays hidden. Tap / Untap flips each selected card.
- 5f0edff: Moderators and admins get desktop's moderator section on every user context menu — room and server user lists, chat author names, the Player page and the game's player list: warn (with the server's official warning reasons), ban (by name, IP and client id, permanent or timed), warn and ban history, admin notes, and for admins promote/demote moderator, judge and (on 3.1 servers) developer. Warning reasons show their recommended intervention level, as desktop does, on servers that send one. The moderator log search gains desktop's date range, maximum results and empty/failed result messages, and the Logs page hosts the moderator functions to grant replay access and force-activate an account.
- c1050a9: Five more desktop settings. General › Startup tab chooses where the first login after opening Webatrice lands: Deck Storage, Game Replays, the server lobby (the default, as before) or a Server Room opened by name, optionally only on one server; reloading the page, reconnecting and signing in again return to the page you were on. General › Version can tell you, once per server, when the server supports features this Webatrice does not. Chat › Enable mention completer suggests names as you type `@` in room, private and game chat, chosen with the arrow keys and inserted with Enter or Tab. User Interface › Replay sets the buffer time that merges quick backward skips into one rewind. Decks opened from My Decks now each get their own tab, as on desktop, and the deck editor gains Open deck…; User Interface › Open deck in new tab by default decides whether that opens in a new tab or replaces the deck being edited, which asks to save, discard or open in a new tab when the deck has unsaved changes. The Commander bracket estimate no longer sends your deck list to Commander Spellbook without asking: as on desktop, the first Commander deck you open asks whether to enable the integration (on request), make it automatic, or disable it, and User Interface › CommanderSpellbook integration changes the choice later.
- 7848220: Rooms, chat and user-menu parity with desktop Cockatrice.

  **Room permissions.** The rooms table shows a room's privilege level when its permission level is `none`, as desktop does, instead of always showing `none`.

  **Room join errors.** A failed join is explained in the lobby with desktop's message (the room doesn't exist, you lack the permission, or an unknown error with its code), or with the timed-out / connection-lost reason when the server never answered, and leaves you there to retry. This replaces the generic join-room notice.

  **Room chat.** Ignored users' messages no longer appear. Sending too fast shows desktop's "You are flooding the chat" line, and a message the server never answered shows "Message not sent" with the reason; either way the unsent text goes back into an empty input. Chat history received on joining a room shows each line's server time, like desktop.

  **Private chat.** The conversation shows the partner's online state and notes when they leave or rejoin the server. A message the server rejects (they ignore you, they went offline, you are flooding) or never answers is explained in the conversation and the text comes back into the composer. While the partner is offline, or on your ignore list, the composer says why and keeps your draft instead of sending.

  **Show a user's games.** Right-clicking a user (in user lists or on a name in chat) now offers _Show this user's games_, as on desktop, ahead of the moderator section. It lists the games they are in, with their room, and lets you join or spectate (judges also get the judge variants) through the same flow as a room's game list: password prompt, full games joined as a spectator, and the server's error messages (or the timed-out / connection-lost reason). Like desktop, it is available only while the user is online and asks you to join the game's room first.

- 7da92d1: Settings is now a searchable page laid out like desktop's settings dialog, with Appearance, User Interface, Chat, Sound and Shortcuts sections whose changes are saved as you make them. It brings desktop's play-to-stack, tap animation and close-empty-card-view options; chat mentions, alert words and highlight colours; history, unregistered-user and private-message filters; in-game message macros; and sound with desktop's Default and Legacy sound themes, volume and a test button. Game events, mentions, private messages and buddies signing on now play desktop's sounds, and while Webatrice is in a background tab it can show system notifications (after you allow them in Settings) and marks the tab title; otherwise notifications appear inside the page. Existing settings and shortcut overrides carry over.
- 66f84c0: A game can now be joined without a mouse: a room's games list is a keyboard grid where the arrow keys, Home and End move the selection (scrolling it into view), Enter joins like a double-click, and the column headers are sort buttons. The top bar's room, game, replay and page tabs are links in a navigation landmark, reachable with Tab, each with a Close button named after its tab. Saved servers on the login screen are a single-tab-stop listbox: the arrow keys, Home, End and typing a name move through them, Enter or Space picks one, a separate Edit button acts on the selected server, and the connection test result is announced. Tab always enters the games grid, even after its selected row is scrolled away. Card names in chat preview on keyboard focus as well as hover and are described by their type line and P/T. Screen readers get names for shortcut Edit and Reset buttons, report grids, game-creation sections, country flags and the "cards that use this token" toggle, and plain virtualized lists expose their items. The unused GameSelector, OpenGames and SayMessage components are removed.
- 13bbecb: Account self-service, server discovery and navigation now match desktop:

  - The Account page's Edit, Change Password and Change Avatar buttons open working dialogs
    (desktop `DlgEditUser`, `DlgEditPassword`, `DlgEditAvatar`). Edits re-fetch your own record, ask
    for your current password only when a hash-capable server needs it to change your email, and show
    desktop's message for each refusal (or the timed-out / connection-lost reason when the server never
    answered) while keeping what you typed. Avatars are downscaled to
    1024 px and re-encoded as JPEG under Servatrice's 2 MB limit; confirming with no image removes yours.
  - Activating an account now logs you in afterwards with the password you registered or logged in
    with, held in memory only until activation finishes or is cancelled. An activation that times out or
    loses its connection says so instead of reporting a rejected token.
  - The host picker lists Cockatrice's public servers (the list desktop downloads), with a refresh
    button and an offline fallback to the last download. Saved hosts are never overwritten. A picked
    server is saved as `host/servatrice` on port 443 and dials `wss://host/servatrice`, the endpoint
    desktop opens on that port; servers without a WebSocket port on 443 are shown disabled as
    desktop-only, since desktop reaches any other WebSocket port over plain `ws://`, which an https page
    cannot open.
  - The user menu reaches Account, Settings, Shortcuts, Logs (moderators and developers) and card
    import. Developers who are not moderators search the logs through the developer command family,
    without the IP filter and Private Chat, as on desktop. Its
    entries come from one list in `userMenuEntries.ts`, so new destinations are a one-line addition.
    The unused LeftNav was removed.

- f7d697a: The board now follows desktop's board and card presentation settings. User Interface gains "Double-click cards to play them" (off plays on a single click), "Clicking plays all selected cards", "Do not delete arrows inside of subphases", "Auto focus search bar when card view window is opened", "Annotate card text on tokens", the drag-selection and total selection counts, "Keep game chat focused when clicking in game", and the animation settings: Enable all / Disable all, arrow draw animation, life counter flash and battlefield flash on damage, which follow the system's reduce-motion setting until you choose. With all four off, the board's other motion stops too (card flips, draw flights, the hand slide, the end step flash and hover transitions). Chat gains "Use game time instead of local time in game logs". Appearance gains the hand layout (a vertical hand, left justification), the minimum player count for a two-column table, card rendering (card names, auto-rotating sideways cards in the preview, hover scaling, rounded corners, the card font size in pixels), card layout (stack and vertical hand overlap, card view heights, which a header button or a title-bar double-click expands up to the zone's contents), card counter colours, the menus' shortcut hints, "Bump sets that the deck contains cards from to the top in the printing selector", and backgrounds for the hand, stack, table and player area, chosen from a card's art like a playmat. The board's selection, attach and doesn't-untap rings, its marquee, the text over card art and the mana pips now come from theme tokens; the attach and doesn't-untap rings darken in the light palette.
- aa09eeb: Card database management, matching desktop's Card Database menu. The card-import dialog now has tabs for the Oracle import, the loaded data, Manage sets and custom tokens.

  **Sources and reload.** Every imported file (cards.xml, tokens.xml, spoiler.xml, custom set files, editor tokens) is kept as a source, and the card tables are rebuilt from all of them in desktop's load order inside one transaction: the first file to define a card wins, later files add printings. Re-importing a file replaces the one of the same kind, custom sets can be added and removed, "Reload card database" re-derives everything, and a malformed file leaves the previous database untouched. The loaded-data tab lists each file with its counts, origin, version and import time.

  **Updates.** Tokens and spoilers update straight from the URLs Oracle and desktop's spoiler updater use, including dropping spoiler.xml when spoiler season ends. "Check for card updates" compares the imported cards.xml with MTGJSON's current build and points at Oracle when a newer one exists.

  **Manage sets.** Enable or disable sets, search, move sets to the top/up/down/bottom, restore the default order, or sort by a column and adopt it as the priority. The list works from the keyboard as desktop's does: arrows move and select, Shift extends, Ctrl moves without selecting, Space or Enter selects and Ctrl+A selects every set shown. The order decides which printing's art is shown and which printing the deck editor offers first. New sets found on import raise desktop's "New sets found" question.

  **Custom tokens.** Add tokens (refusing names already in use), edit color, P/T and annotation, remove them and export them as `TK.xml`. The token list and the URL list below can be used from the keyboard (arrows to move, Space or Enter to select).

  **Card sources.** Settings › Card Sources edits an ordered list of picture URL templates (desktop's defaults and placeholders), tried per printing after the card's own picture URL and before the Scryfall fallback; a failed image moves on to the next URL.

  **Storage.** Settings › Storage counts the loaded card files, set preferences and download settings. "Delete card data" also removes the loaded files, so a reload cannot bring the cards back, and keeps the tokens made in the token editor, set preferences and download URLs.

  Existing imports are migrated (Dexie v7) without a re-import or any copy of the cards during the upgrade: they become an "earlier import" source that loads after cards.xml, tokens.xml and spoiler.xml, so re-importing any of those takes over the cards it defines and nothing else is lost. It goes away once all three are imported again, or when removed from the loaded-data tab.

- 96ba613: The deck pages catch up with desktop's deck editor and deck storage:

  - **Folders.** My Decks shows the server's folder tree one folder at a time, with a breadcrumb. You can create and delete folders (deleting says how many decks go with it), create or import decks into a folder, move a deck to another folder (a copy keeps its visibility and color identity, and the original is deleted only once the copy is saved; a failed move says so and leaves the original), and download a deck or a whole folder as `.cod` files.
  - **Undo and redo.** Every card and metadata edit can be undone and redone, from the buttons, from Ctrl+Z / Ctrl+Y (rebindable in Settings → Shortcuts), or by jumping through the history list.
  - **Legality.** Cards that are banned, not legal or over the allowed count in the deck's format are shown in red, with a summary in the sidebar. Imported format rules (allowed counts and exceptions) apply; cards or formats with no legality data say so instead of being flagged.
  - **Banner card and tags** can be edited in the sidebar; unknown tag data and desktop's playmat card are kept.
  - **Sample hand** with an adjustable size and redraw.
  - **Print deck**, **Create decklist** on decklist.org / decklist.xyz, and **Analyze** on deckstats.net / tappedout.net. "Load deck from online service" recognizes Archidekt, Deckstats, Moxfield and TappedOut links; those sites don't let a web page read decks, so it opens the site's export for you to paste.

  Autosave now uploads only when the deck actually changed (it used to upload on every scheduled save), goes through Sockatrice's `deckUpdate` with the deck's color identity (so 3.1 servers no longer lose it on every save), and reports a failed save with a Retry link.

  The Commander bracket estimate no longer counts sideboard cards when it asks Commander Spellbook for combos, and sends designated commanders in Spellbook's own `commanders` list; moving a card between zones or changing the commander now re-checks a saved estimate.

  The bracket estimate now asks before contacting Scryfall and Commander Spellbook. Until you choose "Allow online lookups" in the bracket section (remembered in this browser, and revocable from the same place), opening a deck sends nothing to either service; a bracket already saved with the deck still shows.

- 3c97444: Playmats and a ping display. On servers that support playmats (Servatrice 3.1), each player's chosen card art is shown behind their battlefield, cropped as on desktop, and your playmat is announced after you select a deck. A new Playmats settings tab mirrors desktop's playmat settings: who to show playmats for, whether your collection overrides a deck's own playmat, and the collection itself with its list mode and a crop editor. The top bar now shows the server round-trip time with a small graph; click it for the last, median, 95th-percentile and maximum ping.
- f35779f: Replays. The Replays tab (top bar → Replays) lists the matches stored on the server for registered users, with desktop's actions: watch, download as a `.cor` file, save to local replays, toggle the expiration lock, delete, get a share code and look a replay up by share code. A local replay library kept in the browser holds folders and `.cor` files that you can import, open, rename, delete and save back out, and you can watch a picked `.cor` without importing it, also offline. Replays play on the regular game board in read-only mode, with a timeline that shows activity and seeks on click, play/pause, ±1 s and ±10 s skips, fast forward with a configurable speed, skipping of empty sections, and desktop's replay shortcuts.
- f32d3e3: Staff pages from desktop Cockatrice: Administration, Moderation, Card Art Rules and Developer.

  Administration (moderators; server functions for admins only) updates the server message, shuts the server down with a reason and delay, reloads the configuration, grants replay access, force-activates accounts (moved here from the Logs page), and has desktop's Lock / Unlock safety toggle, which, while locked, also hides the moderator section of user context menus and the in-game moderator powers (Kick from game for a non-host, talking as a spectator where the game forbids it). An unlocked moderator, or the game's judge, can now talk as a spectator, as on desktop. On Cockatrice 3.1 servers, Moderation investigates a user (account info, alts, sessions), lists staff last logins, resets a password (admins; the temporary password is shown once and never stored) and removes an avatar; Card Art Rules lists, adds (with or without a provider id) and removes card-art rules; Developer shows live server statistics to developers. User context menus gain "Investigate user" on 3.1 servers. The pages are listed in the user menu for the roles that can use them, and the 3.1 pages stay hidden on older servers.

- dac7f80: Report users and work the moderation queue on Cockatrice 3.1 servers. "Report user" in every user context menu (user lists, chat names, the game player list) and on a player's page opens the report dialog (category, game, description and, when raised from a room or game chat, the recent chat log). "My Reports" (user menu and Account page) lists your reports with their status, comments and resolution, and pops up a notice when a moderator comments or resolves one. Moderators get a "Report Queue" with filters, assignment, resolve or dismiss with a note, comments, the reported user's history, statistics, joining the reported game as a spectator and opening its replay in the replay viewer. Nothing of this shows on 3.0 servers.

### Patch Changes

- 8e126d2: Show the user level in the player details dialog with the shared formatter, keep toasts announced while a dialog is open, and colour card names in the replay log.
- 32bddb6: Webatrice clears typed passwords when you switch servers or accounts. Editing a server’s address or port removes its saved login. After changing or resetting a password, sign in with the new password to save it again. Webatrice now asks before sending your password directly to a server that previously used a verifier. After activating an account with a saved verifier, enter your password to sign in again.
- 91e520b: Keep malformed bracket-source entries and omitted collection cards from producing a complete saved assessment.
- c4906fa: Wait for a current deck list before changing or sharing folders. If the list changes while you review a deletion, review the folder again before deleting it.
- a446727: Refresh the server deck list before importing from Cockatrice. Show which folders will make imported decks public and ask for confirmation before uploading.
- 97d1e10: Check the destination before creating or importing a deck in a folder. Ask for confirmation if other players will be able to see the deck and its future edits.
- 71e044b: Keep a deck's colour identity current after uploads and saves, and show only the colours a deck has on the Decks page.
- 3a8c9e7: Open the deck editor as soon as the deck is loaded; card images now load in the background, a few at a time.
- 4c5c2cd: Open the deck editor frame at once with what is already known about the deck, and prefetch the editor from the Decks page and Home recent decks.
- bfc0253: Load deck card data from local caches first and refresh stale entries in the background; look cards up by their saved printing.
- 6cad731: Show a deck's card list in the editor as soon as its file is available, from the saved copy when there is one, while card data loads.
- 17037dd: Show the keyboard focus outline on game presets in the Create Game dialog in Firefox 114 through 120.
- 6bd5c91: Drop cards into the frontmost overlapping zone view, dispose pointer gestures when leaving a board, keep pointer movement from re-rendering the source seat, and use current stack/library state when submitting the move-top-until dialog.
- ca97817: Play selected cards in descending positional order and respect the play-to-stack preference from card menus. Restrict printed P/T tally fallback to battlefield cards, and include reveal-window selections in the tally and selection count.
- 0e2c7d3: Match keyboard move column bounds to the battlefield drop surface, including wider neighbouring rows and blank viewport space. Show the selection ring on cards selected in top and bottom library views.
- 573b87d: Hide cached warning reasons when a warning-list request fails and expose the player moderation actions as a named group.
- abb6d0f: Keep menu focus within its owning branch, advance Tab past the opener, and restore removed openers to their list or landmark. Isolate modal backgrounds, preserve focus when loading dialogs hand over to alerts, bound notifications to the viewport, and expose Mac shortcut alternatives to assistive technology.
- 6452492: Wait for fresh account details before editing, prevent avatar submission during image decoding, recover from password-hashing failures, and share staff log-access policy across navigation and guards.
- 2d178c4: Enable reports from game-chat authors with game and chat evidence, preserve room history timestamps, and surface report reload failures over stale details and action feedback.

  Start the reported user investigation when selecting a queue report so its context loads while results for other active investigations remain protected.

- 86fcfaa: Keep URL, mention, and alert-word formatting when a chat message also contains a game link.
- 8ef8c60: Validate game links against the live server's configured desktop port, disable unusable invitations, bound link IDs, and hide invite controls in replays.
- 27b6b65: Preserve lobby sideboard edits and unloaded deck views per game and seat across navigation, and always cancel readiness when unloading a deck.
- 0e2590c: Retain board rotation for each open game when switching tabs or returning to its route.
- 58c558a: Allow conceded judges to reverse the turn, matching Servatrice permissions.
- 7c8207c: Validate card XML before replacing sources, preserve concurrent custom-token edits and imports, match Cockatrice card-data merging and text decoding, and bound imports and downloads through body completion.
- 2778c5b: The battlefield card menu, the battlefield's own menu and double-click, and the game's keyboard shortcuts now run the same card actions, and arrows and attachments go through one target pick, so the paths that had drifted apart now match desktop. "Draw arrow..." from a hand card plays the card and then draws the arrow from where it lands, as desktop does: onto the stack, or onto the battlefield for a land or when "Play all nonlands onto the stack" is off. A right-button drag can now start from a hand card, and an arrow pick can target a card in an open graveyard or exile view. An arrow to a card on the stack targets that card on the stack rather than the battlefield, an attach pick on a card off the battlefield cancels, as desktop refuses it, and a right-button drag keeps the colour of the modifier held when it started. Every way of playing a card, and dragging a card onto the battlefield from another zone, now lands it with its printed power and toughness; a played card that comes into play tapped arrives tapped. While an arrow or attach target pick is pending, a real card drag cancels the pick, and Escape is left to an open dialog.
- be9c031: Enable read-only replay zone views and custom-zone card actions, recognize multicolor tokens, translate replay parser errors, display library positions from one, and limit modal isolation observation to sibling changes.
- 43242d7: Tab and Shift+Tab move focus again inside dialogs and menus and between buttons and form fields during a game; they only advance the phase (Tab) or run Next phase with action (Shift+Tab) when focus is on the board or on a card there, including one you just clicked. Library, graveyard and other zone views count as dialogs, so Tab moves focus inside them. While a modal dialog is open, game, deck-editor, room and replay shortcuts are paused, so Escape closes the dialog instead of a zone view.
- 379005a: Block deck writes over 65,535 bytes to prevent silent truncation on stock Servatrice. Reopening a game draft now restores its save warning. You can edit the draft or export a Cockatrice (.cod) copy. Desktop imports continue with the remaining files.
- 19773a6: Dragging cards within your own hand now reorders them. The drop used to be discarded as a same-zone no-op; it now sends `Command_MoveCard` from hand to hand at the drop slot, as desktop does, so your hand order updates (other players never see the order of a private zone). A multi-card selection keeps its order and lands together at the drop slot. Dropping a hand card back on the _View hand_ dialog still does nothing.
- 49d66fd: Pace Scryfall requests with bounded rate-limit retries, share cancellable lookups, refresh stale legality data, respect printing hints and set preferences, and try every configured card image source.
- eeeb78e: Check untranslated non-JSX text, ratchet legacy dynamic translation calls and locale coverage, and translate token prompts and deck format labels.
- f62f639: The rooms screen, top bar, lobby, private chat and shared components now follow the chosen language instead of always showing English: Create Game and Filter Games, the games list, room and lobby panels, tab titles, connection status, card details, badges and dialog buttons. The password-reset toast shows its message instead of the raw key, and the General, Card Sources and Storage settings pages show their titles. A CI check now fails on missing, unused or malformed translation keys.
- 466c318: Keep keyboard focus on the same game after live list updates, scroll active saved hosts into view, and restore focus after host dialogs and tab closure.
- 3f16010: Avoid duplicate login probes, select newly added hosts, confirm spectator joins to full games, and match desktop user-menu permissions. Use response room names in user-game lists, track private-chat presence until the tab closes, send lowercase registration country codes, prefill read-only private-chat report logs with receipt times, format account details, and clarify desktop-port help.
- 5785e19: Sort the local hand without sending game commands, using desktop's name, main type, mana value, color and printing comparisons. Reject stale sort results when the hand's card membership changes.
- 762b46c: Import desktop v3 card databases into the existing card records. Manage route and dialog focus consistently, preserve game-board focus, remove the unused room-message view, and centralize game-restriction capabilities.
- cfebfc5: Match preflight locale fallback to the app and load unsupported-browser styling from an external stylesheet for strict style CSP.
- 0c0e8af: Internal refactor of the deck list and deck editor. The deck pages, card-detail dialog and breakdown panel are split into tested pure modules (grouping, search query, stats, import/export, pricing, card detail), hooks that own state and persistence (deck list, autosave, pricing, card search, bracket assessment) and small presentational components. Characterization specs pin the Sockatrice commands and visible output of both pages.

  Fix: the bracket estimate no longer treats a failed, timed-out or malformed Commander Spellbook or Scryfall response as "no combos" or "no Game Changers". Third-party calls now time out after 15 seconds; an incomplete estimate shows as a floor ("At least bracket N", with an "N+" level) with the failed sources and a Retry button, and only a complete assessment is saved to the deck. The section always names its data sources (Scryfall, and Commander Spellbook, which receives the deck's card names and quantities), and is fully translatable.

  The deck dialogs are now announced as modal dialogs named by their headings.

- af9fe50: Internal refactor of the game seat (`PlayerBox`), with a few visible changes:

  - Card counter badges and their menu swatches use desktop Cockatrice's counter colours, the same ones the rest of the game already uses.
  - Mulligan (Ctrl+M), Set life (Ctrl+L) and Remove local arrows (Ctrl+R) are now rebindable in the Shortcuts settings, with desktop's defaults.
  - You can only drag cards you own, wherever they are shown: your aura on an opponent's creature can be dragged off their board, and theirs on yours cannot (the server always rejected that move). Clicking another player's card still selects it. A judge can drag any player's cards, and the move is sent on the card owner's behalf, as on desktop.
  - While dragging onto a battlefield, the landing slot is highlighted on the board under the pointer, including an opponent's when gifting a card.
  - Escape clears a card selection on the board.
  - The seat's number and text prompts (set life, P/T, annotation, counters, library counts) and its Create token dialog are now the game's shared dialogs, and only one card menu is open at a time across all seats.
  - The library, graveyard, exile, hand and sideboard views are game-level zone views: graveyard, exile and hand views can stay open side by side, Escape closes the most recent one (a library view still shuffles on close when "shuffle when closing" is ticked), and Select All / Select Column in a graveyard or exile view now select cards, which Clone then copies.

  The seat now has a characterization suite that pins its menus, dialogs, selection, drag-and-drop and command payloads, and the previously skipped game drag/orchestration specs are restored. The card catalog and the Cockatrice `.cod` deck codec move to shared root owners (`services/cards`, `services/decks`, `types`), and the lint boundaries now reject any import from one feature into another.

  The seat is now described by a `PlayerBoardModel` built from game state and four grouped command ports (zone, card, counter, target) that own every request payload, optimistic update and rollback. Battlefield layout, card placement, the card menu model, P/T and life-expression parsing and zone-view sorting move out of `PlayerBox` to their owning modules with table tests.

  Selection, card preview, keyboard shortcuts and drag-and-drop now run through the game-level owners instead of per-seat copies: one selection for the whole game, one preview store, every key binding registered by `useGameShortcuts`, and every seat drag coordinated by `useGameDnd` with the shared optimistic move path. `PlayerBox` loses its window pointer listeners, DOM drop hit-testing and module-level selection singleton.

  Menus, prompts and zone views converge on the game dialogs: the seat's card menus render through `CardContextMenu`, its prompts through `PromptDialog`, its zone viewers through `ZoneViewDialog`, and "Put top cards on stack until…" moves to `MoveTopUntilDialog` with its loop in `useMoveTopUntil`.

  The seat itself is now `PlayerBoard`, rendered directly by `GameBoardCell` from the seat model and the command ports: the `PlayerBox` façade and its flat-prop adapter are gone. Its regions render through their owners (`PlayerInfoPanel`, `ZoneStack`, `StackColumn`, `Battlefield`, `HandZone`, and the seat card menus), and its state and actions are split into focused hooks (card metadata, prompts, pending arrows, marquee, menus, shortcuts, drag and drop, battlefield layout), each with its own spec. The seat warms its card images and metadata from the deck list you loaded, as the server sends it, instead of a copy the lobby kept in local storage. The in-game sideboard plan dialog, which nothing could open, is removed; sideboarding happens in the game lobby.

- 67698ed: Internal refactor of Scryfall access and the card catalog. Scryfall requests and image URLs are now built by one client (`services/scryfall`; the deck editor's card search moves onto it later), the card catalog is split into its Dexie, cache, mapping and lookup layers, the deck and game card-detail views share one detail fetch, and the deck editor's mana-symbol renderer is shared with the game. Requests are byte-identical, pinned by characterization specs.

  Grids with keyboard row navigation (replays, reports, card-art rules, the token and card-source editors, a user's games) now also move ten rows with PageUp/PageDown, and the game lobby's bracket badge uses the same colours as the deck editor's.

- 1690db0: The game's floating card views (the zone view, the top / bottom N view and the incoming-reveal view) now share one implementation of their geometry, view choices, card metadata, card layout and marquee selection, and one translatable list of zone names; their titles ("P2 reveals their library", "Top 3 cards — P1") are translated as whole sentences, so a language can order and inflect them. A size or position remembered on a larger screen is now kept within the viewport the same way for all three: the incoming-reveal view no longer opens larger than the window, and the reveal views restore a partly off-screen position as the zone view does, keeping the title bar reachable. On a window smaller than a view's minimum size, the view now shrinks to fit the window rather than overflowing it.
- e4cb559: Update Protobuf and DOMPurify in Sockatrice and refresh Webatrice's runtime dependencies, including React and Redux Toolkit. Datatrice now uses Protobuf and Redux Toolkit 2.17 in development.
- 2788a09: Share only the decks directly in the folder you reviewed. If those decks change, review the folder again before sharing. Moving a deck stops if the destination changes between private and public.
- 0922de6: Skip unnamed cards when importing a card database, use the shared full-game spectator confirmation for game links, and check the supported browser floors against required features.
- 3f01baa: Pin a default printing per card name, as on desktop: lookups, deck defaults, images and the printing picker honour the pin, and tokens send the pinned printing id or none.
- c98ad37: Removing the Google Analytics measurement ID now stops Webatrice from loading the tag on the next reload, even with a warm cache. Custom hosts should switch from `env.js` to `env.json` and clear the unused file when upgrading or rolling back.
- 4e36029: Distinguish empty Scryfall searches from failures, display invalid-query details, and ignore superseded search outcomes.
- fe60ede: Settle private-message filtering at ingress, limit report evidence to visible chat, and apply chat highlighting consistently. Respect notification preferences and window focus, stop sound when disabled, and verify settings migration from the actual v4 schema.
- 0948f6d: On macOS, keyboard shortcuts bound to Ctrl now also answer to Cmd, as they do in desktop Cockatrice (Qt maps Ctrl to Cmd there, and the shortcut hints already show ⌘). Control keeps working.
- 93a4cea: A pinned Shortcuts tab now survives a reload.
- 4938270: Update the protocol bindings and end-to-end test server to Cockatrice 3.1.2. The wire protocol stays at version 14, so Webatrice can still use Servatrice 3.0.

  Several types in `@cockatrice/sockatrice/generated` now require additional properties, including `ServerInfo_Room.channelList` and `Event_ServerIdentification.supportsChallengeResponse`. If you construct messages as object literals, use `create(schema, fields)` from `@bufbuild/protobuf` to supply defaults for omitted fields.

  Use `SERVATRICE_IMAGE=<image> npm run test:e2e` to test another release. Browser tests select features from the version the server advertises.

- eff3444: Play a card onto the end of the stack (x = -1) on every play path, including drawing an arrow from a hand card, as desktop does.
- 5bf27d7: Internal refactor of the top bar: its tab model, sticky-tab store, sign-in identity check, deck-name lookup and last-route persistence move into their own modules, and the user menu and tab strip become components. The top bar no longer fails to render when the browser blocks local storage: its sign-in identity check now tolerates it, as the saved tabs and last route already did.
- 1c6fb09: A server auto-join no longer pulls the user out of the Lobby. As on desktop, the auto-joined room opens without becoming the current view; joining a room yourself still takes you into it.
- 03dcbd3: Preserve chat drafts after synchronous send failures, mask and identify game passwords, close the selector when switching to an open game, and place history timestamps before senders.
- 5ca764d: Identify the real Webatrice build to Servatrice and explain two login rejections.

  `Command_Login.clientver` was the hard-coded `webclient-1.0 (2019-10-31)`. It is now built like desktop's VERSION_STRING from the package version and last commit date (for example `webatrice-5.3.0 (2026-10-03)`).

  When a server refuses a login because an administrator reset the password (`RespPasswordChangeRequired`) or because it is full (`RespServerFull`), the login screen now shows a translated explanation instead of the generic status line. Servatrice refuses every login while a password change is pending and only a forgot-password reset clears it, so that explanation sends the user to Forgot Password and offers a button that opens it.

- 23bd08b: Prevent deck changes from reaching the wrong folder when paths are too long or names are too similar.
  Deck imports and first draft saves now work on local HTTP connections without `crypto.randomUUID`.
- 03d7aba: Move keeps the original deck if edits are unsaved or the deck changes during the move. Private decks can no longer be moved into public folders or their subfolders.
- 135950e: The game board no longer requests `api.scryfall.com/cards/?format=image` for deck cards without a Scryfall id; it prefetches their images by exact name, the same URL the card later shows.
- e0cde3d: Refresh storage status on return visits and preserve successful status reads when another API fails. Keep secondary action labels readable in both themes, prevent superseded language loads from changing the interface, and redact address and IP fields from captured debug logs.
- 3fd036e: Make the Webatrice lint gate pass and enforce it in CI.

  **Auto Connect now saves.** Ticking _Auto Connect_ on the login form had stopped persisting the preference, so it reset on the next visit. The checkbox is wired back to its persist handler.

  **Deck autosave after switching decks.** If the editor moved straight from one deck to another without unmounting, autosave could write one deck's contents under the other deck's id. The debounced save kept the first deck's id, and switching to a deck already opened this session kept showing (and saving) the previous deck. The editor now re-seeds from the open deck on every switch, and an edit still pending at the switch is saved to the deck it was made on.

  **Lint.** `eslint-plugin-react-hooks` is installed (`rules-of-hooks` as an error, `exhaustive-deps` as a warning), every finding has been fixed or annotated, overlong lines are reformatted, and `TopBar` moves into page chrome so no shared layer imports a feature. CI now runs `npm run -w @cockatrice/webatrice lint`.

- 5e387eb: Keep playmats synchronized across route changes and repeated deck selections. Migrate playmat preferences into Settings with Restore defaults, validate collection card names, and share configured image sources, fallback and sideways-art cropping between the battlefield and editor.
- b304a97: Keep replay user actions isolated from the connected server and omit the live game clock. Add a signed-out replay entry, bound replay decoding and timeline rendering, and prevent saves beneath deleted replay folders.
- 88f62c7: Show reveal windows during replay playback. Suppress them on rewinds and for forward-seek events more than ten seconds before the target. Keep replay reveal cards read-only, including recorded lends and Clone actions.
- 12680f7: Keep a pasted deck list or selected file under review if the server fails to save it. You can retry the import without starting over. Webatrice checks the destination folder again before retrying.

  An earlier New Deck request can finish without closing the review of a pasted deck list or a single imported file.

- 3b030e9: Deck sharing is safer:
  - links open only on the server that issued them, and a desktop link needs the server's desktop port set in its settings;
  - a cancelled share can't show a stale link;
  - revoke failures stay visible;
  - shared-deck downloads run one at a time;
  - imported copies are matched by request.
- 48ac333: Updated development tools and restored the build order for Sockatrice and Datatrice. Webatrice test helpers now share the workspace Vitest installation.
- Updated dependencies [09f5f21]
- Updated dependencies [49ddf91]
- Updated dependencies [49ddf91]
- Updated dependencies [a01de26]
- Updated dependencies [1c6fb09]
- Updated dependencies [9783ccb]
- Updated dependencies [4eb4a0d]
- Updated dependencies [03d7aba]
- Updated dependencies [73cb74f]
- Updated dependencies [6858f2f]
- Updated dependencies [96ba613]
- Updated dependencies [5ceebd0]
- Updated dependencies [5728f00]
- Updated dependencies [244cdeb]
- Updated dependencies [19f357e]
- Updated dependencies [1cd1d60]
- Updated dependencies [0566808]
- Updated dependencies [13bbecb]
- Updated dependencies [3c97444]
- Updated dependencies [f3f9cee]
- Updated dependencies [6255334]
- Updated dependencies [1a9476e]
- Updated dependencies [451049e]
- Updated dependencies [2222850]
- Updated dependencies [0b0ddca]
- Updated dependencies [1b969f0]
- Updated dependencies [5ca764d]
- Updated dependencies [3b030e9]
- Updated dependencies [e9f045a]
- Updated dependencies [4a8266d]
- Updated dependencies [71e044b]
- Updated dependencies [560ad90]
- Updated dependencies [37de814]
- Updated dependencies [17e2f56]
- Updated dependencies [7a748cb]
- Updated dependencies [1110945]
- Updated dependencies [7a748cb]
- Updated dependencies [95ab8af]
- Updated dependencies [6452492]
- Updated dependencies [94ee905]
- Updated dependencies [621d051]
- Updated dependencies [2667f0a]
- Updated dependencies [6937cc8]
- Updated dependencies [65c122c]
- Updated dependencies [93a7444]
- Updated dependencies [2a8653d]
- Updated dependencies [5f0edff]
- Updated dependencies [5f0edff]
- Updated dependencies [928ce0d]
- Updated dependencies [762b46c]
- Updated dependencies [0ef04ca]
- Updated dependencies [e4cb559]
- Updated dependencies [28a12f6]
- Updated dependencies [28a12f6]
- Updated dependencies [7848220]
- Updated dependencies [7848220]
- Updated dependencies [13bbecb]
- Updated dependencies [1c6fb09]
- Updated dependencies [9783ccb]
- Updated dependencies [73cb74f]
- Updated dependencies [5c2f719]
- Updated dependencies [30c3f77]
- Updated dependencies [96ba613]
- Updated dependencies [327392b]
- Updated dependencies [5ceebd0]
- Updated dependencies [3c97444]
- Updated dependencies [acdea99]
- Updated dependencies [d35691a]
- Updated dependencies [1cd1d60]
- Updated dependencies [5ca764d]
- Updated dependencies [7a93351]
- Updated dependencies [a3f88c5]
- Updated dependencies [097bad6]
- Updated dependencies [c1faeb4]
- Updated dependencies [dd6fcaa]
- Updated dependencies [6f006db]
- Updated dependencies [3b030e9]
- Updated dependencies [9e9a1b8]
- Updated dependencies [9641c6d]
- Updated dependencies [4938270]
- Updated dependencies [e987934]
- Updated dependencies [3f16010]
- Updated dependencies [48ac333]
  - @cockatrice/sockatrice@5.0.0
  - @cockatrice/datatrice@5.0.0

## 5.3.0

### Minor Changes

- f2ac3f1: Sort user and game lists using the active UI language's collation instead of the OS/browser default.

  **datatrice.** `SortUtil` now accepts an optional BCP-47 `locale` (per-locale `Intl.Collator` cache; `undefined` keeps the environment default). The server slice gains a `locale` field and a `setLocale` action (preserved across `initialized`/`clearStore`/`disconnected` resets so it survives a reconnect), and the memoized sorted selectors (`getSortedUsers`/`getSortedBuddyList`/`getSortedIgnoreList`, `getSortedRoomGamesBase`/`getSortedRoomUsers`) take `locale` as an input so a language change re-collates immediately rather than waiting for the next roster/sort change.

  **webatrice.** A `useSyncLocaleToStore` hook mirrors the active i18next language (normalized via `toBcp47`) into `server.locale` on mount and on every language change. The app's `<Suspense>` boundary moved from inside `AppShell` up to `index.tsx` — below `DatatriceProvider`/`WebClientProvider` but above all of `AppShell` — so a translation-load suspension (a non-bundled language fetching its namespace) resolves to that fallback without tearing down and reconstructing the `WebClient` singleton. Loading UX is unchanged.

  **ICU fallback.** When an ICU message fails to parse or format — e.g. a malformed Transifex translation such as a missing `select` comma or localized ICU keywords — the i18next-icu `parseErrorHandler` now re-renders it from the bundled, validated English source instead of emitting the raw `{…}` template to users. A failing English source (our own bug) is left visible rather than masked.

- f2ac3f1: The TopBar connection dot now has a third state: amber for "Server not responding (Ns)".

  Previously the dot was binary (green connected / red disconnected) and the transport killed quiet connections outright. With the transport now keeping silent connections open and reporting degraded health, the dot turns amber while pings go unanswered — with the silence duration in the accessible label — and recovers to green on the next pong. Players see honest degradation instead of a silent freeze followed by an unexplained bounce to login.

- f2ac3f1: Virtualized lobby lists: the games table and user panels render only the visible window, so busy servers no longer cost a full re-render of thousands of rows per update.

  **`VirtualRows`.** A render-prop variant of the existing `VirtualList` component — rows are built lazily for the visible window only (prebuilding `items: ReactNode[]` is itself O(N)), backed by react-window.

  **Games list.** The room's games table (previously a full `<table>` re-rendering every game per list-update frame — thousands of rows on a busy server) is now a fixed-grid header above a `VirtualRows` body sharing one grid template. Sorting, selection, double-click join, filters, and the empty state are unchanged.

  **User panels.** The server page's Players Online panel and the room page's Buddies + Players Online panels render through `VirtualRows` (28px rows) — a thousand-user server costs a viewport of rows per join/leave event instead of the full population.

  **Room chat.** Chat rows wrap to variable heights and every message must stay reachable in scrollback (deliberately not windowed), so the per-append cost is bounded by memoizing rows instead: existing messages skip re-render on append.

  **Code-review refinements.** Virtualized user rows are keyed by user name, so an open user context menu can no longer retarget to a different user when the roster reshuffles under it. Room-chat rows are keyed on a stable, ingestion-assigned message id that survives the 1000-message cap trim (the old array-index key broke exactly at steady state). The games table header and its virtualized body both reserve a stable scrollbar gutter, so columns stay aligned once the list overflows. `VirtualList` is expressed over `VirtualRows`, the two user panels share a `UserRows` component, and the games row renderer is memoized.

### Patch Changes

- f2ac3f1: Restore accessible table semantics to the games list and run the app e2e suite
  across Firefox and WebKit (Safari), not just Chromium.

  The move to the virtualized `VirtualRows` dropped the games list's native `<tr>`
  row semantics, leaving it as a flattened `role="list"` — assistive tech could no
  longer navigate it by row or column. `GamesList` now exposes proper grid roles
  (`role="table"`/`rowgroup`/`row`/`gridcell`/`columnheader`, with `aria-sort` and
  `aria-rowcount`). `VirtualRows` gained a single optional `role` override so a
  tabular consumer can make react-window's `<List>` a `rowgroup` (react-window
  hardcodes `role="list"`, an invalid parent for `role="row"`); roster and chat
  panels keep the `list` default.

  CI now fans the app e2e job out into a `chromium` / `firefox` / `webkit` browser
  matrix, each on its own runner and Servatrice stack. Validated locally green
  (6/6 specs) on all three engines.

- f2ac3f1: Add a refresh button to the known-hosts selector that re-runs the connection
  test for the currently selected host. It sits inline in the closed selector, to
  the left of the dropdown chevron, and spins while a probe is in flight. Probes
  otherwise only fire on host selection, so a host that was briefly unreachable
  (e.g. a local server just started) previously required re-selecting the host to
  re-test — this gives users a direct way to retry.

  This also removes the now-dead known-hosts recovery effect that re-probed
  whenever `testConnectionStatus` went `null`. That effect only existed to recover
  from a disconnect wiping the probe result; with the result now carried through
  the reset reducers, it produced redundant probes that counted against
  Servatrice's per-IP connection cap. Probes now fire solely on genuine user
  actions — host selection, pick, or the new refresh button.

- f2ac3f1: Fix toasts silently failing after a language change. `useToast` captured its
  `children` once at registration and `OPEN_TOAST` silently no-oped when the entry
  was absent, so switching the UI language (which suspends and re-registers the
  toast subtree) could leave host add/edit/delete showing no toast and no console
  warning. `openToast` now accepts fire-time content and upserts the entry
  (create-or-update, then open), so it can't silently drop; a new `updateToast`
  keeps registered content current when the language changes; and an unregistered
  no-arg open logs a DEV warning instead of vanishing. `KnownHosts` computes its
  toast text at fire time, which also fixes edit/delete toasts previously
  mislabeled as "created". Backward-compatible for existing no-arg `useToast`
  callers.
- f2ac3f1: Fix: adding a new host no longer auto-logs you in.

  Dialogs portal to `document.body`, but React dispatches synthetic `submit` events along the React component tree, not the DOM tree. Because the Add-Host dialog (`KnownHostForm`) renders inside the Login form's React subtree, clicking **Add Host** bubbled its submit up to the Login form's `onSubmit`, which — with a saved-password host selected and the password field empty — injected the stored `hashedPassword` and logged the user in.

  `DialogShell` now stops `submit` propagation at the portal root, containing every dialog form's submit at the modal boundary so it can never reach a form on the page behind it. Added a regression spec asserting an inner dialog-form submit does not fire an ancestor form's `onSubmit`.

- f2ac3f1: Fix i18n breakage caused by underscore locale codes reaching JS `Intl` APIs, and repair language switching.

  **ICU/`Intl` crash.** The active language could be a Cockatrice/Transifex-style underscore code (e.g. `pt_BR`, cached in `localStorage['i18nextLng']`), which is an invalid BCP-47 tag. `Intl.NumberFormat`/`Intl.PluralRules`/`Intl.Collator` reject it with `RangeError: Invalid language tag`, so every ICU format threw and i18next-icu silently returned the raw template — visibly, the account-age string rendered as `{years, plural, ...}` instead of `1 year, 1 day`. A new `toBcp47` helper normalizes underscore codes to hyphens only at the `Intl` boundaries: ICU's `parseLngForICU` and the `Intl.Collator` in `useLocaleSort`. The underscore form stays canonical everywhere else (the `Language` enum, `localStorage`, and the `public/locales/<code>` directories).

  **Language switching.** The `I18nBackend.read` loader guarded on `language[Language]`, which always evaluated to `undefined`, so it never fetched any non-English locale file — selecting a different language did nothing. `read` now fetches `public/locales/<code>/<namespace>.json` by the raw code, with a 404 (e.g. bundled `en-US`) resolving to an empty resource.

  **Diagnostics.** ICU's `parseErrorHandler` now logs format failures in dev instead of swallowing them silently.

- f2ac3f1: Show a distinct, cautiously-worded hint on the login screen when a connection
  attempt can't reach the server, instead of the same generic "Connection
  Closed"/"Connection Failed" text used for every disconnect. `useLogin` reads the
  `getConnectUnreachable` selector and, only while disconnected, substitutes
  _"Trouble reaching the server. Wait a minute and try again."_ for the generic
  status string (the wait matches how a per-IP rate-limit self-heals after a quiet
  window). It appears both when the login connect fails and when the known-hosts
  "refresh test connection" probe can't reach the host.

  Detection and display only — no reconnect/backoff change, login screen only, and
  the wording does not claim rate-limiting (a failed connect can equally be the
  user's own network).

- Updated dependencies [f2ac3f1]
- Updated dependencies [f2ac3f1]
- Updated dependencies [f2ac3f1]
- Updated dependencies [f2ac3f1]
- Updated dependencies [f2ac3f1]
- Updated dependencies [f2ac3f1]
- Updated dependencies [f2ac3f1]
- Updated dependencies [f2ac3f1]
- Updated dependencies [f2ac3f1]
- Updated dependencies [f2ac3f1]
  - @cockatrice/datatrice@4.5.0
  - @cockatrice/sockatrice@4.3.0

## 5.2.0

### Minor Changes

- 0a0df44: Deck editor preloads card images with a skeleton loader, and Google Analytics is wired in to track daily usage and deck format distribution.

  **Deck editor image preload + skeleton.** Opening a deck (especially the first time, or after a hard refresh) previously left hover-preview feeling laggy: card JSON was cached fast by the Dexie Scryfall layer but the actual image bytes only fetched on the first `<img>` mount, adding ~200–500ms of blank-then-pop per card. The editor now preloads every card's `normal`-sized preview URL up-front via `new Image()` so the browser HTTP cache is warm before the sidebar preview ever renders. During hydration + preload it shows a proper skeleton (mirrors the real 360px sidebar + main grid, `animate-pulse` placeholders, a `Preloading N/M cards…` progress line) instead of the old spinner. The gate uses a `readyDeckId` value guard so subsequent add / remove / printing-swap doesn't re-block the UI — only navigating to a different deck resets it. Image `onerror` counts as done so a single 404 can't stall the deck.

  **Google Analytics.** GA4 gives daily active users, session counts, and pageview totals out of the box. The measurement id is supplied per-environment at deploy time (not hard-coded): `deploy.yml` writes it into a runtime config file (`public/env.js` → `window.Cockatrice.env.RR_GA_KEY`) from the `RR_GA_KEY` environment variable, and `src/services/analytics.ts` `initAnalytics()` bootstraps the gtag tag only when a valid `G-…` id is present. The key is optional — environments without `RR_GA_KEY` simply run with analytics disabled, no broken requests. A typed `trackEvent()` helper wraps `window.gtag` and safely no-ops when the tag isn't present (dev, offline, ad blockers). Two custom events fire on top of the automatic pageviews:

  - `deck_opened { format }` — fires when the deck editor finishes hydrating a deck. Uses the normalized `HydratedDeck.format` (defaults to `commander` for legacy files without a `<format>` tag) so bucket labels match the editor UI.
  - `game_deck_submitted { format }` — fires when a player submits a deck to a game via the deck-select dialog. Lightweight regex against the `.cod` XML pulls the `<format>` value; legacy files without one report `unknown` so those still surface as a bucket instead of being dropped.

## 5.1.0

### Minor Changes

- a5476e9: Card preview polish: pop-out window, image/text/both view toggle, related-card navigation with back stack, resizable sidebar, phase-tracker auto-hide toggle, and full i18n coverage for shortcut labels.

  **Pop-out preview.** A new "Pop out" button in the sidebar's Preview header spawns a small browser window (`/card-preview-popup`) that mirrors the currently hovered card via `BroadcastChannel` — Cockatrice-parity for moving the preview to a second monitor. The popup does not do its own Scryfall fetch; the main window ships the fetched detail on the channel so both surfaces render the same content without racing. A heartbeat/watchdog pair distinguishes "quiet" from "disconnected" so the popup flips to a dimmed "Reconnecting…" state (without closing) when the main window refreshes, and pulls back once broadcasts resume.

  **Image / Text / Both view.** The Preview header gains an icon-only segmented control matching Cockatrice's three view modes. Selection persists globally in `localStorage`. In "both" mode the sidebar stacks image over text; the popup uses explicit `vh`-based slots so a long oracle can never push the image off-screen.

  **Related-card navigation with back stack.** `CardRelatedLinks` now renders inside the popup as well, and clicking a link swaps the preview to that card. The sidebar's related-link override is now a stack so chains (card → token → combo piece) can be walked; a `← Back to {previous card}` button appears at the top of the text pane in both surfaces and pops one entry at a time. Hovering a different card in the main window resets the stack. Popup navigation posts back to the main window so both surfaces stay in sync (no independent popup state to drift).

  **Resizable sidebar.** A new `SidebarResizer` drag handle resizes the right rail; width persists across sessions via `useSidebarWidth` and drives the game grid's `--sidebar-width` column.

  **Phase tracker auto-hide toggle.** The phase tracker's auto-hide behaviour is now user-controllable via a new toggle (default: pinned).

  **Fallback card art sizing.** The "Hover a card" placeholder in the popup now uses the same `aspect-[5/7]` sizing rules as `CardImage` — filling the "both"-mode height slot or the full pane width in single-pane — instead of being capped at a fixed 320px.

  **Shortcut labels.** `ShortcutsTab.i18n.json` now covers all 71 default action IDs (was 14). Missing labels were rendering the raw `ShortcutsTab.action.game.*` key in the settings tab.

## 5.0.0

### Major Changes

- 4396583: Ground-up UI revamp ("sonic"): a new visual system, a rewritten game board and navigation, plus a full deck editor, private chats, in-game context menus, and a greatly expanded shortcut system.

  **New styling engine and theme.** MUI's `ThemeProvider` / `CssBaseline` and `material-theme.ts` are gone; Tailwind CSS 3.4 (+ PostCSS/autoprefixer) provides the styling layer, with a dark purple design-token palette (`styles/tokens.css` mapped to Tailwind utilities) and `lucide-react` iconography. The MUI components still in use are reskinned via `styles/mui-overrides.css`; `InputField`, `CheckboxField`, and `Toast` are now custom Tailwind components. The app is dark-only.

  **Tabbed top navigation.** A new browser-style `TopBar` derives tabs from route + store state: a pinned Lobby tab plus tabs for joined rooms, active games, the open deck, shortcuts, and player chats. Closing a room/game tab sends the leave command; deck/shortcut/player tabs are sticky so open work survives navigation. An F5 refresh restores the last route via localStorage (MemoryRouter has no URL bar).

  **Game board rewrite.** The right-sidebar architecture (`RightPanel`, `CardPreview`, `GameLog`, `PhaseBar`, `TurnControls`) is deleted, replaced by the `PlayerBox` component tree with a `BattlefieldSidebar` right rail (hovered-card preview, player list, chat), a `PhaseTrack`, a rewritten arrow overlay, and a new pre-game `GameLobby` (deck picking from `.cod`, ready/host controls, spectators). The chat log renders datatrice's new segmented log entries with per-token styling and tone-based coloring. New in-game affordances: drag **drop hints** (the target snap cell highlights during a drag, scoped to the board you're over), an optional **snap-grid** overlay toggle, battlefield card **transform/flip-face** support, `ZoneRevealDialog` / `IncomingRevealDialog` / `LibrarySearchDialog`, and a middle-click big-card zoom.

  **In-game context menus.** A portal-based `ContextMenu` (dividers, checkable items, shortcut hints, nested submenus) is wired across cards, the battlefield/library/graveyard/hand/exile zones, player seats, and the player list — card actions, move-to-zone, counters, P/T, flip, clone, peek, attach, and moderation/seat actions.

  **Full deck editor.** `features/decks` is net-new (the previous page was a stub): a card-search editor backed by Scryfall (read-through Dexie cache, new `scryfallCache` table in DB v4), `.cod` XML parse/serialize with autosave to servatrice, mana-curve/type/color breakdowns, printings, pricing with TCGplayer buy links, Commander bracket assessment, import from decklist text, and an export modal. Decks are cached in-memory across tab switches; the My Decks card/list view mode persists to localStorage. The deck route is now `/deck/:deckId` (was `/deck`).

  **Related cards.** `CardRelatedLinks` shows a card's other faces, tokens, meld pieces, and combo pieces (from Scryfall `card_faces`/`all_parts`) in the right-rail preview, the big-card zoom, and the deck editor's card detail modal — with add-to-deck affordances where applicable.

  **Private chats.** The player profile page is now a two-column layout with a private-chat panel driven by `Command_Message` / `Event_UserMessage`. Chats open from a right-click `UserActionsMenu` on any username (chat messages, player lists); open conversations persist as sticky TopBar tabs, and a global `PrivateMessageNotifier` pops a toast for new inbound messages (suppressed while viewing that sender).

  **Keyboard shortcuts.** Default game shortcuts grow from 16 to 71 actions, mirroring Cockatrice desktop where browser-safe (untap-all is `Ctrl+U`, not F5; other Chromium-reserved keys rebound). Coverage spans phases/turn, draw/mulligan, zone views, P/T deltas, card counters, selection, clone/flip/peek/attach, arrows, tokens, and deck-editor/room bindings. A new `/shortcuts` page (from the account menu) shows visual keycaps.

  **Fixes** from play-testing: battlefield drag/move correctness backed by datatrice's new optimistic-move handling (no flicker/revert), big-card preview rework, `.cod`/decklist parser hardening (cards without UUIDs still resolve and price), Chrome autofill styling, and reveal/search dialog behavior.

  **Breaking changes:** the deck editor route moved to `/deck/:deckId`; the light MUI theme is gone (dark purple only); the in-game right-sidebar layout is replaced wholesale; several shortcuts differ from Cockatrice desktop; the deck editor calls Scryfall and links to TCGplayer.

### Patch Changes

- Updated dependencies [4396583]
- Updated dependencies [4396583]
  - @cockatrice/datatrice@4.4.0
  - @cockatrice/sockatrice@4.2.0

## 4.1.8

### Patch Changes

- 1aa18d0: Extend the bulk card-action surface to drag-moves, P/T, annotation, and counters.

  `request.game.*` gains four more multi-card commands (one file each, in
  `commands/game/bulk/`): `bulkSetPT`, `bulkSetAnnotation`, `bulkIncCardCounter`, and
  `bulkSetCardCounter`. Each batches one per-card command into a single
  `CommandContainer` and judge-wraps per owner, matching the existing bulk commands.

  webatrice now routes these through the selection instead of acting on one card:

  - **Drag-and-drop** — every drop kind (battlefield reposition, hand/stack/popup
    reorder, and cross-zone) moves the whole selection via `bulkMove`. The dragged
    card alone is the unchanged single-card case.
  - **Set P/T** and **Set annotation** (card menu) apply the entered value to every
    selected card.
  - **Counters** — the inline +/- delta and the "Set counter" prompt apply across the
    selection.

  A multi-selection only takes effect when the acted-on card is part of it; otherwise
  each action behaves exactly as before on the single card.

- fd8aea4: Make the card drag preview match the resting card.

  While dragging, the floating preview rendered only the card image and ignored
  tapped state. It now reuses the resting slot's presentation: `CardSlotContent` is
  extracted from `CardSlot` and shared with `CardDragOverlay`, so the preview shows
  the same name, P/T, owner/annotation pill, and counters, and stays rotated 90°
  when the dragged card is tapped.

- 1aa18d0: Consume the bulk card-command surface from sockatrice instead of local dispatchers.

  The local `bulkCardActions.ts` and `moveTarget.ts` utils are removed; the card context
  menu and double-click tap now call `webClient.request.game.bulkTap` / `bulkFlip` /
  `bulkDoesntUntap` / `bulkPeek` / `bulkMove`, and `moveTargetPlayerId` is imported from
  `@cockatrice/sockatrice` (used by drag-and-drop and the move-to-library dialog).
  `SelectedCard` aliases sockatrice's `CardLocation`. Zone-name references now import
  `ZoneName` from `@cockatrice/sockatrice`. No user-facing behavior change — single and
  multi-card Tap / Doesn't Untap / Flip / Peek / Move still produce one atomic command
  per gesture, judge-wrapped for foreign owners.

- Updated dependencies [1aa18d0]
  - @cockatrice/datatrice@4.3.0

## 4.1.7

### Patch Changes

- 698d8c4: Animate battlefield cards with the Card Preview's 3D flip when they are turned face-up/face-down.

  The `rotateY` flip (with its mid-flip scale dip) previously lived only in the right-sidebar Card
  Preview. It is now extracted into a shared `src/styles/card-flip.css` (neutral `cardflip` classes:
  resting `--front`/`--back` plus one-shot `--animate-to-front`/`--animate-to-back` keyframes), imported
  once via `index.css`. Both `CardPreview` and `CardSlot` consume it.

  `CardSlot` now renders both faces (image front + face-down back) inside a `perspective` frame so the
  flip reveals the other side. A small guard in `useCardSlot` adds the animate class only after
  `card.faceDown` actually changes, so the keyframe plays on real flips (both directions) without every
  slot spinning on initial board render. Honors `prefers-reduced-motion`.

- b2a9b58: Reveal face-down cards through the flip command so they render after resuming a game.

  The card context menu's "Face Up/Face Down" toggle sent setCardAttr(AttrFaceDown), whose
  Event_SetCardAttr carries no card identity. After resuming an in-progress game the client has no
  local identity for a face-down card (the server sends face-down cards with an empty name, and the
  provider id is usually empty), so turning it face up that way left it with nothing to render and
  the image was blank. The toggle now uses Command_FlipCard, whose event reveals the card's
  name/providerId when it turns face up. The redundant separate "Flip" menu item (which already used
  the flip command) is removed, leaving the clearer "Face Up/Face Down" label as the single
  face-down toggle.

## 4.1.6

### Patch Changes

- e0a1d55: Refactor the game feature out of deep prop-drilling and into hook/context layers (no behavior change).

  `Game` previously threaded `gameId`, the hovered-card preview, local identity, and the entire
  dialog/menu state slice (~80 props across ~10 dialogs/menus) down through the tree. These are now
  sourced from focused contexts and hooks:

  - `GameIdContext` (`useGameId` / `useGameIdRequired`) provides the active game id once; ~18
    board/sidebar components and the dialogs read it from context instead of a prop.
  - `useLocalIdentity` consolidates `localPlayerId`/`isHost`/`isJudge`/`isSpectator`.
  - `CardPreviewContext` lifts the hovered-card preview so `RightPanel` no longer forwards it.
  - `GameDialogsContext` carries the dialog/menu state machine; the context menus and dialogs
    (roll-die, create-token, sideboard, reveal, game-info, deck-select, player menu) self-source and
    self-gate, rendering propless. Each dialog folds its own derived data (e.g. the sideboard's
    deck/sideboard cards, the reveal target list) in its own hook/selector.
  - `BoardCellContext` provides per-seat `{ playerId, mirrored, isLocal }` so `PlayerBoard`,
    `Battlefield`, `StackColumn`, `PlayerInfoPanel`, and `ZoneStack` stop forwarding seat identity.

  Re-render hygiene: the `useGameDialogs` return is memoized and the propless dialog/menu consumers
  are wrapped in `React.memo`, so they no longer re-render on every `Game` render (e.g. arrow-drag
  ticks). Shared helpers were extracted to remove duplication (`activePlayersOf`), and the
  context-menu hooks now treat an absent `gameId` as `undefined` rather than a `0` sentinel.

  Positional props (`playerId`, `zoneName`, a menu's target card/anchor, a popup's initial position)
  and the generic `@app/dialogs` (`PromptDialog`, concede `ConfirmDialog`s) are intentionally left as
  props.

- e0a1d55: Make the game dialog/menu memoization pay off during play, restore reveal seat order, and clean up
  context boilerplate (no behavior change).

  - Reveal-target dropdown and board layout now seat from datatrice's `seatedPlayersOf` /
    `getSeatedPlayers`, restoring server seat/join order (it had regressed to numeric-key order).
    `utils/activePlayers.ts` is removed in favor of the shared datatrice helper.
  - `useGameDialogs` action handlers no longer close over the whole `game`/`localPlayer`; they read
    the latest values from the store at call time. The hook now returns a stable `actions` object
    merged with the dialog state, so the propless `React.memo`'d dialogs and context menus stop
    re-rendering on every `Game` render (e.g. card moves, arrow-drag ticks) and only update when
    dialog state changes. The `GameDialogs` type is split into `GameDialogsState` &
    `GameDialogsActions` so the shape, the hook return, and the test no-op default stop being
    hand-synced.
  - A `createRequiredContext` factory replaces the duplicated throw-if-absent boilerplate in
    `BoardCellContext`, `GameDialogsContext`, `GameDialogActionsContext`, and `GameInteractionContext`.
    A shared `playerName(player)` helper unifies the `userInfo?.name ?? \`p${id}\``fallback used by
the reveal list, turn controls, and the game-info dialog.`GameInfoDialog`and`CardContextMenu`reuse`useCurrentGame`, and the dead `DeckSelectDialog` close prop is removed.

- 7e02622: Harden the game store against the Immer / protobuf-es hazard and optimize game-board rendering.

  - **Store (datatrice):** reducers across the games/rooms/server slices now clone-and-reassign protobuf-es messages instead of mutating them in place. Immer can't draft proto2 messages, so in-place writes (`counterSet`, `adjustMod`, `replayModifyMatch`, `playerPropertiesUpdated`, and the room/game list merges) went untracked, and several spreads dropped unset proto2 fields. Adds a `cloneWith` helper and a `dequal` dependency.
  - **Attachment selector:** `getAttachmentsByParent` returns a stable reference when the attachment graph is unchanged (reselect `lruMemoize` + `dequal`), so a single card mutation no longer rebuilds-and-re-renders the whole battlefield.
  - **Render (webatrice):** battlefield row/column card arrays are reference-stabilized, and `Battlefield`/`HandZone`/`PlayerList`/`PlayerInfoPanel` are memoized, so tapping one creature re-renders only that card's subtree instead of the entire board and sidebar.

## 4.1.5

### Patch Changes

- db03477: Let judges act on any player's cards, routing every action through Command_Judge.

  A judge can already join/create a game as judge, and drag opponents' cards, but
  the card context menu was hard-gated to owned cards. The writeable menu (play,
  move, tap, flip, face-down, doesn't-untap, P/T, annotation, counters, peek,
  attach) now opens on any card for a judge — parity with Cockatrice's
  `writeableCard = getLocalOrJudge()`.

  Because the per-card commands (`setCardAttr`, `flipCard`, `incCardCounter`,
  `setCardCounter`, `attachCard`, `revealCards`) carry no player id, a judge acting
  on a card they don't own now wraps the command in `Command_Judge(target_id=owner)`
  so the server executes it as the owner — exactly as Cockatrice's centralized
  `PlayerActions::sendGameCommand` does. `moveCard` is wrapped too (for correct
  forced-by-judge attribution and owner-context permission checks). Play is wrapped
  as well: a judge plays a foreign card onto its owner's table (the play path now
  targets the owner tree rather than the local player), matching Cockatrice — where
  play is gated only by `getLocalOrJudge()` with no extra restriction.

  The owner-routing and judge-wrap rules are applied uniformly across _every_
  interaction path, not just the card menu: drag-and-drop, multi-select bulk tap/move,
  double-click tap, double-click play, and the "Move to library at position…" dialog
  all resolve the move target via the owner tree and wrap foreign-card commands the
  same way. Own-card actions are unchanged and still sent bare.

## 4.1.4

### Patch Changes

- d382725: Make zone-view popups (graveyard / exile / library) full drag participants and
  route zone moves to the card's owner, matching Servatrice.

  Cards in a popup are now draggable — out to the battlefield, into another open
  popup, or reordered in place — and a popup is itself a drop target, so cards can
  be dragged into it. Moves into a non-table zone (graveyard, hand, exile, library)
  now target the card's owner tree rather than the acting player: a controlled
  opponent card sent to a non-table zone lands in the owner's zone, never a third
  party's, mirroring Servatrice's move rules (`server_abstract_player.cpp`). TABLE
  keeps cross-player targeting so giving a card to an opponent (a control-change)
  still works.

  The open "View library" popup now stays in sync with the deck: when a card
  leaves it the snapshot is pruned and re-indexed, and dragging within the popup
  reorders the library — both mirroring Cockatrice's live `ZoneViewZone`.

  Drag collision detection now respects the popup's stacking: because a zone-view
  popup floats above the board, a card dropped onto it routes into the popup's zone
  (rather than the board droppable underneath), and a card dropped on visible board
  lands there even when a popup overlaps elsewhere on screen.

## 4.1.3

### Patch Changes

- 609b97b: Size the hand zone proportionally to the board instead of a fixed 176px height.
  In all-hands (omniscient) games the inline hand previously consumed roughly half
  of each player's cell — in 3-player mode it dominated the battlefield. Each inline
  hand now takes 25% of its cell, leaving the battlefield ~75%, and the bottom hand
  bar scales with the board height (clamped so it stays usable on short/tall
  viewports). Hand cards already size to fill the zone, so they scale with it.

## 4.1.2

### Patch Changes

- dcfd99b: Render every seated player at once in an adaptive board grid that sizes itself
  to the player count: a lone player's battlefield fills the screen, 2-3 players
  stack vertically, and 4+ players form a 2-column grid that grows rows (2×2,
  2×3, …).

  The layout is a port of Cockatrice's `GameScene::rearrange()`: seated players
  sit in a cyclic ring in join order, the ring rotates so the local player anchors
  the bottom-left cell, and seats wind up the left column then down the right so
  the around-the-table order is preserved relative to you. Every row above the
  bottom is mirrored, and conceded players drop out of the grid. Hands show as a
  single bottom bar for the local player, switching to an inline hand per board
  when more than one hand is visible (omniscient games). This replaces the old
  two-slot board and its per-board player-swap dropdowns.

## 4.1.1

### Patch Changes

- 63e77cb: Fix the View Library flow so the deck's cards are actually revealed.

  Opening "View library…" now sends `Command_DumpZone` and consumes the
  `Response_DumpZone` card list the server returns to the requester, routing it
  into the store (new `ZoneEntry.revealedCards` with `zoneViewRevealed` /
  `zoneViewCleared` reducers and a `getRevealedCards` selector). The popup reads
  the revealed cards from the store and renders them face-up, and a Cockatrice-
  parity "Shuffle on close" checkbox (deck only, default on) sends
  `Command_Shuffle` when the view is closed.

  Also stops pre-bundling the `@cockatrice/*` workspace packages in webatrice's
  vite `optimizeDeps` so `npm run start` reliably reflects dependency rebuilds
  instead of serving a stale pre-bundle.

- Updated dependencies [63e77cb]
  - @cockatrice/sockatrice@4.1.0
  - @cockatrice/datatrice@4.2.0

## 4.1.0

### Minor Changes

- b44419f: Rubber-band multi-select on the battlefield, stack, hand, and open zone-view dialogs, with bulk tap/untap and move-to-zone.

  - Drag an empty-space box to select multiple cards; Ctrl/Shift adds to the current selection. Dragging over card art/text no longer triggers the browser's native text selection.
  - Hit-testing is scoped to the zone the drag started in (`[data-zone-box-select]` on the battlefield, stack, hand, and zone-view dialog body), so a drag in one zone never selects cards in another and drags inside a popup work correctly. The band overlay renders `position: fixed` above dialogs and is clamped to its origin zone so it never paints into neighboring zones.
  - Collapse-unless-selected governs every single-card interaction (click, double-click, drag-start, right-click): acting on a card outside the selection collapses to it; acting on a card already in the selection preserves it.
  - Bulk actions reach the existing card context menu — Tap/Untap uses Cockatrice's collective rule (untap-all only if every selected TABLE card is tapped, else tap all) and Move-to-zone groups by source and emits one `moveCard` per group.

## 4.0.10

### Patch Changes

- 17ea698: Pipeline and bundle cleanup:

  - Load the token library via a static `@app/services` import in the create-token dialog — the previous dynamic import was ineffective (the barrel is statically imported app-wide) and tripped a Vite build warning.
  - Split heavy third-party vendors into separate chunks so the entry bundle stays under the size-warning limit and vendor code caches across deploys.
  - Drop obsolete stub `@types` devDependencies (the real packages ship their own types) and repin `actions/cache` to a Node 24-compatible release ahead of GitHub's June 2026 Node 20 removal.

## 4.0.9

### Patch Changes

- 85b9e3c: Replace `src/server-props.json` with `public/version.txt`. The commit SHA is now written to a real static asset the deployed site exposes at `/version.txt`, and the in-app version footer fetches it at runtime via a new `useVersion()` hook instead of importing a bundled JSON. Restores the deploy smoke test's ability to verify which commit is actually live.

## 4.0.8

### Patch Changes

- c19c819: Hand and stack zones now support drag-and-drop reordering. Dragging a card within your hand or side-pile sends a same-zone `Command_MoveCard` with the target index, and a bright pale-yellow insertion bar lights up in the gap where the card will land — on the after-edge of the hovered slot when moving forward, on the before-edge when moving back. A new `cardMovedInSameZone` reducer handles the intra-zone splice without going through the cross-zone path, so no arrow sweep or attachment reparent fires on a simple reorder.

  Under the hood, `useGameDnd.handleDragEnd` is split into a `classifyDrop` dispatcher plus small `resolveTableGridX` / `sendMoveCard` helpers. The DndContext also gets a custom `collisionDetection` that prefers reorder-slot droppables over their enclosing zone — without it, a 64×88 stack slot loses dnd-kit's default IoU tiebreaker against the wider stack column whenever the 146×204 drag overlay is in flight, which is why stack reorders silently failed before this change.

## 4.0.7

### Patch Changes

- fa879b2: Untap-all now matches Cockatrice's wire protocol. Pressing F5 or double-clicking the Untap phase sends a single bulk `Command_SetCardAttr` with `card_id = -1` instead of one command per tapped card, so peers see every card untap in one frame and the chat log shows a single "untaps their permanents" line instead of N per-card lines. The inbound listener detects the bulk variant via `isFieldSet` (Servatrice omits `card_id` on the broadcast event for bulk operations) and applies the attribute to every card in the named zone in one reducer pass via a new `cardFieldsUpdatedBulk` action, so the local Webatrice UI now refreshes immediately on bulk untap without requiring a page reload.
- fa879b2: Consolidated all thin-scrollbar styling into a single reusable `.scrollable` class (in `styles/thin-scrollbar.css`) driven by two CSS custom properties — `--thin-scrollbar-color` and `--thin-scrollbar-gutter` — plus a `.no-gutter` modifier for elements that shouldn't reserve gutter space. Every scrolling container in the app now opts in via this class: the five game-area scroll regions (card preview back, game log, hand zone, stack column, battlefield), the in-game dialogs (zone view, sideboard, create-token), and every page-level scroll surface (app routes, account, server, login, room, logs, game selector, settings panel). The old `.overflow-scroll` utility class and its scattered per-component `scrollbar-width` / `scrollbar-color` / `::-webkit-scrollbar*` rules are gone — scrollbars are now thin, translucent, and consistent across the app, with stable gutter (no layout shift) on the elements that need it.
- fa879b2: Right-sidebar scrollbars are now stable and visually consistent. The card preview no longer scrolls at the container level — when the flipped backside has long oracle text, the scrollbar lives inside the back face only, so flipping back to the front never reveals a stray scrollbar over the card image. The in-game GameLog gains the same thin dark scrollbar treatment so the two stacked panels read as one surface.

## 4.0.6

### Patch Changes

- 5909c5b: Consolidated all thin-scrollbar styling into a single reusable `.scrollable` class (in `styles/thin-scrollbar.css`) driven by two CSS custom properties — `--thin-scrollbar-color` and `--thin-scrollbar-gutter` — plus a `.no-gutter` modifier for elements that shouldn't reserve gutter space. Every scrolling container in the app now opts in via this class: the five game-area scroll regions (card preview back, game log, hand zone, stack column, battlefield), the in-game dialogs (zone view, sideboard, create-token), and every page-level scroll surface (app routes, account, server, login, room, logs, game selector, settings panel). The old `.overflow-scroll` utility class and its scattered per-component `scrollbar-width` / `scrollbar-color` / `::-webkit-scrollbar*` rules are gone — scrollbars are now thin, translucent, and consistent across the app, with stable gutter (no layout shift) on the elements that need it.
- 5909c5b: Right-sidebar scrollbars are now stable and visually consistent. The card preview no longer scrolls at the container level — when the flipped backside has long oracle text, the scrollbar lives inside the back face only, so flipping back to the front never reveals a stray scrollbar over the card image. The in-game GameLog gains the same thin dark scrollbar treatment so the two stacked panels read as one surface.

## 4.0.5

### Patch Changes

- 9ad35fb: Arrow heads now have a thin black outline so they stay visible against same-colored cards, and all arrow heads render above all arrow lines so a crossing arrow body never obscures another arrow's head.
- 4773f73: Arrow interactions: targets now get a red outline on hover while drawing an arrow, matching the source card's outline so you can see exactly which card the arrow will land on. Arrows drawn from a card in hand to a card on the battlefield now actually create the arrow (in addition to playing the card from hand) — matching desktop Cockatrice behavior. Both right-click-drag and click-to-target paths are covered.
- 7abdc95: Card preview gains a flip-to-info view. An info icon in the top corner of the in-game card preview now flips the card around its vertical axis with a subtle scale dip, revealing Cockatrice-style attributes (Name, P/T, Cost, CMC, Identity, Colors, Type, Side, Layout) plus oracle text sourced from the local Dexie card database. The flipped state persists across hover changes; the preview pane itself scrolls when text is long (thin scrollbar), and the card image now sizes from the available container space rather than hardcoded pixels.
- a998d0e: Click a card to select it. Focused cards get a distinct blue outline and pin the right-sidebar CardPreview so you can move your mouse around without losing the preview. Works for cards in hand, on the battlefield (including attachments), on the stack, and inside library / graveyard / exile popups. Native focus model drives the behavior: clicking another card or anywhere outside clears the selection. Hovering a zone face (library / graveyard / exile) no longer flashes its top card into the preview pane — only cards themselves do.
- 48d5206: Player-targeted arrows now anchor to the rim of the life counter instead of its center, so the arrowhead points at the life circle rather than sitting on top of it. The line endpoint is pushed outward by the arrowhead's tip overshoot so the visual apex clears the rim cleanly. Card-targeted arrows are unchanged.
- 7112785: Player panel header is fully clickable: anywhere on the header opens the player dropdown (was previously only the name button), and the pointer cursor now covers the entire arrow-drop target area.
- 6c8484f: Arrows can now be drawn from a card to a player. The player info panel header acts as the drop/click target during a right-click-drag or pending arrow click; the rendered line anchors to the life counter. Several supporting fixes were needed to make the round-trip work:

  - proto2 field presence: `Command_CreateArrow` now omits `targetZone`/`targetCardId` for player targets so Servatrice routes the command via `has_target_zone()`/`has_target_card_id()` (omitting → player) rather than treating the empty defaults as a card lookup.
  - Live `arrowCreated` reducer assigns the raw `ServerInfo_Arrow` proto into the store instead of `{ ...arrowInfo }`. Spreading a bufbuild proto2 message drops unset optional fields entirely, which caused live player-targeted arrows to land in state without `targetZone`/`targetCardId` and silently fail to render until the next game-state refresh.
  - The cardMoved arrow-cleanup sweep now only runs on actual cross-zone moves, so repositioning a card within the battlefield no longer locally deletes its attached arrows.

- 7ba0317: Removed the right-sidebar "Rotate 90°" button. The toggle was a CSS `transform: rotate(90deg)` on the whole board and was mis-attributed to desktop's `Player::actRotateLocal` — that desktop action actually rotates **player seating order**, which Webatrice already exposes via the slot-A/slot-B player dropdowns. The board no longer spins.
- 6cc2d6f: Arrows created from the Cockatrice desktop client now render with a visible line, not just the arrowhead. Cockatrice's C++ color helper omits the alpha field on the wire, which bufbuild surfaces as `0`; the overlay now treats unset alpha as fully opaque.

## 4.0.4

### Patch Changes

- 6e253cb: Render both player hands when the game's `spectators_omniscient` flag is on. Seated players continue to see their own hand at the bottom and now also see the opponent's hand at the top; spectators see both hand zones (previously they saw none). Hand zones render upright in both slots — no rotation — so all card art is readable from the viewer's perspective. The grid layout collapses cleanly when one or both hands are hidden.

## 4.0.3

### Patch Changes

- 0509fcf: Battlefield scrolling and arrow anchoring improvements: stack columns now scroll vertically when card count overflows the available height, the three battlefield lanes for one player share a single horizontal scrollbar (so columns stay aligned across rows instead of drifting independently), and the arrow overlay re-anchors in real time on any scroll via a capturing scroll listener on `window` (rAF-coalesced).
- 0509fcf: The player name in each side's info panel is now the dropdown for choosing which player occupies that slot. Clicking the name (with a caret affordance beside it) opens a menu of all players in the game; the previous standalone slot-selector dropdowns above the board have been removed.
- 0509fcf: Fix four related player-slot issues in the game view:

  - A lone player (e.g. host who readies before anyone joins) no longer renders on both sides of the board. Slot B stays empty until a second player is seated, and the board grid drops the hand-zone row so the battlefield fills the space.
  - Slot defaults now follow the order players joined, not numeric `playerId` order.
  - The hand zone no longer renders for spectators (it's the local-player's hand UI; spectators are always viewing someone else).
  - Selecting a player who is already in the other slot now swaps the two slots instead of collapsing both onto the same player.

- 0509fcf: Themed permanent scrollbars on battlefield, hand, and stack zones. Horizontal scrollers use `overflow-x: scroll` so the thin themed scrollbar is permanent — no layout shift on overflow toggle. The stack column uses `overflow-y: auto` + `scrollbar-gutter: stable both-edges` so reserved gutters stay symmetric and cards remain visually centered. Stack column widened to 96 px (1.5× the card width, matching Cockatrice's `StackZone::boundingRect`); player board grid track updated accordingly. Hand zone moves horizontal padding onto the inner scroll container so the scrollbar spans the full width.

## 4.0.2

### Patch Changes

- 3fddac1: Fix: right-click-dragging an arrow between cards no longer opens the target card's context menu on release. The post-mouseup `contextmenu` suppression now runs in the capture phase and calls `stopPropagation()`, so the event is intercepted before React's delegated root listener can open the card menu.
- d075da6: Drag-start latency fixes for the game board:

  - Left-click drag activates on the first pointermove (`distance: 0`) — eliminates the perceptible "dead zone" between mousedown and drag preview, while pure clicks (zero-motion press→release) still flow through to the card click handler. The previous `{ distance, delay, tolerance }` combined constraint was inadvertently canceling fast-flick drags before they could activate.
  - `<img draggable={false}>` + `user-drag: none` on `.card-slot` and `.card-slot__image` suppress the browser's native HTML5 image-drag that was producing a "no-drop" cursor during the pre-activation window.
  - `DragOverlay` snap-back animation disabled (`dropAnimation={null}`).
  - `CardSlot` split into a thin wrapper (owns the dnd-kit context subscription via `useDraggable`) and a memoized `CardSlotContent` inner (renders the image, name/annotation overlay, P/T, counters). On drag activation, the wrapper re-renders but the inner content skips for cards whose visual state didn't change — meaningful reduction in React commit work with ~60 cards on a typical board.
  - Right-click arrow drag threshold `ARROW_DRAG_THRESHOLD_PX` set to 4 (now independent from the left-click sensor distance, which has different ergonomics).

- 0150bd0: Game feature cleanup — collapse over-engineered state and prop drilling, no behavior change:

  - `useGameArrowInteractions`: `pendingArrow` and `pendingAttach` merged into one `Pending` discriminated union; the ref-flag + always-on `contextmenu` listener replaced by a one-shot `{ once: true }` listener registered at right-drag mouseup.
  - `useGameDnd`: removed the `activeCard` state mirror, `handleDragStart`, and `handleDragCancel`. `<CardDragOverlayHost>` reads the active draggable from dnd-kit's own context via `useDndContext()`.
  - New `GameInteractionContext` carries the 6-handler bag (`onCardHover`, `onCardClick`, `onCardContextMenu`, `onCardDoubleClick`, `onZoneClick`, `onZoneContextMenu`). `PlayerBoard`, `Battlefield`, `BattlefieldStackColumn`, `HandZone`, `StackColumn`, `PlayerInfoPanel`, and `AttachmentStack` stop forwarding these as props. Context value is memoized so existing `memo()` boundaries (AttachmentStack, BattlefieldStackColumn) still skip re-renders. Slot-specific handlers (`onPlayerContextMenu`, `onHandContextMenu`) remain explicit props.
  - `attachmentSlotLayout(N, index)` added to `gridMath.ts`; `AttachmentStack` becomes a thin render loop instead of duplicating parent/child positioning math inline.

- ff262a9: Game board: reduce drag-time re-renders by memoizing `BattlefieldStackColumn` and `AttachmentStack`, stabilizing `BattlefieldRow`'s droppable data, and collapsing the per-card inline callback wrappers in `Game`, `HandZone`, and `AttachmentStack` to bare references via a unified `CardSlot` handler signature `(ownerPlayerId, zone, card[, event])`. Also: extract battlefield grid math out of `playCard`, `useBattlefield`, `useGameDnd`, `BattlefieldStackColumn`, and `AttachmentStack` into `gridMath` (new helpers: `getStackColumn`, `getSubPosition`, `gridXFromColumn`, `nextAvailableColumn`, `attachmentStackFactor`, `effectiveCardDimensions`, `roundPercent`).
- f27a236: Stack zone now behaves like the other zones: cards on the stack are real `CardSlot`s, so right-click opens the card context menu, they can be arrow sources and targets, they emit hover/click/double-click into the shared `GameInteractionContext`, and they are draggable. The stack column itself is also a drop target — drag a card from hand or battlefield onto the stack to move it there (`moveCard` with `targetZone=STACK`). The drop zone is gated on `canAct`, so the opponent's stack does not light up.

## 4.0.1

### Patch Changes

- 2d235dc: Consolidated E2E docker infrastructure across the monorepo:

  - **Shared compose stack.** E2E docker stacks merged into a single `docker/servatrice/` directory at the monorepo root. Each package keeps only a tiny per-package env file (compose project name + host port) and invokes the shared compose via `docker compose --env-file <pkg>/.env.e2e -f ../../docker/servatrice/docker-compose.e2e.yml ...`. One servatrice image tag, one schema, one ini.
  - **`servatrice.sql` from the image.** The init SQL now comes from the pinned `ghcr.io/cockatrice/servatrice` image (extracted by a `servatrice-sql` sidecar into a shared volume mounted at `/docker-entrypoint-initdb.d/`) instead of the Cockatrice submodule. Image tag is the single source of truth — schema and binary can't drift. The submodule still materializes `libcockatrice_protocol/` for proto generation.
  - **Image tag in env.** The servatrice image tag moved out of `docker-compose.e2e.yml` into the root `.env.e2e` (substituted via `${SERVATRICE_IMAGE}`). Bumping the Servatrice release is now a one-line edit at the monorepo root.
  - **Env files at package root.** Per-package env files moved from `packages/<pkg>/e2e/docker/.env` to `packages/<pkg>/.env.e2e`. The `.env.e2e` suffix (not plain `.env`) prevents Vite/vitest from auto-loading the compose vars during dev/test/build.

  After pulling, run `docker volume prune` once to clean up the old project-prefixed volumes (`webatrice-e2e_webatrice_e2e_mysql`, `sockatrice-e2e_cockatrice_e2e_mysql`); the new stacks use `*_mysql_data`. The shared ini sets `maxnamelength=16` (was 12 for Sockatrice) — Sockatrice's 10-char generated usernames still fit, no behavioral change.

- ecdcb35: Country flag SVGs now come from the `flag-icons` npm package instead of the `vendor/cockatrice` submodule. Refresh with `npm update flag-icons` — no submodule bump required.
- Updated dependencies [73513b3]
  - @cockatrice/datatrice@4.1.0

## 4.0.0

### Major Changes

- **Joined the unified monorepo release flow.** Webatrice now lives at `packages/webatrice/` alongside `@cockatrice/sockatrice` and `@cockatrice/datatrice`, with all three linked at v4.0.0 via [Changesets](../../.changeset/README.md). Subsequent changes that touch any of the three bump all three to the next shared version.
- **Versioning is now Changesets-driven.** The previous manual `npm version` bump in [`release.yml`](../../.github/workflows/release.yml) is gone; Changesets writes the version into `packages/webatrice/package.json` via the "Version Packages" PR. The downstream build / tarball / GitHub Release / deploy pipeline is unchanged in shape but reads the version from the manifest and tags releases as `@cockatrice/webatrice@<version>` to match the libraries' tag format.
- **Webatrice stays private.** Not published to GitHub Packages or any other registry; tarball-on-Release for `deploy.yml` remains the only distribution channel. Changesets honors `private: true` + `privatePackages.version: true` to version + tag without publishing.

### Notes

- Root manifest is now `cockatrice-web-stack` (private, version 0.0.0) — a thin orchestration package that owns `workspaces`, the shared `prepare` (submodule init + sockatrice codegen + husky), and a few cross-workspace convenience scripts. All app-specific scripts, dependencies, browserslist config, and configuration files now live under `packages/webatrice/`.
- Husky pre-commit hook updated to invoke `npm run -w @cockatrice/webatrice translate` and stage `packages/webatrice/src/i18n-default.json`.
