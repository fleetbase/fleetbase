import Controller from '@ember/controller';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';

/**
 * MA2: Maintenance › Jobs and schedule. Three tabs (Schedule, Failed jobs,
 * Queues) kept in `?tab=`; a task's logs open in a sheet over the list.
 */
export default class ConsoleAdminScheduleMonitorController extends Controller {
    @service router;
    @tracked tab = null;
    queryParams = ['tab'];

    @action setTab(tab) {
        this.tab = tab === 'schedule' ? null : tab;
    }

    @action openLogs(task) {
        return this.router.transitionTo('console.admin.schedule-monitor.logs', task);
    }

    @action refresh() {
        return this.router.refresh('console.admin.schedule-monitor');
    }
}
