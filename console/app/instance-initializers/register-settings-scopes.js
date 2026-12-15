import { registerSettingsScope } from '@fleetbase/ember-ui/utils/settings-page';

/**
 * The organization's settings and the user's account are settings pages that
 * belong to no dock module: on the canvas they open as settings pages (B1),
 * each in its own window, and the dock's settings rail lists their pages,
 * extension pages (`console:settings`, `console:account`) included.
 */

/** A registered menu item as a rail page on its `virtual` route; panel items carry the panel's title as their group. */
function virtualPage(route, item, group = null) {
    return { id: `${route}:${item.slug}:${item.view ?? ''}`, title: item.title, icon: item.icon, route, slug: item.slug, view: item.view, group };
}

function registryPages(appInstance, registry, route) {
    const menuService = appInstance.lookup('service:universe/menu-service');
    const items = (menuService.getMenuItems(registry) || []).filter((item) => !item._isPanelItem).map((item) => virtualPage(route, item));
    const panels = (menuService.getMenuPanels(registry) || []).flatMap((panel) => (panel.items || []).map((item) => virtualPage(route, item, panel.title)));
    return [...items, ...panels];
}

export function initialize(appInstance) {
    const intl = appInstance.lookup('service:intl');
    // The menu service is looked up when the rail reads its pages, never here: looking it up now builds the
    // universe services before `set-application-instance` runs, and ember-core then patches engine booting on
    // the wrong owner, so every engine entered by a full page load boots without its service dependencies.

    registerSettingsScope('console.settings', {
        // Read on every render, so they follow the locale.
        get title() {
            return intl.t('common.organization');
        },
        pages: () => [
            { id: 'organization', title: intl.t('common.organization'), route: 'console.settings.index', icon: 'building' },
            { id: 'two-fa', title: intl.t('common.two-factor'), route: 'console.settings.two-fa', icon: 'shield-halved' },
            { id: 'auth', title: intl.t('common.authentication'), route: 'console.settings.auth', icon: 'key' },
            { id: 'notifications', title: intl.t('common.notifications'), route: 'console.settings.notifications', icon: 'bell' },
            ...registryPages(appInstance, 'console:settings', 'console.settings.virtual'),
        ],
    });

    registerSettingsScope('console.account', {
        get title() {
            return intl.t('common.account');
        },
        pages: () => [
            { id: 'profile', title: intl.t('common.profile'), route: 'console.account.index', icon: 'user' },
            { id: 'auth', title: 'Sign-in & security', route: 'console.account.auth', icon: 'key' },
            { id: 'organizations', title: 'Organizations', route: 'console.account.organizations', icon: 'building' },
            ...registryPages(appInstance, 'console:account', 'console.account.virtual'),
        ],
    });
}

export default {
    name: 'register-settings-scopes',
    after: 'load-extensions',
    initialize,
};
