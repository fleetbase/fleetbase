# The start screen

What the console draws from the first response until the first page is there: the page last
open on this computer, in the right theme, with everything that is somebody's as grey bars.
It is written into `index.html`, so it does not wait for a style file or a script.

| File | Does |
| --- | --- |
| `boot-head.js` | Sets the theme. Turns the style file tags into a comment, because a style file in the head keeps the page blank until it has arrived |
| `boot-requests.js` | Asks the API for the engine list, the session, the user and so on while the scripts download. ember-core's `utils/early-response` hands the answers to who asks for them later |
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
  only what belongs to the person signed in. A page is kept under its address without the
  record's id (`/fleet-ops/:id`), so one order's details stand for every order's.
- **What is drawn:** the bars, the module's menu (expanded or as its strip of icons) and the
  page with its windows and sheets (a record's details, a new record's form). Another page of the
  module gets the bars and the menu; another module, the bars every module has and the outline
  of the menu, which opens in the same place.
- **Signed out**, the sign-in page is drawn the same way. Without a drawing, and for sign-up,
  invitations, consent and set-up, it is an outline of ember-ui's `Layout::AuthShell`: change
  `.boot-column` and `layout/auth.css` together.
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

## Asking early

The scripts take most of a start to download, and only then used to ask who is signed in.
`boot-requests.js` asks while they download, and leaves the answers in `window.fleetbaseEarly`,
by address. The `fetch` service, `fleetbaseApiFetch` and Ember Data's adapter each take one
instead of asking, once, when it is for the same token, came with success and is under two
minutes old. In any other case they ask as ever, so nothing here can be wrong, only unused.

- Ask here only for what every start asks for anyway, with the same address: a query makes it
  another one. An answer nobody takes is a request too many.
- Signed out it sends no header, so the browser does not ask permission (a preflight) first.
- It gets the API's address from `config/environment.js` (`bootConfig` in `index.js`).

## Working on it

`ember serve` writes these files into `index.html` only when that file is built: save
`app/index.html` to see an edit. Put `//` comments on lines of their own, they are stripped.

## Size

It is sent with every page, so keep it small: 27.2 KB, 7.6 KB compressed (brotli), on 2026-12-22.
`boot-head.js` also starts the download of the language in use, from the list of files
`lib/locale-files` adds to the page (1.2 KB, 0.5 KB compressed).
