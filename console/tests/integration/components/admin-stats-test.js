import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { statCard, ADMIN_STATS } from '@fleetbase/console/components/admin-stats';

const metric = (value, current, status = 'neutral') => ({ value, status, sparkline: { data: [0, current] } });

module('Unit | admin-stats | statCard (J4)', function () {
    test('a figure reads as its value, a note and a tone', function (assert) {
        const [orgs, , jobs, attention] = ADMIN_STATS;
        assert.deepEqual((({ value, note, tone }) => ({ value, note, tone }))(statCard(orgs, metric(1248, 6))), { value: '1,248', note: '+6 in 30 days', tone: 'neutral' });
        assert.strictEqual(statCard(jobs, metric(835, 407, 'danger')).tone, 'danger');
        assert.strictEqual(statCard(jobs, metric(835, 407, 'danger')).note, '407 in 30 days');
        assert.strictEqual(statCard(attention, metric(0, 0, 'success')).note, 'All onboarded');
        assert.strictEqual(statCard(attention, metric(3, 2, 'warning')).note, '2 new without onboarding');
        assert.strictEqual(statCard(attention, metric(3, 2, 'warning')).tone, 'warning');
        assert.strictEqual(statCard(attention, metric(0, 0, 'success')).tone, 'ok');
        assert.deepEqual((({ value, note }) => ({ value, note }))(statCard(orgs, null)), { value: '—', note: 'Unavailable' });
        assert.strictEqual(statCard(orgs, {}).value, '0', 'a metric without a value reads 0');
    });
});

module('Integration | Component | admin-stats (J4)', function (hooks) {
    setupRenderingTest(hooks);

    test('it loads the four figures; one that fails reads "—"', async function (assert) {
        const requested = [];
        this.owner.register(
            'service:fetch',
            class extends Service {
                get(path) {
                    requested.push(path);
                    return path.endsWith('failed-jobs') ? Promise.reject(new Error('nope')) : Promise.resolve(metric(9, 1));
                }
            }
        );

        await render(hbs`<AdminStats />`);

        assert.deepEqual(
            requested,
            ADMIN_STATS.map(({ slug }) => `metrics/admin/kpis/${slug}`)
        );
        assert.dom('[data-test-admin-stat]').exists({ count: 4 });
        assert.dom('[data-test-admin-stat="organizations-total"]').includesText('Organizations');
        assert.dom('[data-test-admin-stat="organizations-total"]').includesText('9');
        assert.dom('[data-test-admin-stat="failed-jobs"]').includesText('—');
    });
});
