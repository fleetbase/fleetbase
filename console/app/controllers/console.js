import Controller from '@ember/controller';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { isArray } from '@ember/array';
import { dasherize } from '@ember/string';
import first from '@fleetbase/ember-core/utils/first';
import config from '@fleetbase/console/config/environment';

export default class ConsoleController extends Controller {
    @service currentUser;
    @service modalsManager;
    @service session;
    @service fetch;
    @service notifications;
    @service router;
    @service intl;
    @service universe;
    @service abilities;
    @service consoleLayout;
    @service('organizations') memberships;
    @tracked organizations = [];
    @tracked menuItems = [];
    @tracked organizationMenuItems = [];

    /** The console version, for the taskbar's status readout. */
    version = config.version;

    get currentRouteClass() {
        return dasherize(this.router.currentRouteName.replace(/\./g, ' '));
    }

    /**
     * Action handler.
     *
     * @void
     */
    @action onAction(action, ...params) {
        if (typeof this[action] === 'function') {
            this[action](...params);
        }
    }

    /**
     * Action to invalidate and log user out
     *
     * @void
     */
    @action async invalidateSession(noop, event) {
        // The account menu has no event to pass on.
        event?.preventDefault?.();

        try {
            await this.session.invalidateWithLoader();
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    /**
     * Opens the "Add an organization" dialog.
     *
     * @param {String} [step] `create` or `code` to skip the choice
     * @void
     */
    @action createOrJoinOrg(step) {
        this.modalsManager.show('modals/create-or-join-org', { step: typeof step === 'string' ? step : null });
    }

    /**
     * Opens another of the person's organizations, at once unless settings would be lost.
     *
     * @void
     */
    @action switchOrganization(organization) {
        if (isArray(organization)) {
            organization = first(organization);
        }

        const open = async (modal) => {
            modal?.startLoading();
            try {
                await this.memberships.switchTo(organization);
            } catch (error) {
                modal?.stopLoading();
                this.notifications.serverError(error);
            }
        };

        if (!this.memberships.hasUnsavedSettings) {
            return open();
        }

        this.modalsManager.confirm({
            title: this.intl.t('console.switch-organization.unsaved-title', { organizationName: organization.name }),
            body: this.intl.t('console.switch-organization.unsaved-body'),
            acceptButtonText: this.intl.t('console.switch-organization.unsaved-accept', { organizationName: organization.name }),
            acceptButtonScheme: 'primary',
            confirm: open,
        });
    }

    @action viewChangelog() {
        this.modalsManager.show('modals/changelog', {
            title: this.intl.t('common.changelog'),
            acceptButtonText: this.intl.t('common.ok'),
            hideDeclineButton: true,
        });
    }
}
