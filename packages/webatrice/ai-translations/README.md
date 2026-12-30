# AI translations

These texts were translated by AI, not by a person. They fill gaps so that players see their own language where nobody has translated a text yet.

**How they are made.** One AI translates from our English, using a guide to the wording and Magic terms of that language. A second AI checks the result. A text goes in only when both are confident it is right. Anything doubtful stays in English. Nobody who speaks the language has checked them unless a line below says so.

- French (`fr.json`): December 2026. Reviewed in full by a second AI, with a last pass by a third for consistent terms. It also corrects mistakes in the French from Transifex and desktop.
- German (`de.json`): December 2026. Made and reviewed the same way, with corrections to the German from Transifex and desktop.
- Spanish (`es.json`): December 2026. Made and reviewed the same way, with corrections to the Spanish from Transifex and desktop. One Spanish for Spain and Latin America.
- Italian (`it.json`): December 2026. Made and reviewed the same way, with corrections to the Italian from Transifex and desktop.
- Brazilian Portuguese (`pt_BR.json`): December 2026. Made and reviewed the same way, with corrections to the Portuguese from Transifex and desktop.
- Dutch (`nl.json`): December 2026. Made and reviewed the same way, with corrections to the Dutch from Transifex and desktop.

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

It refuses the whole batch if any key is unknown, any text isn't valid ICU, its variables or tags differ from the English, or it changes the options of a `select`. It lists every problem, so fix those and run it again. It replaces earlier entries for the same keys and drops entries whose English has changed. Don't edit the language files by hand.

## Correct a wrong translation

For a wrong Transifex text, give the batch the text as it is now and the right one:

```json
{ "Common.action.save": { "wrong": "Sauver", "text": "Enregistrer" } }
```

The correction applies only while Transifex still says exactly that. Any change there wins again. Fix the text on Transifex too if you can, because that helps every later release.

For a wrong desktop text, list its key under `wrongOnDesktop` in [rules.json](../desktop-translations/rules.json) and run the desktop import again. Then add the right text here as part of a normal batch.

## Notes for translators

A translation can use `plural` or `select` on a variable where the English doesn't. `plural` needs the code to pass a number, and `select` needs the exact words the code passes, plus `other`.

The side bar is narrow. A `NavRail.place` label that is too long for it can hold a soft hyphen (U+00AD) where the word may break, as in the German "Wieder-holungen". The label then uses two lines, and screen readers get the plain word.
