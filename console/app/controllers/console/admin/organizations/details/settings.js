import Controller from '@ember/controller';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';

export default class ConsoleAdminOrganizationsDetailsSettingsController extends Controller {
    @service router;
    @service fetch;
    @service notifications;
    @service modalsManager;

    /** The organization form is open, as a sheet over the page (OrganizationSheet). */
    @tracked isEditing = false;

    @action editOrganization() {
        this.isEditing = true;
    }

    /** Closing the sheet drops unsaved edits. */
    @action closeEdit() {
        const organization = this.model;
        if (typeof organization?.rollbackAttributes === 'function' && !organization.isSaving) {
            organization.rollbackAttributes();
        }
        this.isEditing = false;
    }

    /**
     * Saves the organization from the sheet.
     *
     * @return {Promise<boolean>} whether it saved; the sheet stays open when it did not
     */
    @action async saveOrganization(organization) {
        try {
            await organization.save();
            this.notifications.success('Organization updated.');
            this.isEditing = false;
            this.router.refresh();
            return true;
        } catch (error) {
            this.notifications.serverError(error);
            return false;
        }
    }

    @action setStatus(status) {
        this.modalsManager.confirm({
            title: 'Update Organization Status',
            body: `Set this organization status to ${status}?`,
            acceptButtonText: 'Update Status',
            confirm: async (modal) => {
                modal.startLoading();

                try {
                    await this.fetch.patch(`companies/${this.model.uuid}/status`, { status });
                    this.notifications.success('Organization status updated.');
                    return this.router.refresh();
                } catch (error) {
                    this.notifications.serverError(error);
                }
            },
        });
    }

    @action setOnboarding(completed) {
        this.modalsManager.confirm({
            title: completed ? 'Mark Onboarding Complete' : 'Mark Onboarding Incomplete',
            body: completed ? 'Mark this organization onboarding as complete?' : 'Mark this organization onboarding as incomplete?',
            acceptButtonText: completed ? 'Mark Complete' : 'Mark Incomplete',
            confirm: async (modal) => {
                modal.startLoading();

                try {
                    await this.fetch.patch(`companies/${this.model.uuid}/onboarding`, { completed });
                    this.notifications.success('Organization onboarding updated.');
                    return this.router.refresh();
                } catch (error) {
                    this.notifications.serverError(error);
                }
            },
        });
    }
}
