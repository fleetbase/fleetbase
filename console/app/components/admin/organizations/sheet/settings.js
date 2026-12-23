import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';

const FIELDS = ['name', 'country', 'timezone', 'currency'];

/**
 * OS6: correct the organization's identity and enforce its sign-in policy
 * (`PATCH admin/organizations/{id}`, core-api PR B, logged with before and after);
 * extensions add org-level admin settings; the danger zone opens the flows.
 */
export default class AdminOrganizationsSheetSettingsComponent extends Component {
    @service fetch;
    @service notifications;
    @service adminCapabilities;
    @tracked draft = {};

    get canEdit() {
        return this.adminCapabilities.has('org_update');
    }

    get values() {
        const organization = this.args.organization ?? {};
        const values = {};
        for (const field of FIELDS) {
            values[field] = field in this.draft ? this.draft[field] : organization[field];
        }
        values.two_fa_enforced = 'two_fa_enforced' in this.draft ? this.draft.two_fa_enforced : Boolean(organization.options?.two_factor_enforced ?? organization.two_fa_enforced);
        return values;
    }

    get isDirty() {
        return Object.keys(this.draft).length > 0;
    }

    @action set(field, event) {
        this.draft = { ...this.draft, [field]: event.target.value };
    }

    @action toggleTwoFa(value) {
        this.draft = { ...this.draft, two_fa_enforced: value };
    }

    @action discard() {
        this.draft = {};
    }

    @task *save() {
        try {
            yield this.fetch.patch(`admin/organizations/${this.args.organization.uuid}`, this.draft);
            this.draft = {};
            this.notifications.success('Organization saved.');
            this.args.onSaved?.();
        } catch (error) {
            this.notifications.serverError(error);
        }
    }
}
