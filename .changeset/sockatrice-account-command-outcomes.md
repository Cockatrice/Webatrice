---
'@cockatrice/sockatrice': minor
---

Account commands now report outcomes and send requests in the format Servatrice expects.

- `accountEdit(params, onEdited?, onFailure?)` takes a params object and leaves omitted fields unset,
  so an edit without `passwordCheck` no longer fails with `RespWrongPassword`. The positional
  `accountEdit(passwordCheck, realName?, email?, country?)` form is deprecated but still works. It now
  treats an empty `passwordCheck` as absent.
- `accountPassword(oldPassword, newPassword, onChanged?, onFailure?)` sends a verifier for
  challenge-response servers, a salted hash for servers that support only the older hashing
  protocol, or the new password in plaintext otherwise. Its `Promise` rejects if credential
  preparation fails. The `accountPassword(oldPassword, newPassword, hashedNewPassword)`
  form still works, sends the non-empty credentials as given, returns `void`, and is deprecated.
- `accountPassword` does not send desktop's `Command_RequestPasswordSalt` pre-check, so an account
  without a stored salt is reported by the password command itself rather than before it is sent.
- `accountImage(image, onChanged?, onFailure?)`.
- Each `onFailure(responseCode, failure?)` also receives the transport `CommandFailure` (timeout,
  lost connection, not sent) when the server never answered.
- `ISessionResponse.accountActivationFailed` takes an optional `CommandFailure`, and the developer
  `viewLogHistory` reports failures through `moderator.commandFailed` like the moderator family.
- `WebClient.serverSupportsPasswordHash` records the identification capability, and
  `ISessionResponse.updateInfo` receives it as a new optional third argument (absent = unknown).
  Existing two-argument `updateInfo` handlers still work.
