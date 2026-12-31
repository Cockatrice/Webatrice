---
'@cockatrice/sockatrice': minor
'@cockatrice/datatrice': minor
---

TypeScript libraries can now re-export the `Actions` and `Selectors` of `server`, `rooms` and `games` with their inferred types, without error TS2883. Update both packages together for the complete fix. Existing types and runtime code are unchanged.

New type exports:

- `@cockatrice/sockatrice/types`: `AdminCommandName`, `CommandFailure`, `LocalLoginFailure`, `LoginSuccessContext`, `ModeratorCommandName`, `PendingActivationContext` and `StatusEnum`. `CommandFailure` and `StatusEnum` are types only here. Use `WebsocketTypes` for their values.
- `@cockatrice/datatrice`: `EventTime`, `JoinedGames`, `JoinedRooms`, `PrivateMessage`, `RoomsStateMessages`, `RoomsStateRooms`, `RoomsStateSortGamesBy`, `RoomsStateSortUsersBy`, `ServerLatency` and `ServerStateSortUsersBy`.
