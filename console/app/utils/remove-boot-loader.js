import bootReport from './boot-report';

/** The longest the start screen waits for the page under it, in ms. */
export const HANDOVER_LIMIT = 1500;

/** What a page that can be used looks like: the shell with its dock filled, a sign-in card, or the classic layout. */
const READY = '.fb-canvas-chrome .fb-dock-item, .fb-canvas-chrome .fb-dock-items > *, .fb-phone-tabbar, .fb-auth-card, .fb-onboard-shell, .next-view-container';

/** The parts whose place must match the drawing when it goes. */
const PARTS = '.fb-auth-card, .fb-window.is-framed, .fb-context-bar, .fb-canvas-center-slot > *, .fb-top-bar, .fb-dock, .fb-taskbar, .fb-phone-tabbar';

/** Looks in a row, a frame apart, at which the page must be the same size: a card still growing would be seen to. */
const STILL_LOOKS = 3;

/** Where the page's parts are, or null while it is not there yet. */
function pageShape() {
    const page = document.querySelector(READY);
    if (page === null || page.getClientRects().length === 0) {
        return null;
    }

    return [page, ...document.querySelectorAll(PARTS)]
        .map((part) => {
            const { left, top, width, height } = part.getBoundingClientRect();
            return [left, top, width, height].map(Math.round).join();
        })
        .join(' ');
}

/** The handover under way: `{ isWaiting, settle, cancel }`. */
let handover = null;

/**
 * Takes the start screen away.
 *
 * Routes call this before their page has rendered. The drawn start screen stays until the
 * page is on screen under it and has stopped changing size, so nothing blank and no jump
 * shows between the two. Without the drawn one (the plain message) it goes at once.
 *
 * @param {Object} [options]
 * @param {Promise} [options.settled] Also wait for this, e.g. the page's own transition
 * @param {Promise} [options.opened] There is no page yet, not even a frame for one: the limit
 *   only starts once this is done
 */
export default function removeBootLoader({ settled, opened } = {}) {
    const boot = window.fleetbaseBoot;
    const element = document.getElementById('boot-loader');

    if (!element) {
        return;
    }

    if (!boot?.drawn || typeof boot.leave !== 'function') {
        element.remove();
        return;
    }

    if (handover?.element === element) {
        // A page asking for itself: there is one now.
        handover.open();
        return;
    }

    let timer = null;
    let shape = null;
    let looks = 0;
    let deadline = Infinity;
    let isSettled = !settled && !opened;

    // A timer, not only frames: a tab in the background draws none.
    const check = () => {
        const next = isSettled ? pageShape() : null;
        looks = next !== null && next === shape ? looks + 1 : 1;
        shape = next;
        if ((shape !== null && looks >= STILL_LOOKS) || performance.now() >= deadline) {
            boot.leave();
            return;
        }
        timer = setTimeout(check, 16);
    };

    const settle = () => {
        isSettled = true;
    };

    const own = (handover = {
        element,
        isWaiting: Boolean(opened),
        open() {
            own.isWaiting = false;
            deadline = Math.min(deadline, performance.now() + HANDOVER_LIMIT);
            settle();
        },
        cancel() {
            clearTimeout(timer);
            handover = null;
        },
    });

    if (opened) {
        opened.then(own.open, own.open);
    } else {
        deadline = performance.now() + HANDOVER_LIMIT;
        settled?.then(settle, settle);
    }

    bootReport('page');
    timer = setTimeout(check, 0);
}

/**
 * Whether the start screen is still all there is to see, so an error belongs on it. It then
 * stays, instead of leaving for a page that will not come.
 *
 * @return {Boolean}
 */
export function keepBootLoader() {
    if (!window.fleetbaseBoot?.drawn || !document.getElementById('boot-loader') || (handover && !handover.isWaiting)) {
        return false;
    }

    handover?.cancel();
    return true;
}
