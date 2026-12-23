import Controller from '@ember/controller';
import { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';

/**
 * Errors the API returns for a request that can't be shown, mapped to copy. The console never
 * renders the server's own text here.
 */
const ERROR_KEYS = {
    invalid_client: 'oauth.authorize.errors.invalid-client',
    invalid_request: 'oauth.authorize.errors.invalid-request',
    invalid_scope: 'oauth.authorize.errors.invalid-scope',
    unsupported_response_type: 'oauth.authorize.errors.invalid-request',
    access_denied: 'oauth.authorize.errors.no-organization',
    interaction_required: 'oauth.authorize.errors.invalid-request',
};

export default class OauthAuthorizeController extends Controller {
    @service fetch;
    @service session;
    @service intl;
    @service oauthAuthorization;

    @tracked params = null;
    @tracked details = null;
    @tracked error = null;
    @tracked selectedOrganization = null;

    /** The app's initial, for its avatar when it has no logo (K5). */
    get appInitial() {
        return (this.details?.client?.name ?? '?').trim().charAt(0).toUpperCase() || '?';
    }

    /** On the way to the app. The page stays up until the app answers, so it must not act again. */
    @tracked leaving = false;

    get organizations() {
        return this.details?.organizations ?? [];
    }

    get shareableOrganizations() {
        return this.organizations.filter((organization) => organization.can_share);
    }

    get organization() {
        return this.organizations.find((organization) => organization.id === this.selectedOrganization) ?? null;
    }

    /**
     * Each scope in plain words, naming the organization picked.
     */
    get scopeLines() {
        const name = this.organization?.name ?? this.intl.t('oauth.authorize.your-organization');

        return (this.details?.scopes ?? []).map((scope) => ({
            ...scope,
            text: String(scope.description ?? scope.scope).replace('{organization}', name),
        }));
    }

    get canApprove() {
        if (!this.details || this.leaving || this.approve.isRunning || this.deny.isRunning) {
            return false;
        }

        return !this.details.requires_organization || !!this.organization?.can_share;
    }

    @action showError(code) {
        this.details = null;
        this.error = this.intl.t(ERROR_KEYS[code] ?? 'oauth.authorize.errors.generic');
    }

    @action selectOrganization(event) {
        this.selectedOrganization = event?.target?.value ?? event;
    }

    @task *load(params) {
        this.params = params;
        this.details = null;
        this.error = null;
        this.leaving = false;

        let details;
        try {
            details = yield this.fetch.get('oauth-server/authorization', params, { rawError: true });
        } catch (response) {
            return this.handleError(response);
        }

        if (details.reauthenticate) {
            return this.reauthenticate();
        }

        this.selectedOrganization = details.selected_organization ?? details.organizations?.find((organization) => organization.can_share)?.id ?? null;

        // Already approved: keep the spinner, as there is nothing for the user to allow.
        if (details.skip_consent) {
            return yield this.approve.perform();
        }

        this.details = details;
    }

    @task({ drop: true }) *approve() {
        if (this.leaving) {
            return;
        }

        let response;
        try {
            response = yield this.fetch.post('oauth-server/authorization', { ...this.params, organization: this.selectedOrganization }, { rawError: true });
        } catch (error) {
            if (error?.reauthenticate) {
                return this.reauthenticate();
            }

            return this.handleError(error);
        }

        this.leaveTo(response.redirect);
    }

    @task({ drop: true }) *deny() {
        if (this.leaving) {
            return;
        }

        let response;
        try {
            response = yield this.fetch.delete('oauth-server/authorization', this.params, { rawError: true });
        } catch (error) {
            return this.handleError(error);
        }

        this.leaveTo(response.redirect);
    }

    leaveTo(url) {
        this.leaving = true;
        this.oauthAuthorization.leaveTo(url);
    }

    /**
     * Sign out and back in. The request stays saved, so the console brings the user back here.
     */
    @action reauthenticate() {
        this.oauthAuthorization.save(this.params);

        return this.session.invalidateWithLoader(this.intl.t('oauth.authorize.reauthenticate'));
    }

    @action switchAccount() {
        return this.reauthenticate();
    }

    /**
     * An error the app can be told about goes back to it; any other is shown here.
     */
    handleError(response) {
        if (response?.redirect) {
            return this.leaveTo(response.redirect);
        }

        this.oauthAuthorization.clear();
        this.showError(response?.error);
    }
}
