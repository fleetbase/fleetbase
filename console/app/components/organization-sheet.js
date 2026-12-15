import Component from '@glimmer/component';
import { task } from 'ember-concurrency';

/**
 * `<OrganizationSheet>` — the organization form (name, description, phone,
 * currency) as a sheet, in place of the edit-organization modal.
 *
 * - `@organization` the record, or a plain object for a new one
 * - `@title`, `@saveText`, `@saveIcon` its heading and save button
 * - `@onSave(organization)` saves it; the sheet stays open while it runs, and when it throws
 * - `@onClose` Cancel, ×, Escape, and after a save
 */
export default class OrganizationSheetComponent extends Component {
    @task *save(event) {
        event?.preventDefault?.();
        if (typeof this.args.onSave !== 'function') {
            return;
        }

        const saved = yield this.args.onSave(this.args.organization);
        if (saved !== false) {
            this.args.onClose?.();
        }
    }
}
