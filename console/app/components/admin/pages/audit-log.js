import Component from '@glimmer/component';
import { inject as service } from '@ember/service';

export default class AdminPagesAuditLogComponent extends Component {
    @service adminCapabilities;

    /** The log fills the page; its table scrolls. */
    get isFlush() {
        return this.adminCapabilities.has('audit_log');
    }
}
