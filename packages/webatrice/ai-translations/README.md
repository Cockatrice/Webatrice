# AI translations

These texts were translated by AI, not by a person. They fill gaps so that players see their own language where nobody has translated a text yet.

**How they are made.** One AI translates from our English, using a guide to the wording and Magic terms of that language. A second AI checks the result. A text goes in only when both are confident it is right. Anything doubtful stays in English. Nobody who speaks the language has checked them unless a line below says so.

- French (`fr.json`): started December 2026.

**When they are used.** For each text the app takes the first of these that exists:

1. our own translation from [Transifex](../public/locales/)
2. [desktop Cockatrice's translation](../desktop-translations/)
3. the AI translation here

So a new translation on Transifex replaces the AI one at the next download. Nothing here needs editing. Each entry keeps the English it was made from and stops being used when that English changes. The Transifex download never touches this folder, and these texts are never sent to Transifex.

## Add a batch

Write a JSON file from key to translation, with the keys as in `src/i18n-default.json` joined by dots:

```json
{ "Common.action.save": "Enregistrer" }
```

Then run this in `packages/webatrice`:

```sh
node scripts/add-ai-translations.mjs fr batch.json
```

It refuses the whole batch if any key is unknown, any text isn't valid ICU, or its variables, `select` options or tags differ from the English. It lists every problem, so fix those and run it again. It replaces earlier entries for the same keys and drops entries whose English has changed. Don't edit the language files by hand.

## Correct a wrong translation

For a wrong Transifex text, give the batch the text as it is now and the right one:

```json
{ "Common.action.save": { "wrong": "Sauver", "text": "Enregistrer" } }
```

The correction applies only while Transifex still says exactly that. Any change there wins again. Fix the text on Transifex too if you can, because that helps every later release.

For a wrong desktop text, list its key under `wrongOnDesktop` in [rules.json](../desktop-translations/rules.json) and run the desktop import again. Then add the right text here as part of a normal batch.

## Notes for translators

A translation can use `plural` on a variable where the English doesn't, but only if the code passes a number.
