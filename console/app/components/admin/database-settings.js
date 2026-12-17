import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { loadHealthChecks } from '../../utils/admin/health-check';

/**
 * Platform › Infrastructure › Database: read-only. The connection comes from the
 * server's environment (the DB_* variables), so this only reports whether the
 * database and the cache answer, from the live health checks, and links to backups.
 */
export default class AdminDatabaseSettingsComponent extends Component {
    @service fetch;
    @service adminCapabilities;

    @tracked health = null;
    @tracked loaded = false;

    constructor() {
        super(...arguments);
        loadHealthChecks(this.fetch, this.adminCapabilities, ['database', 'cache']).then((checks) => {
            if (!this.isDestroying && !this.isDestroyed) {
                this.health = checks;
                this.loaded = true;
            }
        });
    }

    get hasLiveChecks() {
        return this.adminCapabilities.has('health');
    }

    get pendingNote() {
        return this.adminCapabilities.note('health');
    }

    get database() {
        return this.health?.database ?? null;
    }

    get cache() {
        return this.health?.cache ?? null;
    }
}
