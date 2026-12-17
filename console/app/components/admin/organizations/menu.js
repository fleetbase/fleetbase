import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';

/**
 * The moderation menu (OR1 row menu, OS1 "Moderate"): the actions of
 * `utils/admin/organization-actions` (or a user's), destructive ones in red, a
 * disabled one titled with what it waits on. `@trigger` "button" shows a
 * labelled button instead of the ⋯ icon.
 */
export default class AdminOrganizationsMenuComponent extends Component {
    @tracked isOpen = false;
    menuId = `${guidFor(this)}-menu`;

    @action toggle(event) {
        event?.stopPropagation();
        this.isOpen = !this.isOpen;
    }

    @action close() {
        this.isOpen = false;
    }

    @action focusOut(event) {
        if (!event.currentTarget.contains(event.relatedTarget)) {
            this.isOpen = false;
        }
    }

    @action keydown(event) {
        if (event.key === 'Escape' && this.isOpen) {
            event.stopPropagation();
            this.isOpen = false;
        }
    }

    @action run(item, event) {
        event?.stopPropagation();
        if (item.disabled) {
            return;
        }
        this.isOpen = false;
        this.args.onRun?.(item);
    }
}
