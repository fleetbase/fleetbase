import Component from '@glimmer/component';
import { inject as service } from '@ember/service';

export default class AdminPendingComponent extends Component {
    @service adminCapabilities;

    get description() {
        return [this.args.description, this.adminCapabilities.note(this.args.feature)].filter(Boolean).join(' ');
    }
}
