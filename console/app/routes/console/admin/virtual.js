import Route from '@ember/routing/route';
import { inject as service } from '@ember/service';

export default class ConsoleAdminVirtualRoute extends Route {
    @service('universe/menu-service') menuService;
    @service universe;

    queryParams = {
        view: {
            refreshModel: true,
        },
    };

    model({ slug }, transition) {
        const view = this.universe.getViewFromTransition(transition);
        const item = this.menuService.lookupMenuItem('console:admin', slug, view);
        // A slug (or view) no admin panel registers: the console's error state says so, instead of a
        // blank page titled after the route and a component error.
        if (!item) {
            throw { status: 404, message: `No admin page "${view ? `${slug}?view=${view}` : slug}"` };
        }

        return item;
    }
}
