import Component from '@glimmer/component';
import { inject as service } from '@ember/service';

/** `Admin::Sections @registry="console:admin:<group>:<page>"` — what extensions add to a core page. */
export default class AdminSectionsComponent extends Component {
    @service('universe/registry-service') registryService;

    get hasSections() {
        return (this.registryService.getRenderableComponents(this.args.registry) ?? []).length > 0;
    }
}
