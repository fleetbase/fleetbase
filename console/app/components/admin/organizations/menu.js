import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';
import { next } from '@ember/runloop';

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
        // The browser also sends focusout, mid-render, when a re-render removes the focused item (a list row going away
        // with its open menu). Closing during that render would update a value it already read, so decide once the
        // render is done: an item that is gone was removed, not left.
        const { target, currentTarget, relatedTarget } = event;
        next(() => {
            if (this.isOpen && target.isConnected && !currentTarget.contains(relatedTarget)) {
                this.isOpen = false;
            }
        });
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
