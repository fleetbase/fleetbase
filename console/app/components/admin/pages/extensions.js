import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { CORE_GROUPS } from '../../../services/admin-navigation';
import { task } from 'ember-concurrency';
import { format, isValid, parseISO } from 'date-fns';
import { taskState } from '../../../utils/admin/operations';

const REGISTRY_BRIDGE = '@fleetbase/registry-bridge-engine';

const NAMES = {
    fleetops: 'Fleet-Ops',
    ai: 'AI',
    iam: 'IAM',
    dev: 'Developers',
    'registry-bridge': 'Registry Bridge',
    'customer-portal': 'Customer Portal',
    storefront: 'Storefront',
    ledger: 'Ledger',
    pallet: 'Pallet',
    rentals: 'Rentals',
    vroom: 'VROOM',
    valhalla: 'Valhalla',
    billing: 'Billing',
    solid: 'Solid',
    quickbooks: 'QuickBooks',
    xero: 'Xero',
};

/** "@fleetbase/fleetops-engine" → "Fleet-Ops". */
export function extensionName(packageName = '') {
    const key = String(packageName)
        .replace(/^@[^/]+\//, '')
        .replace(/-engine$/, '');
    return NAMES[key] ?? key.replace(/(^|-)([a-z])/g, (match, dash, letter) => `${dash ? ' ' : ''}${letter.toUpperCase()}`);
}

/** "@fleetbase/fleetops-engine" → "fleetops": the namespace of its console commands ("fleetops:dispatch-orders"). */
export function commandNamespace(packageName = '') {
    return String(packageName)
        .replace(/^@[^/]+\//, '')
        .replace(/-engine$/, '');
}

/**
 * An extension's health (EX1): its own checks in `admin/health` (`extension`, core-api) and its
 * scheduled tasks (by command namespace). The worst tone wins; the label counts what needs a look.
 * Null when it registers neither: there is nothing to report.
 *
 * @returns {{ tone: String, label: String, title: String }|null}
 */
export function extensionHealth(packageName, { checks = [], tasks = [] } = {}, now = Date.now()) {
    const prefix = `${commandNamespace(packageName)}:`;
    const own = (checks ?? []).filter((check) => check?.extension === packageName);
    const states = (tasks ?? []).filter((task) => String(task?.name ?? '').startsWith(prefix)).map((task) => ({ task, state: taskState(task, now) }));
    if (!own.length && !states.length) {
        return null;
    }

    const failing = states.filter(({ state }) => state.id === 'failed');
    const stale = states.filter(({ state }) => state.id === 'stale');
    const critical = own.filter((check) => check.status === 'critical');
    const warning = own.filter((check) => check.status === 'warning' || check.status === 'unknown');
    const parts = [
        critical.length ? `${critical.length} critical` : null,
        failing.length ? `${failing.length} failing` : null,
        stale.length ? `${stale.length} stale` : null,
        warning.length ? `${warning.length} ${warning.length === 1 ? 'warning' : 'warnings'}` : null,
    ].filter(Boolean);
    const tone = critical.length || failing.length ? 'crit' : stale.length || warning.length ? 'warn' : 'ok';
    const title = [
        ...[...critical, ...warning].map((check) => `${check.title}: ${check.summary}`),
        ...failing.map(({ task }) => `${task.name}: failed`),
        ...stale.map(({ task }) => `${task.name}: stale`),
    ].join('\n');
    const checked = [
        own.length ? `${own.length} ${own.length === 1 ? 'check' : 'checks'}` : null,
        states.length ? `${states.length} scheduled ${states.length === 1 ? 'task' : 'tasks'}` : null,
    ]
        .filter(Boolean)
        .join(' and ');

    return { tone, label: parts.length ? parts.join(' · ') : 'OK', title: title || `${checked}, all fine` };
}

/** The engine a registered page or section comes from. */
function engineOf(component) {
    if (!component) {
        return null;
    }
    if (typeof component === 'string' && component.startsWith('#extension-component')) {
        return component.split(':')[1];
    }
    return component.engine ?? null;
}

/** "console:admin:platform:maps-and-routing" → "Platform › Maps and routing". */
function slotLabel(registry, pages) {
    const match = /^console:admin:([^:]+)(?::(.+))?$/.exec(registry);
    if (!match) {
        return registry;
    }
    const [, group, page] = match;
    const groupTitle = CORE_GROUPS.find((entry) => entry.slug === group)?.title;
    const pageTitle = pages.find((entry) => entry.group === group && (entry.view === page || entry.id === page))?.title;
    if (group === 'organization') {
        return `Organization sheet › ${page}`;
    }
    if (group === 'dashboard') {
        return 'Overview';
    }
    return [groupTitle ?? group, pageTitle ?? page].filter(Boolean).join(' › ');
}

/**
 * Extensions › Extensions (EX1): what is installed, its version, and where each
 * adds admin pages (its own, or ones joining a core group) and sections in core
 * pages. A row opens the extension's sheet.
 */
export default class AdminPagesExtensionsComponent extends Component {
    @service adminNavigation;
    @service('universe/registry-service') registryService;
    @service fetch;
    @service adminCapabilities;
    @tracked selectedName = null;
    /** What the Health column reads: `admin/health`'s checks and the scheduled tasks. */
    @tracked health = { checks: [], tasks: [] };
    /** Registry Bridge's config (`~registry/v1/registry-extensions/config`): this instance's registration. */
    @tracked registry = null;

    constructor() {
        super(...arguments);
        if (this.installed.some((extension) => extension.name === REGISTRY_BRIDGE)) {
            this.loadRegistry.perform();
        }
        this.loadHealth.perform();
    }

    @task *loadHealth() {
        const quiet = (promise) => promise.catch(() => null);
        if (!this.adminCapabilities.loaded) {
            yield this.adminCapabilities.load();
        }
        const [report, tasks] = yield Promise.all([this.adminCapabilities.has('health') ? quiet(this.fetch.get('admin/health')) : null, quiet(this.fetch.get('schedule-monitor/tasks'))]);
        this.health = { checks: report?.checks ?? [], tasks: Array.isArray(tasks) ? tasks : (tasks?.tasks ?? []) };
    }

    @task *loadRegistry() {
        try {
            this.registry = yield this.fetch.get('registry-extensions/config', {}, { namespace: '~registry/v1' });
        } catch {
            this.registry = null;
        }
    }

    /**
     * EX1's line above the table: whether this instance is linked to the registry, as one callout.
     * Linked and confirmed is quiet; an unconfirmed owner or no registration leads to the Registry connection tab.
     */
    get registryCallout() {
        const config = this.registry;
        if (!config) {
            return null;
        }
        const instance = config.instance ?? {};
        const auto = `auto-registration ${config.auto_register?.enabled ? 'on' : 'off'}`;
        if (instance.registered !== true) {
            return { tone: 'warn', icon: 'link-slash', text: `Registry not linked · register this instance to install from the registry · ${auto}`, action: 'Set up' };
        }
        const date = parseISO(String(instance.registered_at ?? ''));
        const registered = isValid(date) ? ` registered ${format(date, 'd MMM')}` : '';
        const linked = `Registry linked · instance ${instance.id}${registered}`;
        if (instance.linked === false) {
            const owner = instance.owner_status === 'pending' ? 'owner confirmation sent' : 'no owner confirmed';
            return { tone: 'warn', icon: 'user-clock', text: `${linked} · ${owner} · ${auto}`, action: 'Confirm owner' };
        }
        return { tone: 'ok', icon: 'check', text: `${linked} · owner confirmed · ${auto}`, action: null };
    }

    get installed() {
        const application = getOwner(this).application;
        return application?.extensions ?? [];
    }

    get rows() {
        const pages = this.adminNavigation.pages;
        return this.installed
            .map((extension) => {
                const ownPages = pages.filter((page) => engineOf(page.item?.component) === extension.name);
                const sections = this.#sectionsOf(extension.name, pages);
                const summary = [
                    ownPages.length ? ownPages.map((page) => page.title).join(', ') : null,
                    sections.length ? `${sections.length} section${sections.length === 1 ? '' : 's'} in core pages` : null,
                ]
                    .filter(Boolean)
                    .join(' · ');
                return {
                    name: extension.name,
                    title: extensionName(extension.name),
                    version: extension.version ?? '—',
                    pages: ownPages.map((page) => ({ ...page, path: [this.#groupTitle(page), page.title].filter(Boolean).join(' › ') })),
                    sections,
                    summary: summary || 'Nothing in admin',
                    health: extensionHealth(extension.name, this.health),
                };
            })
            .sort((a, b) => b.pages.length + b.sections.length - (a.pages.length + a.sections.length) || a.title.localeCompare(b.title));
    }

    get selected() {
        return this.rows.find((row) => row.name === this.selectedName) ?? null;
    }

    get tabs() {
        return [
            { id: 'installed', label: 'Installed', count: this.installed.length },
            { id: 'registry', label: 'Registry connection' },
        ];
    }

    @action open(row) {
        this.selectedName = row.name;
        this.adminNavigation.setTrail([{ label: row.title }]);
    }

    @action close() {
        this.selectedName = null;
        this.adminNavigation.setTrail([]);
    }

    @action openPage(page) {
        this.close();
        this.adminNavigation.open(page);
    }

    willDestroy() {
        super.willDestroy(...arguments);
        this.adminNavigation.setTrail([]);
    }

    #groupTitle(page) {
        const core = CORE_GROUPS.find((group) => group.slug === page.group);
        return core ? core.title : page.groupTitle;
    }

    #sectionsOf(engine, pages) {
        const sections = [];
        const registries = this.registryService.registries;
        if (!registries) {
            return sections;
        }
        for (const [name, section] of registries.entries()) {
            if (!/^console:admin|^fleet-ops:component:admin/.test(name)) {
                continue;
            }
            for (const component of section?.components ?? []) {
                if (engineOf(component) === engine) {
                    sections.push({ registry: name, label: slotLabel(name, pages), name: component.name ?? component.path ?? null });
                }
            }
        }
        return sections;
    }
}
