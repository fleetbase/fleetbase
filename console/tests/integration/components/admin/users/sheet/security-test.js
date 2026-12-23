import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminUsersSheetSecurityComponent from '@fleetbase/console/components/admin/users/sheet/security';

module('Integration | Component | admin/users/sheet/security', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/users/sheet/security', AdminUsersSheetSecurityComponent);
        this.runs = [];
        this.onRun = (item) => this.runs.push(item);
    });

    test('it lists sessions and tokens with where and when', async function (assert) {
        const stubs = stubAdminServices(this.owner, { user_sessions: true });
        stubs.routes['get admin/users/uu1/sessions'] = {
            sessions: [
                { id: 1, kind: 'session', created_at: '2026-12-02T12:00:00', last_used_at: '2026-12-03T12:00:00', current: true },
                { id: 2, kind: 'api_token', created_at: 'bad' },
                { id: 3, kind: 'carrier-pigeon' },
            ],
        };
        this.user = { uuid: 'uu1', id: 'u1' };
        await render(hbs`<Admin::Users::Sheet::Security @user={{this.user}} @onRun={{this.onRun}} />`);
        const component = this.captured.instance;

        assert.deepEqual(
            component.rows.map((row) => [row.where, row.signedIn, row.lastActive]),
            [
                ['Console', '2 Dec', '3 Dec'],
                ['API', null, '—'],
                ['carrier-pigeon', null, '—'],
            ]
        );
        assert.dom('[data-test-user-sessions]').exists();

        stubs.routes['get admin/users/uu1/sessions'] = {};
        await component.load.perform();
        assert.deepEqual(component.sessions, []);
        stubs.routes['get admin/users/uu1/sessions'] = new Error('x');
        await component.load.perform();
        assert.deepEqual(component.sessions, []);
    });

    test('the admin line names who granted it and until when', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        this.user = { id: 'u1', admin: { granted_by: { name: 'Ron' }, expires_at: '2027-01-05T12:00:00' } };
        this.isAdmin = true;
        this.twoFa = false;
        await render(hbs`<Admin::Users::Sheet::Security @user={{this.user}} @isAdmin={{this.isAdmin}} @twoFa={{this.twoFa}} @onRun={{this.onRun}} />`);
        const component = this.captured.instance;

        assert.strictEqual(stubs.requests.length, 0, 'no sessions capability, nothing asked');
        assert.deepEqual(component.rows, []);
        assert.strictEqual(component.adminLine, 'System admin · granted by Ron · until 5 Jan');
        this.set('user', { admin: { granted_by: 'cli' } });
        assert.strictEqual(component.adminLine, 'System admin · granted by cli');
        this.set('user', undefined);
        assert.strictEqual(component.adminLine, 'System admin');

        this.set('isAdmin', false);
        assert.strictEqual(component.adminLine, 'Not an admin · grant needs 2FA on first');
        this.set('twoFa', true);
        assert.strictEqual(component.adminLine, 'Not an admin');

        this.set('user', { id: 'u1' });
        await component.load.perform();
        assert.strictEqual(stubs.requests.at(-1).path, 'admin/users/u1/sessions');
    });
});
