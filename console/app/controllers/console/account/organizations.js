import Controller from '@ember/controller';
import EmberObject from '@ember/object';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { later } from '@ember/runloop';
import { htmlSafe } from '@ember/template';
import window from 'ember-window-mock';

export default class ConsoleAccountOrganizationsController extends Controller {
    @service currentUser;
    @service modalsManager;
    @service crud;
    @service notifications;
    @service intl;
    @service fetch;
    @service router;

    @action async leaveOrganization(organization) {
        const isOwner = this.currentUser.id === organization.owner_uuid;
        const hasOtherMembers = organization.users_count > 1;
        const willBeDeleted = isOwner && organization.users_count === 1;

        if (this.model.length === 1) {
            return this.notifications.warning('Unable to leave your only organization.');
        }

        if (hasOtherMembers) {
            organization.loadUsers({ exclude: [this.currentUser.id] });
        }

        this.modalsManager.show('modals/leave-organization', {
            title: isOwner ? (willBeDeleted ? 'Delete Organization' : 'Transfer Ownership and Leave') : 'Leave Organization',
            acceptButtonText: isOwner ? (willBeDeleted ? 'Delete Organization' : 'Transfer Ownership and Leave') : 'Leave Organization',
            acceptButtonScheme: 'danger',
            acceptButtonIcon: isOwner ? (willBeDeleted ? 'trash' : 'person-walking-arrow-right') : 'person-walking-arrow-right',
            acceptButtonDisabled: isOwner && hasOtherMembers,
            isOwner,
            hasOtherMembers,
            willBeDeleted,
            organization,
            newOwnerId: null,
            selectNewOwner: (newOwnerId) => {
                this.modalsManager.setOption('newOwnerId', newOwnerId);
                this.modalsManager.setOption('acceptButtonDisabled', false);
            },
            confirm: async (modal) => {
                modal.startLoading();

                if (isOwner) {
                    if (hasOtherMembers) {
                        const newOwnerId = this.modalsManager.getOption('newOwnerId');
                        try {
                            await organization.transferOwnership(newOwnerId, { leave: true });
                        } catch (error) {
                            this.notifications.serverError(error);
                        }

                        return this.router.refresh();
                    }

                    if (willBeDeleted) {
                        try {
                            await organization.destroyRecord();
                        } catch (error) {
                            this.notifications.serverError(error);
                        }

                        return this.router.refresh();
                    }
                }

                try {
                    await organization.leave();
                } catch (error) {
                    this.notifications.serverError(error);
                }

                return this.router.refresh();
            },
        });
    }

    @action switchOrganization(organization) {
        this.modalsManager.confirm({
            title: this.intl.t('console.switch-organization.modal-title', { organizationName: organization.name }),
            body: this.intl.t('console.switch-organization.modal-body'),
            acceptButtonText: this.intl.t('console.switch-organization.modal-accept-button-text'),
            acceptButtonScheme: 'primary',
            confirm: async (modal) => {
                modal.startLoading();

                try {
                    await this.fetch.post('auth/switch-organization', { next: organization.uuid });
                    this.fetch.flushRequestCache('auth/organizations');
                    this.notifications.success(this.intl.t('console.switch-organization.success-notification'));
                    return later(() => window.location.reload(), 900);
                } catch (error) {
                    modal.stopLoading();
                    return this.notifications.serverError(error);
                }
            },
        });
    }

    @action deleteOrganization(organization) {
        const isOwner = this.currentUser.id === organization.owner_uuid;

        if (this.model.length === 1) {
            return this.notifications.warning('Unable to delete your only organization.');
        }

        if (!isOwner) {
            return this.notifications.warning('You do not have rights to delete this organization.');
        }

        this.crud.delete(organization, {
            title: `Are you sure you want to delete the organization ${organization.name}?`,
            body: htmlSafe(
                `This action will permanently remove all data, including orders, members, and settings associated with the organization. <br /><br /><strong>This action cannot be undone.</strong>`
            ),
            acceptButtonText: 'Delete Organization',
            acceptButtonScheme: 'danger',
            acceptButtonIcon: 'trash',
            confirm: async (modal) => {
                modal.startLoading();

                try {
                    await organization.destroyRecord();
                    return this.router.refresh();
                } catch (error) {
                    this.notifications.serverError(error);
                }
            },
        });
    }

    /**
     * The organization open in the sheet (`OrganizationSheet`): `{ organization, isNew }`, or null.
     *
     * @type {Object|null}
     */
    @tracked sheet = null;

    @action editOrganization(organization) {
        this.sheet = { organization, isNew: false, title: 'Edit organization' };
    }

    @action createOrganization() {
        const { currency, country } = this.currentUser;
        this.sheet = {
            organization: EmberObject.create({ name: null, description: null, phone: null, currency, country, timezone: null }),
            isNew: true,
            title: 'Create organization',
        };
    }

    /** Closing the sheet drops unsaved edits to an existing organization. */
    @action closeSheet() {
        const organization = this.sheet?.organization;
        if (this.sheet && !this.sheet.isNew && typeof organization?.rollbackAttributes === 'function' && !organization.isSaving) {
            organization.rollbackAttributes();
        }
        this.sheet = null;
    }

    /**
     * Saves the sheet's organization: a new one through `auth/create-organization`.
     *
     * @return {Promise<boolean>} whether it saved; the sheet stays open when it did not
     */
    @action async saveOrganization(organization) {
        if (!this.sheet?.isNew) {
            try {
                await organization.save();
                this.sheet = null;
                this.router.refresh();
                return true;
            } catch (error) {
                this.notifications.serverError(error);
                return false;
            }
        }

        const { name, description, phone, currency, country, timezone } = organization;
        try {
            await this.fetch.post('auth/create-organization', { name, description, phone, currency, country, timezone });
            this.fetch.flushRequestCache('auth/organizations');
            this.notifications.success(this.intl.t('console.create-or-join-organization.create-success-notification'));
            this.sheet = null;
            this.router.refresh();
            return true;
        } catch (error) {
            this.notifications.serverError(error);
            return false;
        }
    }
}
