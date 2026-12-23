import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';
import { format, isValid, parseISO } from 'date-fns';

const KINDS = { session: 'Console', api_token: 'API', device: 'Device' };

/** U2: every account-security lever for one person; each button opens its flow. */
export default class AdminUsersSheetSecurityComponent extends Component {
    @service fetch;
    @service adminCapabilities;
    @tracked sessions = null;

    constructor() {
        super(...arguments);
        if (this.adminCapabilities.has('user_sessions')) {
            this.load.perform();
        }
    }

    get rows() {
        return (this.sessions ?? []).map((session) => ({
            ...session,
            where: KINDS[session.kind] ?? session.kind,
            signedIn: this.day(session.created_at),
            lastActive: this.day(session.last_used_at) ?? '—',
        }));
    }

    get adminLine() {
        const user = this.args.user ?? {};
        if (this.args.isAdmin) {
            const admin = user.admin ?? {};
            return ['System admin', admin.granted_by ? `granted by ${admin.granted_by.name ?? admin.granted_by}` : null, admin.expires_at ? `until ${this.day(admin.expires_at)}` : null]
                .filter(Boolean)
                .join(' · ');
        }
        return this.args.twoFa ? 'Not an admin' : 'Not an admin · grant needs 2FA on first';
    }

    day(value) {
        if (!value) return null;
        const date = parseISO(String(value));
        return isValid(date) ? format(date, 'd MMM') : null;
    }

    @task *load() {
        try {
            const { sessions } = yield this.fetch.get(`admin/users/${this.args.user.uuid ?? this.args.user.id}/sessions`);
            this.sessions = sessions ?? [];
        } catch {
            this.sessions = [];
        }
    }
}
