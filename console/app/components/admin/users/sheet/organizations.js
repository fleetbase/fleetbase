import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task, timeout } from 'ember-concurrency';
import { day } from '../sheet';

/**
 * U3: the person's memberships across the instance. A membership is per
 * organization (activate or deactivate, remove: existing endpoints); suspension
 * is the account, in every organization.
 */
export default class AdminUsersSheetOrganizationsComponent extends Component {
    @service fetch;
    @service notifications;
    @service adminCapabilities;
    @service router;
    @tracked confirming = null;
    @tracked adding = false;
    @tracked candidates = [];
    @tracked pick = null;
    @tracked reason = '';

    get canAdd() {
        return this.adminCapabilities.has('user_directory');
    }

    get memberships() {
        const user = this.args.user ?? {};
        const memberships =
            user.memberships ??
            (this.args.organization
                ? [
                      {
                          company_uuid: this.args.organization.uuid,
                          company_name: this.args.organization.name,
                          role: user.role_name,
                          status: user.status,
                          is_owner: this.args.organization.owner_uuid === user.uuid,
                          joined_at: user.created_at,
                      },
                  ]
                : []);
        return memberships.map((membership) => ({
            ...membership,
            joined: day(membership.joined_at) ?? '—',
            statusLabel: membership.status === 'active' ? 'Active' : membership.status === 'inactive' ? 'Deactivated' : 'Not activated',
            tone: membership.status === 'active' ? 'ok' : membership.status === 'inactive' ? 'critical' : 'neutral',
            role: membership.is_owner ? 'Owner' : (membership.role ?? 'Member'),
            isCurrent: membership.company_uuid === this.args.organization?.uuid,
        }));
    }

    get summary() {
        const count = this.memberships.length;
        return `Member of ${count} organization${count === 1 ? '' : 's'}`;
    }

    get userKey() {
        return this.args.user?.uuid ?? this.args.user?.id;
    }

    @task *setMembership(membership, change) {
        try {
            yield this.fetch.patch(`companies/${membership.company_uuid}/users/${this.userKey}/${change}`);
            this.notifications.success(change === 'activate' ? 'Membership activated.' : 'Membership deactivated.');
            this.args.onChanged?.();
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @task *remove(membership) {
        try {
            yield this.fetch.delete(`companies/${membership.company_uuid}/users/${this.userKey}`);
            this.confirming = null;
            this.notifications.success(`Removed from ${membership.company_name}.`);
            this.args.onChanged?.();
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @action toggleAdd() {
        this.adding = !this.adding;
        this.pick = null;
        this.candidates = [];
    }

    @task({ restartable: true }) *searchOrganizations(event) {
        const query = event.target.value.trim();
        yield timeout(250);
        if (query.length < 2) {
            this.candidates = [];
            return;
        }
        try {
            const { organizations } = yield this.fetch.get('admin/organizations', { query, limit: 8 });
            const current = new Set(this.memberships.map((membership) => membership.company_uuid));
            this.candidates = (organizations ?? []).filter((organization) => !current.has(organization.uuid));
        } catch {
            this.candidates = [];
        }
    }

    @action setPick(event) {
        this.pick = this.candidates.find((organization) => organization.uuid === event.target.value) ?? null;
    }

    @action setReason(event) {
        this.reason = event.target.value;
    }

    /** POST admin/users/{id}/organizations (core-api #359): recorded in the audit log. */
    @task *add() {
        try {
            yield this.fetch.post(`admin/users/${this.userKey}/organizations`, { company: this.pick.uuid, reason: this.reason || null });
            this.notifications.success(`Added to ${this.pick.name}.`);
            this.toggleAdd();
            this.args.onChanged?.();
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @action askRemove(membership) {
        this.confirming = membership.company_uuid;
    }

    @action cancelRemove() {
        this.confirming = null;
    }
}
