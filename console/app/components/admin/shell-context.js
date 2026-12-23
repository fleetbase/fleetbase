import Component from '@glimmer/component';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { next } from '@ember/runloop';

/**
 * `Admin::ShellContext` — System admin's place in the context bar (SH1):
 * "Admin › <page>", then whatever the page has open (an org sheet adds its
 * organization; an extension's page its extension). The window and its
 * workspace tab are titled by the page ("Users"), with "System admin" as
 * their module, as a module's settings window is.
 */
export default class AdminShellContextComponent extends Component {
    @service contextBar;
    @service adminNavigation;
    @service router;
    @service workspace;

    constructor() {
        super(...arguments);
        this.router.on('routeDidChange', this, this.queue);
    }

    willDestroy() {
        super.willDestroy(...arguments);
        this.router.off('routeDidChange', this, this.queue);
    }

    get crumbs() {
        const tabTitle = this.adminNavigation.currentPage?.title ?? 'System admin';
        const crumbs = [{ label: 'Admin', route: 'console.admin.index', tabTitle }];
        const extension = this.adminNavigation.openExtension;
        const page = this.adminNavigation.currentPage;
        if (extension) {
            crumbs.push({ label: 'Extensions', route: 'console.admin.virtual', models: ['extensions'], query: { view: 'extensions' }, tabTitle });
            crumbs.push({ label: extension.title, tabTitle });
        }
        // A page in a group names its group (Platform › Messaging); People's pages stand alone (Organizations).
        const group = page && !extension ? this.adminNavigation.groups.find((entry) => entry.slug === page.group) : null;
        if (group?.title && group.slug !== 'people' && group.title !== page.title) {
            crumbs.push({ label: group.title, tabTitle });
        }
        if (page && page.id !== 'overview') {
            crumbs.push(
                page.route
                    ? { label: page.title, route: page.route, tabTitle }
                    : { label: page.title, route: 'console.admin.virtual', models: [page.slug], query: { view: page.view }, tabTitle }
            );
        } else if (page) {
            crumbs.push({ label: page.title, tabTitle });
        }
        for (const crumb of this.adminNavigation.trail) {
            crumbs.push({ ...crumb, tabTitle });
        }
        return crumbs;
    }

    /** The active tab, which the workspace adopts after the route changes: its module is named once it is on admin. */
    get tab() {
        return this.workspace?.activeWorkspace?.activeTab ?? null;
    }

    get tabSignature() {
        return `${this.tab?.id}:${this.tab?.route}:${this.tab?.module}`;
    }

    get signature() {
        return JSON.stringify(this.crumbs);
    }

    @action queue() {
        next(this, this.sync);
    }

    @action queueModule() {
        next(this, () => !this.isDestroying && !this.isDestroyed && this.nameModule());
    }

    sync() {
        if (this.isDestroying || this.isDestroyed) {
            return;
        }
        this.contextBar.setCrumbs(this.crumbs);
        this.nameModule();
    }

    /** Admin is no dock module, so its tab has no module of its own: name it, once the tab is on admin. */
    @action nameModule() {
        const tab = this.tab;
        if (tab && tab.module !== 'System admin' && String(tab.route ?? '').startsWith('console.admin')) {
            this.workspace.updateTab(tab.id, { module: 'System admin' });
        }
    }
}
