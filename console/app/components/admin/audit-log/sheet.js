import Component from '@glimmer/component';
import { format, parseISO, isValid } from 'date-fns';
import { actionLabel } from '../audit-log';

const GROUP_LABELS = { people: 'People', security: 'Security', platform: 'Settings', billing: 'Billing', extensions: 'Extensions', maintenance: 'Maintenance' };

export default class AdminAuditLogSheetComponent extends Component {
    get title() {
        return actionLabel(this.args.entry);
    }

    get group() {
        return GROUP_LABELS[this.args.entry?.group] ?? null;
    }

    /** "17 Dec 02:41 · Ron · 203.0.113.24" */
    get byline() {
        const { entry } = this.args;
        const date = entry?.created_at ? parseISO(entry.created_at) : null;
        const when = date && isValid(date) ? format(date, 'd MMM HH:mm') : null;
        return [when, entry?.admin?.name ?? entry?.admin_name, entry?.meta?.ip].filter(Boolean).join(' · ');
    }

    get subject() {
        const { entry } = this.args;
        if (!entry?.subject_name) {
            return null;
        }
        return [entry?.subject_type, entry?.subject_name, entry?.company_name && entry.company_name !== entry.subject_name ? entry.company_name : null].filter(Boolean).join(' · ');
    }
}
