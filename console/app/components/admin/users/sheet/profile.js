import Component from '@glimmer/component';
import { inject as service } from '@ember/service';
import { day, mask } from '../sheet';

/** U1: who the person is, and the two moderation levers most asked for. */
export default class AdminUsersSheetProfileComponent extends Component {
    @service adminCapabilities;

    get canModerate() {
        return this.adminCapabilities.has('user_moderation');
    }

    get impersonateIsLegacy() {
        return !this.adminCapabilities.has('impersonation');
    }

    get facts() {
        const user = this.args.user ?? {};
        return [
            { label: 'Name', value: user.name },
            { label: 'Type', value: user.type === 'customer' ? 'Customer' : user.type === 'admin' ? 'Admin' : 'User (staff)' },
            { label: 'Status', value: this.args.status?.label },
            { label: 'Email', value: mask(user.email) },
            { label: 'Phone', value: user.phone },
            { label: 'Created', value: day(user.created_at) },
            { label: 'Email verified', value: day(user.email_verified_at) ?? 'No' },
            { label: 'Phone verified', value: user.phone ? (day(user.phone_verified_at) ?? 'No') : '—' },
            { label: 'System admin', value: this.args.isAdmin ? 'Yes' : 'No' },
        ].map((fact) => ({ ...fact, value: fact.value ?? '—' }));
    }
}
