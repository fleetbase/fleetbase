import Service, { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import window from 'ember-window-mock';
import { isSplitPane } from '@fleetbase/ember-ui/utils/split-pane';

/** sessionStorage key an earlier console kept its `?layout=` choice under. Engines still read it. */
export const OVERRIDE_KEY = 'fleetbase:console-layout';

/**
 * The console's shell: always the canvas (the window UI). In a split view, a second
 * instance of the console renders the right pane, without chrome.
 */
export default class ConsoleLayoutService extends Service {
    @service currentUser;

    /** Where an earlier console kept its choice. A getter so tests can stand in a failing storage. */
    get sessionStore() {
        return window.sessionStorage;
    }

    /**
     * Whether this console is the right pane of a split view (C2): a second app
     * instance that ember-ui's `Layout::Canvas::Split` booted. It renders the
     * canvas without chrome, and the main instance owns the taskbar workspace.
     */
    get isSplitPane() {
        return isSplitPane(getOwner(this));
    }

    /**
     * Drops a choice of the classic layout, which is gone. Engines read the choice when they
     * cannot see the shell, and would render their classic pages inside the canvas.
     */
    forgetClassic() {
        try {
            this.sessionStore.removeItem(OVERRIDE_KEY);
        } catch {
            // Storage can be unavailable (private mode, blocked site data); then nothing was kept there either.
        }

        if (this.currentUser.getOption('layout') === 'classic') {
            this.currentUser.setOption('layout', 'canvas');
        }
    }

    /**
     * Loads the person's taskbar workspaces and tabs (ember-core's `workspace` service).
     * The main instance does that for a split pane. `restore()` is idempotent, so calling it again is harmless.
     */
    restoreWorkspace() {
        if (this.isSplitPane) {
            return false;
        }

        const workspace = getOwner(this).lookup('service:workspace');
        if (typeof workspace?.restore !== 'function') {
            return false;
        }

        workspace.restore();
        return true;
    }

    /** Tells ember-ui's `shell` service, which starts out classic, that this is the canvas. */
    syncShell() {
        const shell = getOwner(this).lookup('service:shell');
        if (typeof shell?.setLayout !== 'function') {
            return false;
        }

        shell.setLayout('canvas');
        return true;
    }
}
