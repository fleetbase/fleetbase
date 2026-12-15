import Controller from '@ember/controller';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';

/**
 * The scheduled tasks: a list in the admin panel (J4); a task's logs open in a sheet over it.
 */
export default class ConsoleAdminScheduleMonitorController extends Controller {
    @service intl;
    @service router;

    get columns() {
        const t = (key) => this.intl.t(`console.admin.schedule-monitor.${key}`);
        return [
            { label: t('name'), valuePath: 'name', width: '300px', resizable: true },
            { label: t('type'), valuePath: 'type', width: '110px' },
            { label: t('timezone'), valuePath: 'timezone', width: '110px' },
            { label: t('last-started'), valuePath: 'last_started_at_fmt' },
            { label: t('last-finished'), valuePath: 'last_finished_at_fmt' },
            { label: t('last-failure'), valuePath: 'last_failed_at_fmt' },
        ];
    }

    @action openLogs(task) {
        return this.router.transitionTo('console.admin.schedule-monitor.logs', task);
    }
}
