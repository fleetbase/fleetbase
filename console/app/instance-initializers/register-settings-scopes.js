import { registerSettingsScope } from '@fleetbase/ember-ui/utils/settings-page';
import { registerWindowDocs } from '@fleetbase/ember-ui/utils/window-docs';

/**
 * The organization's settings and the user's account are settings pages that
 * belong to no dock module: on the canvas they open as settings pages (B1),
 * each in its own window, and the dock's settings rail lists their pages,
 * extension pages (`console:settings`, `console:account`) included.
 *
 * System admin is one too: its navigation is the dock's rail ("System admin"),
 * its core groups, extension groups and extensions' panels each a titled group,
 * and every page opens in the admin window with its own title and guide.
 */

/** A registered menu item as a rail page on its `virtual` route; panel items carry the panel's title as their group. */
function virtualPage(route, item, group = null) {
    return { id: `${route}:${item.slug}:${item.view ?? ''}`, title: item.title, icon: item.icon, route, slug: item.slug, view: item.view, group };
}

/** Extensions' pages in `index` order, as registered where two share one; a page without an index comes after those with one. */
export function byIndex(items) {
    const rank = (item) => (Number.isFinite(Number(item?.index)) && item?.index !== null ? Number(item.index) : Infinity);
    return items
        .map((item, position) => ({ item, position }))
        .sort((a, b) => rank(a.item) - rank(b.item) || a.position - b.position)
        .map(({ item }) => item);
}

function registryPages(appInstance, registry, route) {
    const menuService = appInstance.lookup('service:universe/menu-service');
    const items = byIndex((menuService.getMenuItems(registry) || []).filter((item) => !item._isPanelItem)).map((item) => virtualPage(route, item));
    const panels = (menuService.getMenuPanels(registry) || []).flatMap((panel) => (panel.items || []).map((item) => virtualPage(route, item, panel.title)));
    return [...items, ...panels];
}

/** An admin page (`admin-navigation`) as a rail page: a route page, or a panel page on `console.admin.virtual`. */
function adminPage(page, group) {
    const base = { id: `admin:${page.id}`, title: page.title, icon: page.icon, group, badge: page.badge ?? null };
    if (page.route) {
        return { ...base, route: page.route };
    }
    // A page opens on its first tab, as the old rail's links did.
    return { ...base, route: 'console.admin.virtual', slug: page.slug, view: page.view, query: { tab: null, section: null, query: null } };
}

/** The guide for each admin page, by page id, and by tab where a tab has its own. */
const ADMIN_DOCS = {
    organizations: 'platform/identity-and-access/organizations',
    'people:users': 'platform/identity-and-access/users',
    'security:sign-in': 'platform/system-setup/two-factor-authentication',
    'security:traffic': 'platform/system-setup/sms-guard',
    branding: 'platform/system-setup/branding',
    'platform:messaging': { default: 'platform/system-setup/mail', push: 'platform/system-setup/push-notifications' },
    'platform:storage': 'platform/system-setup/filesystem',
    'platform:infrastructure': { default: 'platform/system-setup/queue', realtime: 'platform/system-setup/socket' },
    'platform:services': 'platform/system-setup/services',
    'platform:maps-and-routing': 'fleet-ops/settings/map',
    'platform:navigator-app': 'fleet-ops/settings/navigator-app',
    'extensions:extensions': { default: 'platform/extensions/managing-extensions', registry: 'platform/extensions/instance-registration' },
};

/** The guide for the admin page `routeInfo` shows, or null for the docs home. */
export function adminDocsFor(routeInfo) {
    const name = routeInfo?.name ?? '';
    const query = routeInfo?.queryParams ?? {};
    let id = null;
    if (name.startsWith('console.admin.virtual')) {
        const slug = routeInfo.params?.slug ?? routeInfo.parent?.params?.slug;
        id = slug && query.view ? `${slug}:${query.view}` : null;
    } else if (name.startsWith('console.admin.organizations')) {
        id = 'organizations';
    } else if (name.startsWith('console.admin.branding')) {
        id = 'branding';
    }
    const docs = ADMIN_DOCS[id];
    if (docs && typeof docs === 'object') {
        return docs[query.tab] ?? docs.default;
    }
    return docs ?? null;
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

    registerSettingsScope('console.admin', {
        title: 'System admin',
        heading: 'System admin',
        // Each page (and each section an extension adds to one) reports its own edits to the settings bar with `Settings::Draft`.
        reportsDrafts: true,
        // Looked up on render, like the menu service above; badges (Overview's, the scheduler's) are tracked there.
        pages: () => {
            const navigation = appInstance.lookup('service:admin-navigation');
            return [
                ...navigation.groups.flatMap((group) => group.pages.map((page) => adminPage(page, group.title ?? null))),
                ...navigation.extensions.flatMap((extension) => extension.pages.map((page) => adminPage(page, extension.title))),
            ];
        },
    });
    registerWindowDocs('console.admin', adminDocsFor);
}

export default {
    name: 'register-settings-scopes',
    after: 'load-extensions',
    initialize,
};
