import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { task } from 'ember-concurrency';

/** Engines that are instance-wide (they serve every organization), not installed per org. */
const INSTANCE_WIDE = ['@fleetbase/registry-bridge-engine', '@fleetbase/ledger-engine', '@fleetbase/iam-engine', '@fleetbase/dev-engine'];

/**
 * OS4: which extensions this organization has. Install or remove for the org
 * waits on core-api PR B; extensions that add a whole tab use the tabs registry.
 */
export default class AdminOrganizationsSheetExtensionsComponent extends Component {
    @service fetch;
    @service adminCapabilities;
    @tracked installed = null;

    constructor() {
        super(...arguments);
        this.load.perform();
    }

    get rows() {
        const extensions = getOwner(this).application?.extensions ?? [];
        const installed = new Set((this.installed ?? []).map((install) => install.extension?.package?.name ?? install.package_name ?? install.name));
        return extensions
            .map((extension) => {
                const name = extension.name ?? extension.package?.name;
                const instanceWide = INSTANCE_WIDE.includes(name);
                return {
                    name,
                    title: extension.fleetbase?.title ?? extension.extension ?? name,
                    version: extension.version,
                    state: instanceWide ? 'Instance-wide' : this.installed === null ? 'Unknown' : installed.has(name) ? 'Installed' : 'Not installed',
                    tone: instanceWide ? 'info' : installed.has(name) ? 'ok' : 'neutral',
                    canInstall: !instanceWide,
                    isInstalled: installed.has(name),
                };
            })
            .sort((a, b) => a.title.localeCompare(b.title));
    }

    get summary() {
        if (this.installed === null && !this.load.isRunning) {
            return `This server cannot list ${this.args.organization.name}'s own installs yet; instance-wide extensions serve every organization.`;
        }
        const count = this.rows.filter((row) => row.isInstalled).length;
        return count ? `${this.args.organization.name} has ${count} extension${count === 1 ? '' : 's'} installed.` : `${this.args.organization.name} has no extensions installed.`;
    }

    @task *load() {
        try {
            const response = yield this.fetch.get(`companies/${this.args.organization.uuid}/extensions`);
            this.installed = response?.installs ?? response?.extensions ?? (Array.isArray(response) ? response : []);
        } catch {
            // No endpoint lists another organization's installs yet: say so instead of "Not installed".
            this.installed = null;
        }
    }
}
