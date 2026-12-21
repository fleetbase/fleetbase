# The start screen

What the console draws from the first response until the first page is there: the page last
open on this computer, in the right theme, with everything that is somebody's as grey bars.
It is written into `index.html`, so it does not wait for a style file or a script.

| File | Does |
| --- | --- |
| `boot-head.js` | Sets the theme. Turns the style file tags into a comment, because a style file in the head keeps the page blank until it has arrived |
| `boot-screen.css` | The start screen's own styles. The `--boot-*` colours are copies of ember-ui's `tokens.css` |
| `boot-screen.js` | Brings the style files back without holding up the page, draws, lets the browser paint one frame, then starts the scripts. Says what it waits for, and offers ways out |
| `app/services/boot-desk.js`, `app/utils/boot-desk.js` | Measure the page on screen once it is still, and keep it for the next start |
| `app/utils/remove-boot-loader.js` | Takes the start screen away once the page is under it and has stopped changing size |

## Rules

- **It may never stop the console.** An error, or a policy that blocks inline scripts, leaves
  the plain "Starting up..." message and the ordinary tags.
- **Nothing private is kept.** Text becomes a bar, unless it is one of the interface's own
  words. A title is kept only when every word is one of its route's. No numbers, no field
  values, no pictures but the console's logo. Signing out removes it all, and a start draws
  only what belongs to the person signed in.
- **Extensions need no change.** The drawing is measured from the page, whoever made it.
- `index.html` has two comments that end the ones these scripts open. Keep both, and put no
  other comment between the script and its end.

## Telling it what start-up waits for

```js
import bootReport, { waitToRetry } from '@fleetbase/ember-core/utils/boot-report';

bootReport('module', { name: 'Pallet', done: 7, total: 12 });
await waitToRetry(4000); // "Can't reach Fleetbase. Trying again in 4 seconds."
```

It answers with `fleetbase:boot-skip` ("Start without Pallet") and `fleetbase:boot-retry`.
Words are under `boot:` in `translations/`, and are kept with the drawing.

## Working on it

`ember serve` writes these files into `index.html` only when that file is built: save
`app/index.html` to see an edit. Put `//` comments on lines of their own, they are stripped.

## Size

It is sent with every page, so keep it small: 22.7 KB, 6.4 KB compressed (brotli), on 2026-12-21.
`boot-head.js` also starts the download of the language in use, from the list of files
`lib/locale-files` adds to the page (1.2 KB, 0.5 KB compressed).
