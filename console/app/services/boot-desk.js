import Service, { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { debounce, cancel } from '@ember/runloop';
import { debug } from '@ember/debug';
import { deskElement, isDeskBusy, isGeneralTitle, measureDesk } from '../utils/boot-desk';
import { storedLocale } from '../initializers/load-intl-polyfills';

/** localStorage key lib/boot-screen/boot-head.js reads. */
export const STORAGE_KEY = 'fleetbase:boot-desk';

/** Pages kept, newest first. */
export const MAX_DESKS = 6;

/** A page is measured once it has been still for this long, in ms. */
export const SETTLE_DELAY = 2000;

/** How often a page that is still loading is looked at again. */
export const MAX_TRIES = 6;

/** The start screen's words, translated ahead: its own file knows English only. */
const WORDS = [
    'opening',
    'still',
    'modules',
    'slow',
    'slowFiles',
    'slowModule',
    'slowServer',
    'offline',
    'offlineRetry',
    'offlineNow',
    'offlineDesk',
    'failedFile',
    'failedFileBody',
    'failed',
    'failedBody',
    'skip',
    'reload',
    'retry',
    'show',
    'hide',
    'ready',
    'files',
    'module',
    'account',
    'workspace',
    'page',
    'signin',
];

/**
 * Keeps a drawing of the pages last open on this computer, which the next start shows while
 * the console loads. It belongs to the signed-in person: signing out, or somebody else
 * signing in, removes it.
 */
export default class BootDeskService extends Service {
    @service router;
    @service session;
    @service intl;
    @service universe;

    storage = window.localStorage;
    #timer = null;
    #tries = 0;
    #themes = null;
    #isStarted = false;

    /** Starts keeping pages. Called once, by the `boot-desk` instance initializer. */
    start() {
        this.#isStarted = true;
        this.router.on('routeDidChange', this.schedule);
        window.addEventListener('resize', this.schedule);
        this.universe.on('user.deauthenticated', this.forget);

        this.#themes = new MutationObserver(this.schedule);
        this.#themes.observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });
    }

    willDestroy() {
        super.willDestroy(...arguments);
        cancel(this.#timer);
        if (!this.#isStarted) {
            return;
        }
        this.router.off('routeDidChange', this.schedule);
        window.removeEventListener('resize', this.schedule);
        this.universe.off('user.deauthenticated', this.forget);
        this.#themes.disconnect();
    }

    get userId() {
        const { user } = this.session.data.authenticated;
        return user ? String(user) : null;
    }

    schedule = () => {
        this.#tries = 0;
        this.#wait();
    };

    #wait() {
        this.#timer = debounce(this, this.tryCapture, SETTLE_DELAY);
    }

    read() {
        try {
            const saved = JSON.parse(this.storage.getItem(STORAGE_KEY));
            return saved?.v === 1 && Array.isArray(saved.desks) ? saved : null;
        } catch {
            return null;
        }
    }

    write(saved) {
        try {
            this.storage.setItem(STORAGE_KEY, JSON.stringify(saved));
        } catch (error) {
            // Full or unavailable. An old drawing would be wrong, so none is kept.
            debug(`[boot-desk] Not kept: ${error.message}`);
            this.forget();
        }
    }

    /** Removes everything kept. */
    forget = () => {
        cancel(this.#timer);
        try {
            this.storage.removeItem(STORAGE_KEY);
        } catch {
            // Storage unavailable: nothing is kept either.
        }
    };

    /** A page that cannot be measured costs the next start its drawing, and nothing else. */
    tryCapture() {
        try {
            this.capture();
        } catch (error) {
            debug(`[boot-desk] Not measured: ${error.message}`);
        }
    }

    /** Measures the page on screen and keeps it. */
    capture() {
        const root = deskElement();
        if (!root || document.visibilityState === 'hidden') {
            return false;
        }

        if (isDeskBusy(root)) {
            if (++this.#tries < MAX_TRIES) {
                this.#wait();
            }
            return false;
        }

        // A public page (tracking, an invitation) is not a desk, whoever opens it.
        const isSignIn = root.matches('.fb-auth-shell');
        const route = this.router.currentRouteName ?? '';
        if (isSignIn ? route !== 'auth.login' : !route.startsWith('console.') || !this.userId) {
            return false;
        }

        // Past the first question it is one person's: the next start asks the first again.
        if (isSignIn && root.querySelector('.fb-auth-who')) {
            return false;
        }

        const page = measureDesk({ root, isPublicTitle: this.isPublicTitle });
        if (!page) {
            return false;
        }

        const user = isSignIn ? null : this.userId;
        const path = window.location.pathname.replace(/(.)\/+$/, '$1');
        const theme = document.body.dataset.theme === 'light' ? 'light' : 'dark';
        const before = this.read()?.desks.filter((desk) => desk.user === null || desk.user === this.userId) ?? [];
        const isSame = (desk) => desk.path === path && desk.narrow === page.narrow && desk.user === user;
        const desk = { path, user, theme, name: isSignIn ? null : this.pageName, ...page };
        this.write({
            v: 1,
            lang: storedLocale(this.storage) ?? 'en',
            words: this.words,
            desks: [desk, ...before.filter((item) => !isSame(item))].slice(0, MAX_DESKS),
        });

        return true;
    }

    get workspace() {
        return getOwner(this).lookup('service:workspace');
    }

    get words() {
        const words = {};
        for (const key of WORDS) {
            const id = `boot.${key}`;
            // Each place for a value stays in: the start screen fills them in itself.
            words[key] = this.intl.t(id, { page: '{page}', name: '{name}', seconds: '{seconds}', done: '{done}', total: '{total}' });
        }
        return words;
    }

    /** The page's name for "Opening …", or null when its title names a record. */
    get pageName() {
        const tab = this.workspace.activeTab;
        const isOwn = tab?.route && tab.route === this.router.currentRouteName;
        if (isOwn && isGeneralTitle(tab.title, tab.route, tab.module)) {
            return tab.title;
        }
        return tab?.module && isGeneralTitle(tab.module, tab.route) ? tab.module : null;
    }

    isPublicTitle = (title) => {
        const tabs = this.workspace.tabs.filter((tab) => tab.title === title || tab.module === title);
        return tabs.length > 0 && tabs.every((tab) => isGeneralTitle(title, tab.route));
    };
}
