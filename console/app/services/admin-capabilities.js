import Service, { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';

/**
 * What the server's System admin API can do (`GET admin/capabilities`), so a
 * page or action whose endpoint has not shipped yet is shown disabled with a
 * short note instead of failing. A server without the endpoint has none of them.
 *
 * `PENDING` names the core-api pull request that adds each capability.
 */
export const PENDING = {
    audit_log: { pr: 'A', title: 'the admin audit log' },
    confirm: { pr: 'A', title: 'two-factor re-confirmation for admins' },
    security_policy: { pr: 'A', title: 'the admin security policy' },
    retention: { pr: 'A', title: 'data retention settings' },
    org_moderation: { pr: 'B', title: 'organization moderation' },
    org_archive: { pr: 'B', title: 'archiving organizations' },
    org_limits: { pr: 'B', title: 'organization limits' },
    org_update: { pr: 'B', title: 'editing any organization' },
    user_directory: { pr: 'B', title: 'the users directory across organizations' },
    user_moderation: { pr: 'B', title: 'user moderation' },
    user_sessions: { pr: 'B', title: 'listing and revoking sessions' },
    user_two_fa_reset: { pr: 'B', title: 'resetting a user’s two-factor' },
    user_admin_grant: { pr: 'B', title: 'granting and revoking system admin' },
    user_password_reset: { pr: 'B', title: 'admin password resets' },
    user_verify: { pr: 'B', title: 'admin verification' },
    user_activity: { pr: 'B', title: 'a user’s activity' },
    impersonation: { pr: 'B', title: 'logged, time-limited impersonation' },
    health: { pr: 'C', title: 'live health checks' },
    jobs: { pr: 'C', title: 'failed jobs and queues' },
    schedule_run: { pr: 'C', title: 'running a scheduled task now' },
    backup_download: { pr: 'C', title: 'downloading backups' },
    backup_verify: { pr: 'C', title: 'verifying backups' },
    backup_restore: { pr: 'C', title: 'restoring backups' },
    mail_previews: { pr: 'D', title: 'email previews' },
};

/** The core-api pull requests, once open: `{ A: 1234 }`. */
export const PULL_REQUESTS = { A: 357, B: 359, C: 360 };

export default class AdminCapabilitiesService extends Service {
    @service fetch;
    @tracked capabilities = {};
    @tracked loaded = false;
    #loading = null;

    load() {
        if (!this.#loading) {
            this.#loading = this.fetch
                .get('admin/capabilities')
                .then((response) => {
                    this.capabilities = response?.capabilities ?? {};
                })
                .catch(() => {
                    this.capabilities = {};
                })
                .finally(() => {
                    this.loaded = true;
                });
        }
        return this.#loading;
    }

    /** Bound, so a template can call it as a helper: `(this.adminCapabilities.has "audit_log")`. */
    has = (key) => {
        return this.capabilities?.[key] === true;
    };

    /** "Needs organization moderation on the server (core-api PR #1234)."; empty once the server has it. */
    note = (key) => {
        if (this.has(key)) {
            return '';
        }
        const pending = PENDING[key];
        if (!pending) {
            return 'Not available on this server yet.';
        }
        const pr = PULL_REQUESTS[pending.pr];
        return `Needs ${pending.title} on the server (core-api ${pr ? `PR #${pr}` : `PR ${pending.pr}, not merged yet`}).`;
    };
}
