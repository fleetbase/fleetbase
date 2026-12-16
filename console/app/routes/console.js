import Route from '@ember/routing/route';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import removeBootLoader from '../utils/remove-boot-loader';
import { layoutFromTransition } from '../services/console-layout';
import '@fleetbase/leaflet-routing-machine';

export default class ConsoleRoute extends Route {
    @service('universe/hook-service') hookService;
    @service store;
    @service session;
    @service router;
    @service currentUser;
    @service intl;
    @service oauthAuthorization;
    @service consoleLayout;

    /**
     * Require authentication to access all `console` routes.
     *
     * @param {Transition} transition
     * @return {Promise}
     * @memberof ConsoleRoute
     */
    async beforeModel(transition) {
        // `?layout=canvas|classic` picks the shell for the rest of this browser session.
        this.consoleLayout.applyOverride(layoutFromTransition(transition));
        this.consoleLayout.syncShell();

        await this.session.requireAuthentication(transition, 'auth.login');

        this.hookService.execute('console:before-model', this.session, this.router, transition);

        if (this.session.isAuthenticated) {
            // Branding does not depend on the user, so it loads alongside it; `model()`
            // picks the request up.
            this.#brandRequest = this.store.findRecord('brand', 1);
            this.#brandRequest.catch(() => {
                // Reported by model(), if it is still wanted then.
            });

            return this.session.promiseCurrentUser(transition);
        }
    }

    /**
     * Register after model hook.
     *
     * @param {DS.Model} model
     * @param {Transition} transition
     * @memberof ConsoleRoute
     */
    async afterModel(model, transition) {
        this.hookService.execute('console:after-model', this.session, this.router, model, transition);
        removeBootLoader();

        // The user is loaded: the canvas taskbar can bring back its workspaces and tabs.
        this.consoleLayout.restoreWorkspace();

        // An app's "Continue with Fleetbase" request was waiting for the user to sign in (or sign
        // up). Unless a hook already sent them elsewhere (e.g. to finish onboarding), go back to it.
        // A split pane leaves that to the main page.
        if (!transition.isAborted && !this.consoleLayout.isSplitPane) {
            this.oauthAuthorization.resume();
        }
    }

    /**
     * Route did complete transition.
     *
     * @memberof ConsoleRoute
     */
    @action didTransition() {
        this.hookService.execute('console:did-transition', this.session, this.router);
    }

    /**
     * Get the branding settings.
     *
     * @return {BrandModel}
     * @memberof ConsoleRoute
     */
    model() {
        const request = this.#brandRequest ?? this.store.findRecord('brand', 1);
        this.#brandRequest = null;

        return request;
    }

    /** The branding request `beforeModel` started, until `model()` takes it. */
    #brandRequest = null;
}
