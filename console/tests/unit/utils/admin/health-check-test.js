import { module, test } from 'qunit';
import { loadHealthChecks, HEALTH_LABELS } from '@fleetbase/console/utils/admin/health-check';

const capabilities = (has, extra = {}) => ({ has: (key) => has && key === 'health', ...extra });
const fetching = (report) => ({ get: async (path) => (typeof report === 'function' ? report(path) : report) });

module('Unit | Utility | admin/health-check', function () {
    test('a server without live checks has none', async function (assert) {
        let loaded = 0;
        const result = await loadHealthChecks(fetching({}), capabilities(false, { load: async () => loaded++ }), ['queue']);
        assert.strictEqual(result, null);
        assert.strictEqual(loaded, 1, 'the capabilities are loaded first');
    });

    test('each requested check becomes a row, in the check’s own words where it has them', async function (assert) {
        const report = {
            checks: [
                { key: 'queue', status: 'ok', summary: '3 workers', detail: 'redis' },
                { key: 'database', status: 'warning' },
                { key: 'cache', status: 'critical' },
                { key: 'storage', status: 'mystery' },
            ],
        };
        let asked;
        const result = await loadHealthChecks(
            fetching((path) => {
                asked = path;
                return report;
            }),
            capabilities(true),
            ['queue', 'database', 'cache', 'storage', 'mail']
        );

        assert.strictEqual(asked, 'admin/health');
        assert.deepEqual(result.queue, { status: 'ok', label: 'Running', tone: 'ok', summary: '3 workers', detail: 'redis' });
        assert.deepEqual(result.database, { status: 'warning', label: 'Slow', tone: 'warn', summary: '', detail: '' });
        assert.deepEqual(result.cache, { status: 'critical', label: HEALTH_LABELS.critical, tone: 'crit', summary: '', detail: '' }, 'no word of its own for critical');
        assert.deepEqual(result.storage, { status: 'mystery', label: 'mystery', tone: 'neutral', summary: '', detail: '' }, 'an unknown status and a check without words');
        assert.strictEqual(result.mail, null, 'a check the server did not send');
    });

    test('a report without checks, no keys, and a failed request', async function (assert) {
        assert.deepEqual(await loadHealthChecks(fetching(null), capabilities(true), ['queue']), { queue: null });
        assert.deepEqual(await loadHealthChecks(fetching({ checks: [] }), capabilities(true)), {});
        const failing = { get: async () => Promise.reject(new Error('down')) };
        assert.strictEqual(await loadHealthChecks(failing, capabilities(true), ['queue']), null);
    });
});
