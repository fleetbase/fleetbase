import Component from '@glimmer/component';
import { inject as service } from '@ember/service';

export default class AdminRailComponent extends Component {
    @service adminNavigation;

    get navigation() {
        return this.adminNavigation;
    }
}
