import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';

/** US1: the Users page. "Grant admin…" sits in the page header (as on the board); the list picks the person. */
export default class AdminPagesUsersComponent extends Component {
    @service adminCapabilities;
    @tracked picking = false;

    @action togglePicking() {
        this.picking = !this.picking;
    }

    @action stopPicking() {
        this.picking = false;
    }
}
