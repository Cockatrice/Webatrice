---
'@cockatrice/sockatrice': major
'@cockatrice/webatrice': patch
---

Update the protocol bindings and end-to-end test server to Cockatrice 3.1.2. The wire protocol stays at version 14, so Webatrice can still use Servatrice 3.0.

Several types in `@cockatrice/sockatrice/generated` now require additional properties, including `ServerInfo_Room.channelList` and `Event_ServerIdentification.supportsChallengeResponse`. If you construct messages as object literals, use `create(schema, fields)` from `@bufbuild/protobuf` to supply defaults for omitted fields.

Use `SERVATRICE_IMAGE=<image> npm run test:e2e` to test another release. Browser tests select features from the version the server advertises.
