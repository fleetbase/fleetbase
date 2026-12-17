import Controller from '@ember/controller';
import { inject as service } from '@ember/service';

/**
 * System admin. On the canvas the dock's rail lists its pages (a settings scope);
 * the classic layout lists the same groups and pages in the sidebar Navigator.
 * Both come from the `admin-navigation` service (SH1).
 */
export default class ConsoleAdminController extends Controller {
    @service adminNavigation;
    @service consoleLayout;
    @service router;

    get navigationItems() {
        const items = [];
        for (const group of this.adminNavigation.groups) {
            const pages = group.pages.map((page) => this.#navigatorItem(page));
            if (!group.title) {
                items.push(...pages);
                continue;
            }
            items.push({
                id: `admin-group:${group.slug}`,
                label: group.title,
                icon: pages[0]?.icon ?? 'folder',
                keywords: [group.title, ...pages.flatMap((page) => page.keywords)],
                children: pages,
            });
        }
        return items;
    }

    #navigatorItem(page) {
        const item = {
            id: page.id,
            label: page.title,
            description: page.description,
            icon: page.icon,
            iconPrefix: page.iconPrefix,
            keywords: page.keywords ?? [],
        };
        if (page.route) {
            item.route = page.route;
        } else {
            item.activeWhen = () => page.isActive;
            item.onClick = () => this.adminNavigation.open(page);
        }
        return item;
    }
}
