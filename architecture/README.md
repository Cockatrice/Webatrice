# How Webatrice works

Home shows **Open** for rooms you already belong to and **Join** for the rest. Both buttons can take you to the same screen. **Join** needs a reply from Servatrice first.

[Joining a room](#joining-a-room) · [Package responsibilities](#package-responsibilities) · [Startup and storage](#startup-and-storage) · [Rendering the diagrams](#rendering-the-diagrams)

## Joining a room

Suppose you click **Join** for room 5. Two IDs matter here. The room ID tells Sockatrice which requests can share a result. The command ID identifies one exchange with the server.

![A new join uses a session command. A matching reply updates membership. An independent event updates the roster.](flow.png)

1. **Check membership.** On Home, [useOpenRoom](../packages/webatrice/src/features/server/useHome.ts) checks Redux. If room 5 is already joined, **Open** navigates straight to `/room/5`. Otherwise it calls `webClient.request.session.joinRoom(5)`.
2. **Share a pending request.** Sockatrice’s [joinRoom](../packages/sockatrice/src/commands/session/joinRoom.ts) sends `Command_JoinRoom` unless a join for that room is already pending. A second click shares the request. If the server’s [room list](../packages/sockatrice/src/events/session/listRooms.ts) already triggered an automatic join, the click marks that request as user-initiated.
3. **Match the reply.** [ProtobufService](../packages/sockatrice/src/services/ProtobufService.ts) assigns a `cmdId` and sends the session command over the WebSocket. The matching reply clears that command’s timer. On `RespOk`, Sockatrice clears the pending join. If `Response_JoinRoom` contains `roomInfo`, it calls `response.room.joinRoom(roomInfo, userInitiated)`. Without room information, membership stays unchanged and another click can send a fresh request.
4. **Update Home.** Datatrice’s [RoomResponseImpl](../packages/datatrice/src/api/RoomResponseImpl.ts) dispatches `joinRoom`. The [rooms reducer](../packages/datatrice/src/store/rooms/rooms.reducer.inline.ts) records the room, its games and players, and sets `joinedRoomIds[5]`. Home observes `JOIN_ROOM` and opens the room for a user request. A background join alone leaves Home in place. A [configured startup room](../packages/webatrice/src/features/server/useStartupRoom.ts) has its own navigation rule.

**Another player joins room 5.** Servatrice can send `Event_JoinRoom` independently of any request. Sockatrice matches its protobuf extension in the [room event registry](../packages/sockatrice/src/events/room/index.ts). The [event handler](../packages/sockatrice/src/events/room/joinRoom.ts) calls `response.room.userJoined` to update the roster. Your membership and current screen stay the same.

### If the room does not open

| What happened | What the client does |
|---|---|
| Servatrice thinks you are already in the room (`RespContextError`) | Sockatrice sends `Command_LeaveRoom` and immediately retries the session join once with a new command ID. It ignores the leave result. If the same error recurs, it reports `joinRoomFailed`. |
| Servatrice rejects the join for another reason | Sockatrice reports `joinRoomFailed` without retrying. |
| The transport is closed | Sockatrice reports `NotSent` immediately. |
| The server never replies | Sockatrice calls the registered failure handler with `Timeout` after **18 seconds** by default. Individual commands can [override the deadline](../packages/sockatrice/src/services/command-options.ts). |
| The connection resets | `resetCommands()` cancels the timers and reports `Disconnected` to registered failure handlers. Late replies to reset or expired commands are ignored. |

The [room list](../packages/webatrice/src/features/server/RoomsList.tsx) shows errors for user requests. The reducer skips background join errors. If the client is [already disconnected](../packages/sockatrice/src/commands/outlivedSession.ts) when a reset reports `Disconnected`, Sockatrice clears the pending join without reporting a room error.

Check the tests for [Home navigation](../packages/webatrice/src/features/server/Server.spec.tsx), [join recovery](../packages/sockatrice/src/commands/session/sessionCommands-simple.spec.ts), [message routing](../packages/sockatrice/src/services/ProtobufService.spec.ts) and [deadlines and resets](../packages/sockatrice/src/services/ProtobufService.outcomes.spec.ts).

## Package responsibilities

![Sockatrice carries commands, replies and events over WebSocket. The browser keeps application state and local data.](simple.png)

| Package | Where to make a change |
|---|---|
| [Webatrice](../packages/webatrice/src/) | React screens, navigation and browser persistence. UI hooks get the client through `useWebClient()` from `@cockatrice/datatrice/react`. Board components use [game command hooks](../packages/webatrice/src/features/game/components/ui/GameBoardCell/). App-specific types live in [`@app/types`](../packages/webatrice/src/types/). |
| [Sockatrice](../packages/sockatrice/README.md) | [WebClient](../packages/sockatrice/src/WebClient.ts), [commands](../packages/sockatrice/src/commands/), [event handlers](../packages/sockatrice/src/events/) and [WebSocket transport](../.github/instructions/sockatrice-transport.instructions.md). The build generates wire types from Cockatrice’s protocol and exports them at `@cockatrice/sockatrice/generated`. |
| [Datatrice](../packages/datatrice/README.md) | [Response handlers](../packages/datatrice/src/api/attachResponseHandlers.ts) translate inbound data into Redux actions. The library owns the normalized state types, reducers and selectors for `server`, `rooms` and `games`. |

![WebClientProvider connects Sockatrice to Datatrice’s handlers. Webatrice extends the Redux store and manages browser persistence.](detailed.png)

[DatatriceProvider](../packages/datatrice/src/react/DatatriceProvider.tsx) builds the in-memory store with [two Webatrice extensions](../packages/webatrice/src/store/index.ts). The `action` slice records the latest action for [useReduxEffect](../packages/webatrice/src/hooks/useReduxEffect.tsx), including the join that opens a room. The `shortcuts` slice tracks keybindings and recording. [WebClientProvider](../packages/datatrice/src/react/WebClientProvider.tsx) creates the Sockatrice client with handlers bound to that store.

**Leaving a game is different.** Servatrice removes the leaver from the broadcast list before sending `Event_Leave`. [useLeaveGame](../packages/webatrice/src/hooks/useLeaveGame.ts) sends the command and immediately dispatches `gameLeft` locally. Waiting for the event would leave the game tab open.

## Startup and storage

[Preflight](../packages/webatrice/public/preflight.js) checks the browser before [the entry module](../packages/webatrice/src/index.tsx) imports [the app](../packages/webatrice/src/boot.tsx). The main window starts reading settings and known hosts from [IndexedDB via Dexie](../packages/webatrice/src/services/dexie/DexieService.ts) as it mounts the providers. [BootSession](../packages/webatrice/src/BootSession.tsx) and the sign-in page share a [once-per-session check](../packages/webatrice/src/services/session/autoLoginGate.ts) for automatic login.

A returning player with Auto Connect and a saved login may see a [read-only Home preview](../packages/webatrice/src/features/server/ReconnectingHome.tsx) from localStorage. The buttons stay disabled. After login, the preview clears when the live room and user lists arrive and each pending automatic join succeeds or fails. The [storage guide](services.md#what-survives-a-reload) also covers recent decks, replay files and image caches.

**Downloading a route and running it happen separately.** The [production worker](../packages/webatrice/src/services/serviceWorker/worker.ts) fetches [JavaScript files](../packages/webatrice/scripts/service-worker-plugin.mjs) at installation, including code for screens the player has yet to open. Once Home is connected, [RoutePrefetch](../packages/webatrice/src/RoutePrefetch.tsx) schedules imports of [all lazy routes](../packages/webatrice/src/lazyRoutes.ts), including staff tools, for [idle time or a timer fallback](../packages/webatrice/src/utils/lazyRoute.ts). A player can also trigger an early editor import by focusing a [recent deck](../packages/webatrice/src/features/server/components/RecentDecks.tsx).

## Further reading

- The [services guide](services.md) lists external requests, the data sent and failure handling.
- The [dependency register](dependencies.md) covers package roles and trade-offs, including [our own controls](dependencies.md#our-own-controls).
- [Build and automation](automation.md) covers protocol generation, tests, [Dependabot](automation.md#dependabot), releases and deployment.

## Rendering the diagrams

Edit the Mermaid source for the [overview](simple.mmd), [package detail](detailed.mmd) or [room join](flow.mmd). Commit the matching PNG so readers can see it offline. From the repository root, run the [diagram scripts](../package.json) for all three or just the view you changed.

```sh
npm run diagram
npm run diagram:simple
npm run diagram:detailed
npm run diagram:flow
```

The scripts use `npx` to run Mermaid CLI with Puppeteer at 2× scale on white. They can download unpinned tools and a browser, so output may vary. Check labels and arrows at README width.

The committed PNGs were rendered separately from the npm scripts, using Mermaid 11.12.2 (`dist/mermaid.min.js`), a standalone Playwright 1.65.0, Chromium 158 and Liberation Sans. To reproduce the layout, initialize Mermaid with `startOnLoad: false`, await `mermaid.render(id, source)`, insert the returned SVG into a white page, await `document.fonts.ready` and capture the SVG element at device scale 2.
