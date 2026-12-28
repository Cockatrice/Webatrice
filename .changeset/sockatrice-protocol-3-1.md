---
'@cockatrice/sockatrice': minor
---

Use the Cockatrice 3.1.2 protocol bindings. `PROTOCOL_VERSION` stays at 14.

- Moderator commands now cover card-art rules, `getUserSessions`, `getUserAlts`, `getModeratorLastLogins`, `removeUserAvatar` and the moderation queue (`reportList`, `reportAssign`, `reportResolve`, `reportUserInfo`, `reportStats`, `replayDownloadByGameId`).
- Admin commands add `resetUserPassword` and a `shouldBeDeveloper` flag on `adjustMod`.
- The new `request.developer` scope exposes `getServerStats` and `viewLogHistory` through `ProtobufService.sendDeveloperCommand`.
- Session commands add `report`, `reportMyList`, `reportDetails`, `reportAddComment`, `setCardArtParams`, deck share links and public decks. `deckUpload` accepts `isPublic` and `colorIdentity`.
- Game commands add `setPlaymat`. Sockatrice also registers `Event_GameLogNotice`.

The new `IWebClientResponse.developer` scope and `commandFailed` callbacks are optional. Session, admin and moderator handlers accept `commandFailed(command, responseCode, target, failure?, requestId?)`. The developer handler omits `requestId`. Developer `viewLogHistory` failures go to `moderator.commandFailed`. The command names are typed by `SessionCommandName`, `AdminCommandName`, `ModeratorCommandName` and `DeveloperCommandName`.

`report`, `reportAddComment` and `setCardArtParams` accept optional success callbacks (`onSubmitted`, `onAdded` and `onSuccess` respectively) and `onFailure(responseCode)`. `resetUserPassword` accepts `onReset(userName, temporaryPassword)` and `onFailure(responseCode, failure?)`. Only the caller receives the temporary password.

Update `ISessionResponse.loginFailed` to accept an optional `WebsocketTypes.LoginFailure` object. Read `failure?.responseCode` for a server rejection, including `RespPasswordChangeRequired` and `RespServerFull`. A local failure may have no response code.
