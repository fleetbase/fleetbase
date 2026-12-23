import Component from '@glimmer/component';
import { inject as service } from '@ember/service';
import { format, isPast } from 'date-fns';
import { mask } from '../../users/sheet';

/** OS1: anything pending first, the figures, the owner, and moderation. */
export default class AdminOrganizationsSheetOverviewComponent extends Component {
    @service adminCapabilities;

    get owner() {
        const owner = this.args.organization?.owner;
        const plain = owner?.get ? { name: owner.get('name'), email: owner.get('email'), phone: owner.get('phone') } : (owner ?? null);
        return plain ? { ...plain, email: mask(plain.email) } : null;
    }

    get figures() {
        const usage = this.args.usage ?? {};
        const users = usage.users_count ?? this.args.organization?.users_count;
        const customers = usage.customers_count;
        const staff = users !== undefined && customers !== undefined ? Math.max(0, users - customers) : null;
        return [
            { key: 'users', label: 'Users', value: users, sub: staff !== null ? `${staff} staff · ${customers} customers` : null },
            { key: 'drivers', label: 'Drivers', value: usage.drivers_count },
            { key: 'orders', label: 'Orders', value: usage.orders_count, sub: 'all time' },
            { key: 'api', label: 'API requests', value: usage.api_requests_count, sub: 'all time' },
            { key: 'webhooks', label: 'Webhooks', value: usage.webhook_callbacks_count },
        ].map((figure) => ({ ...figure, value: figure.value ?? '—' }));
    }

    /** A scheduled deletion: its date, and whether it is overdue (it never ran). */
    get deletion() {
        const status = this.args.status;
        if (status?.key !== 'deletion_due' || !status.date) {
            return null;
        }
        const options = this.args.organization?.options ?? {};
        return {
            date: format(status.date, 'd MMM'),
            overdue: isPast(status.date),
            warnedAt: options.inactivity_warning_sent_at ? format(new Date(options.inactivity_warning_sent_at), 'd MMM') : null,
        };
    }

    get statusLine() {
        const status = this.args.status;
        const members = this.args.usage?.users_count ?? this.args.organization?.users_count ?? 0;
        if (status?.key === 'suspended') {
            return 'Suspended · members cannot sign in and API keys answer 403';
        }
        if (status?.key === 'archived') {
            return `${status.label} · restore before the purge to bring everything back`;
        }
        return `Active · suspending signs out ${members} member${members === 1 ? '' : 's'} and stops API keys`;
    }

    get canCancelDeletion() {
        return this.adminCapabilities.has('org_moderation');
    }

    get cancelNote() {
        return this.canCancelDeletion ? null : this.adminCapabilities.note('org_moderation');
    }
}
