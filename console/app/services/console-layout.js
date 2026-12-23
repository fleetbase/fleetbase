import Service, { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { tracked } from '@glimmer/tracking';
import window from 'ember-window-mock';
import { discardParkedSplitPane, isSplitPane } from '@fleetbase/ember-ui/utils/split-pane';
import { shellState } from '@fleetbase/ember-ui/services/shell';

/** The console shells: the Map-Canvas+ shell, and the classic header + sidebar fallback. */
export const LAYOUTS = Object.freeze(['canvas', 'classic']);

/** Canvas is the default for everyone; classic stays available per user until the new UI is adopted. */
export const DEFAULT_LAYOUT = 'canvas';

/** sessionStorage key of the `?layout=` override, which lasts for the browser session only. */
export const OVERRIDE_KEY = 'fleetbase:console-layout';

export function isLayout(value) {
    return LAYOUTS.includes(value);
}

/**
 * The `?layout=` value a transition carries, if any. Undeclared query params are
 * on `to.queryParams` for URL transitions; the URL itself is the fallback.
 */
export function layoutFromTransition(transition) {
    const fromParams = transition?.to?.queryParams?.layout;
    if (fromParams) {
        return fromParams;
    }

    const url = transition?.intent?.url;
    if (typeof url === 'string' && url.includes('?')) {
        return new URLSearchParams(url.slice(url.indexOf('?') + 1)).get('layout');
    }

    return null;
}

function readOverride(storage) {
    try {
        const value = storage.getItem(OVERRIDE_KEY);
        return isLayout(value) ? value : null;
    } catch {
        return null;
    }
}

function writeOverride(storage, value) {
    try {
        if (value) {
            storage.setItem(OVERRIDE_KEY, value);
        } else {
            storage.removeItem(OVERRIDE_KEY);
        }
    } catch {
        // Storage can be unavailable (private mode, blocked site data); the override then lasts until reload.
    }
}

/**
 * Which console shell to render.
 *
 * The person's choice is the `layout` user option (`canvas` or `classic`,
 * default `canvas`). `?layout=classic` (or `canvas`) on any console URL
 * overrides it for the rest of the browser session, for support and testing;
 * choosing a layout from the account menu saves the option and drops the
 * override.
 *
 * Every change (and the console route, at boot) is pushed to ember-ui's
 * `service:shell` through `setLayout(current)` when that service exists, so
 * engines and ember-ui components read the layout from one place.
 */
export default class ConsoleLayoutService extends Service {
    @service currentUser;

    @tracked override = readOverride(this.sessionStore);
    @tracked chosen = null;

    /** Where the session override lives. A getter so tests can stand in a failing storage. */
    get sessionStore() {
        return window.sessionStorage;
    }

    get saved() {
        const value = this.currentUser.getOption('layout');
        return isLayout(value) ? value : null;
    }

    /**
     * Whether this console is the right pane of a split view (C2): a second app
     * instance that ember-ui's `Layout::Canvas::Split` booted. It renders the
     * canvas without chrome, and the main instance owns the taskbar workspace.
     */
    get isSplitPane() {
        return isSplitPane(getOwner(this));
    }

    get current() {
        if (this.isSplitPane) {
            return 'canvas';
        }

        return this.override ?? this.chosen ?? this.saved ?? DEFAULT_LAYOUT;
    }

    get isCanvas() {
        return this.current === 'canvas';
    }

    get isClassic() {
        return this.current === 'classic';
    }

    /** The other layout, offered by the account menu's switch. */
    get alternate() {
        return this.isCanvas ? 'classic' : 'canvas';
    }

    /** Applies a `?layout=` value for this browser session; anything else is ignored. */
    applyOverride(value) {
        if (!isLayout(value)) {
            return false;
        }

        this.override = value;
        writeOverride(this.sessionStore, value);
        this.syncShell();
        return true;
    }

    /** Saves `layout` as the person's choice and clears any session override. */
    switchTo(layout) {
        if (!isLayout(layout)) {
            return false;
        }

        this.currentUser.setOption('layout', layout);
        this.chosen = layout;
        this.override = null;
        writeOverride(this.sessionStore, null);
        this.syncShell();
        if (this.isClassic) {
            this.leaveCanvas();
        }
        this.restoreWorkspace();
        return true;
    }

    /**
     * Loads the person's taskbar workspaces and tabs (ember-core's `workspace`
     * service) once the canvas is in use; the classic layout has no taskbar and
     * never asks, and neither does a split pane. `restore()` is idempotent, so calling it again is harmless.
     */
    restoreWorkspace() {
        if (!this.isCanvas || this.isSplitPane) {
            return false;
        }

        const workspace = getOwner(this).lookup('service:workspace');
        if (typeof workspace?.restore !== 'function') {
            return false;
        }

        workspace.restore();
        return true;
    }

    /**
     * A closed split keeps its pane parked for the next one, and the pane's canvas still counts as on
     * screen, so engines would go on leaving the classic sidebar empty. The classic layout has no
     * splits: drop the pane, and count no canvas.
     */
    leaveCanvas() {
        discardParkedSplitPane(getOwner(this));
        shellState.mountedCanvases = 0;
    }

    /** Tells ember-ui's `shell` service the current layout; a no-op until that service ships. */
    syncShell() {
        const shell = getOwner(this).lookup('service:shell');
        if (shell && typeof shell.setLayout === 'function') {
            shell.setLayout(this.current);
            return true;
        }

        return false;
    }
}
