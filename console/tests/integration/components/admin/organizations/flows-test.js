import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, fillIn, select, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import EmberObject from '@ember/object';
import Service from '@ember/service';
import window from 'ember-window-mock';
import { format } from 'date-fns';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminOrganizationsFlowsComponent, { SUSPEND_REASONS, ARCHIVE_REASONS, LIMIT_REASONS, IMPERSONATE_REASONS } from '@fleetbase/console/components/admin/organizations/flows';

const ORG = { uuid: 'org-uuid', public_id: 'company_1', name: 'Acme', users_count: 7, owner: { id: 'o1', uuid: 'owner-uuid', name: 'Olu', email: 'olu@acme.test' } };

const purge = () => {
    const date = new Date();
    date.setDate(date.getDate() + 30);
    return format(date, 'd MMM yyyy');
};

module('Integration | Component | admin/organizations/flows', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/organizations/flows', AdminOrganizationsFlowsComponent);
        this.closed = [];
        this.onClose = (result) => this.closed.push(result);
        this.build = async (flow, capabilities = {}, routes = {}) => {
            const stubs = stubAdminServices(this.owner, capabilities);
            Object.assign(stubs.routes, { 'post admin/confirm': { confirm_token: 'tok' } }, routes);
            this.flow = { organization: ORG, ...flow };
            await render(hbs`<Admin::Organizations::Flows @flow={{this.flow}} @onClose={{this.onClose}} />`);
            return { stubs, component: this.captured.instance };
        };
    });

    test('suspend walks reason, impact preview and the typed name, then posts with the token', async function (assert) {
        const { stubs, component } = await this.build(
            { id: 'suspend' },
            { org_moderation: true },
            {
                'get admin/organizations/org-uuid/impact': { impact: { members: 9, drivers: 3, api_keys: 2, webhooks: 1, owner_email: 'o***@acme.test' } },
                'post admin/organizations/org-uuid/suspend': { audit_log: { id: 'audit_1' } },
            }
        );

        assert.deepEqual(stubs.requests[0].data, { action: 'suspend' });
        assert.deepEqual(
            [component.title, component.icon, component.tone, component.submitText, component.capability],
            ['Suspend Acme', 'pause', 'critical', 'Suspend organization', 'org_moderation']
        );
        assert.deepEqual(component.reasons, SUSPEND_REASONS);
        assert.strictEqual(component.maskedOwnerEmail, 'o***@acme.test', 'an email the server masked is kept');
        assert.false(component.canContinue);

        await select('[data-test-flow-reason]', 'Other');
        assert.false(component.hasReason, 'Other needs words');
        await fillIn('.console-admin-flow-field input[type="text"]', '  chargebacks ');
        assert.strictEqual(component.finalReason, 'chargebacks');
        await fillIn('textarea', 'Call us');
        assert.strictEqual(component.note, 'Call us');

        await click('[data-test-flow-next]');
        assert.deepEqual(
            component.impactRows.map((row) => row.value),
            [9, 3, 2, 1, 'all']
        );
        assert.dom('.console-admin-flow-email').containsText('Reason: chargebacks');

        component.setToggle('signOut', false);
        assert.strictEqual(component.impactRows[0].value, '9 (kept signed in)');
        component.setToggle('signOut', true);

        await click('[data-test-flow-next]');
        await fillIn('[data-test-flow-phrase]', 'acme');
        await fillIn('[data-test-flow-code]', '123456');
        await click('[data-test-flow-submit]');

        const post = stubs.requests.find((request) => request.path === 'admin/organizations/org-uuid/suspend');
        assert.deepEqual(post.data, { reason: 'chargebacks', note: 'Call us', sign_out_members: true, email_owner: true });
        assert.deepEqual(post.options, { headers: { 'X-Admin-Confirm': 'tok' }, rawError: true });
        assert.dom(this.element).containsText('Acme suspended');
        assert.dom(this.element).containsText('Recorded in the audit log as audit_1.');

        await click('[data-test-flow-done]');
        assert.strictEqual(this.closed[0].title, 'Acme suspended');
        assert.deepEqual(this.closed[0].lines.slice(0, 1), [{ label: 'Members signed out', value: 9 }]);
    });

    test('suspend without sign-out or email, and a failure names the reason', async function (assert) {
        const { stubs, component } = await this.build({ id: 'suspend' }, { org_moderation: true }, { 'get admin/organizations/org-uuid/impact': new Error('x') });
        assert.strictEqual(component.impact, null);
        assert.strictEqual(component.members_count, 7, 'the organization count stands in');
        assert.deepEqual(
            component.impactRows.map((row) => row.value),
            [7, '—', 'all', 0, 'all']
        );

        component.setReason({ target: { value: 'Abuse or spam' } });
        component.setToggle('signOut', false);
        component.setField('emailOwner', { target: { type: 'checkbox', checked: false } });
        const result = await component.submit('tok');
        assert.deepEqual(result.lines.slice(0, 2), [
            { label: 'Members signed out', value: 'No' },
            { label: 'Owner emailed', value: 'No' },
        ]);
        assert.deepEqual(stubs.requests.at(-1).data, { reason: 'Abuse or spam', note: null, sign_out_members: false, email_owner: false });

        stubs.routes['post admin/organizations/org-uuid/suspend'] = () => {
            throw { errors: ['Already suspended'] };
        };
        await assert.rejects(component.submit('tok'), /Already suspended/);
        stubs.routes['post admin/organizations/org-uuid/suspend'] = new Error('Network down');
        await assert.rejects(component.submit('tok'), /Network down/);
        stubs.routes['post admin/organizations/org-uuid/suspend'] = () => {
            throw {};
        };
        await assert.rejects(component.submit('tok'), /This could not be done\./);
    });

    test('legacy suspend and restore use today’s status endpoint', async function (assert) {
        const { stubs, component } = await this.build({ id: 'suspend', legacy: true }, {}, { 'get companies/org-uuid/usage': { usage: { users_count: 4, drivers_count: 1 } } });
        assert.deepEqual(component.impact, { members: 4, drivers: 1 });
        assert.deepEqual(
            component.impactRows.map((row) => row.value),
            [4, 1, 'not on this server', 'not on this server', 'not on this server']
        );
        assert.dom(this.element).containsText('This server runs the action as it does today');

        const result = await component.submit(null);
        assert.deepEqual(stubs.requests.at(-1), { method: 'patch', path: 'companies/org-uuid/status', data: { status: 'suspended' }, options: undefined });
        assert.strictEqual(result.title, 'Acme suspended');
        assert.true(result.legacy);

        this.set('flow', { organization: ORG, id: 'unsuspend', legacy: true });
        const restored = await component.submit(null);
        assert.deepEqual(stubs.requests.at(-1).data, { status: 'active' });
        assert.true(restored.legacy);
        assert.strictEqual(restored.title, 'Acme restored');
    });

    test('a legacy flow whose usage fails has no impact', async function (assert) {
        const { component } = await this.build({ id: 'archive', legacy: true }, {}, { 'get companies/org-uuid/usage': new Error('x') });
        assert.strictEqual(component.impact, null);
    });

    test('a legacy flow whose usage answers nothing has empty impact', async function (assert) {
        const { component } = await this.build({ id: 'archive', legacy: true }, {}, { 'get companies/org-uuid/usage': {} });
        assert.deepEqual(component.impact, { members: undefined, drivers: undefined });
    });

    test('unsuspend, restore and cancel deletion need no reason and record one if given', async function (assert) {
        const { stubs, component } = await this.build(
            { id: 'unsuspend' },
            { org_moderation: true },
            {
                'post admin/organizations/org-uuid/unsuspend': { audit_log: { public_id: 'audit_2' } },
            }
        );
        assert.true(component.canContinue);
        assert.strictEqual(component.restoreText, 'Members of Acme can sign in again, API keys work and webhooks resume.');
        assert.deepEqual([component.tone, component.icon, component.submitText], ['info', 'play', 'Restore organization']);
        assert.strictEqual(component.confirmNote, undefined);
        await fillIn('.console-admin-flow-field input', 'Paid');
        await click('[data-test-flow-next]');
        await fillIn('[data-test-flow-code]', '123456');
        await click('[data-test-flow-submit]');
        assert.deepEqual(stubs.requests.find((request) => request.path.endsWith('/unsuspend')).data, { reason: 'Paid' });
        assert.dom(this.element).containsText('Recorded in the audit log as audit_2.');

        this.set('flow', { organization: ORG, id: 'restore' });
        component.reason = '';
        assert.strictEqual(component.restoreText, 'Acme comes back as it was before archiving, and its purge is cancelled.');
        assert.deepEqual([component.title, component.icon, component.submitText], ['Restore Acme from archive', 'box-open', 'Restore organization']);
        const restored = await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { reason: null });
        assert.strictEqual(restored.title, 'Acme restored from archive');

        this.set('flow', { organization: ORG, id: 'unsuspend' });
        const unsuspended = await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { reason: null });
        assert.deepEqual(unsuspended.audit, { public_id: 'audit_2' });

        this.set('flow', { organization: ORG, id: 'cancel-deletion' });
        assert.strictEqual(component.restoreText, 'The scheduled deletion of Acme is cleared. It stays active.');
        assert.deepEqual([component.title, component.icon, component.submitText], ['Cancel the deletion of Acme', 'rotate-left', 'Cancel deletion']);
        const cancelled = await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1), {
            method: 'post',
            path: 'admin/organizations/org-uuid/cancel-deletion',
            data: { reason: 'Cancelled by an admin' },
            options: { headers: { 'X-Admin-Confirm': 'tok' }, rawError: true },
        });
        assert.strictEqual(cancelled.title, 'Deletion of Acme cancelled');
        component.reason = 'Owner asked';
        await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { reason: 'Owner asked' });

        this.set('flow', { organization: ORG, id: 'restore' });
        component.reason = 'Back';
        await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { reason: 'Back' });
    });

    test('archive shows the purge date and posts the archive', async function (assert) {
        const { stubs, component } = await this.build(
            { id: 'archive' },
            { org_moderation: true },
            {
                'get admin/organizations/org-uuid/impact': {},
                'post admin/organizations/org-uuid/archive': { organization: { purge_at: '2027-01-22T00:00:00Z' }, audit_log: { id: 'a3' } },
            }
        );
        assert.strictEqual(component.impact, undefined, 'an answer without impact');
        assert.deepEqual([component.title, component.icon, component.tone, component.submitText], ['Archive Acme', 'box-archive', 'critical', 'Archive organization']);
        assert.deepEqual(component.reasons, ARCHIVE_REASONS);
        assert.strictEqual(component.confirmNote, `Members lose access now. Everything is backed up and purged on ${purge()} unless restored before then.`);
        assert.deepEqual(
            component.impactRows.map((row) => row.value),
            [7, '—', 'all', purge()]
        );
        assert.strictEqual(component.maskedOwnerEmail, 'o***@acme.test');

        component.setReason({ target: { value: 'Inactive organization' } });
        await click('[data-test-flow-next]');
        assert.dom('.console-admin-flow-email').containsText('is archived');

        let result = await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { reason: 'Inactive organization', note: null, email_owner: true });
        assert.deepEqual(result.lines[0], { label: 'Purge', value: format(new Date('2027-01-22T00:00:00Z'), 'd MMM yyyy') });
        assert.strictEqual(result.title, 'Acme archived');

        stubs.routes['post admin/organizations/org-uuid/archive'] = null;
        component.emailOwner = false;
        component.note = 'bye';
        result = await component.submit('tok');
        assert.deepEqual(result.lines, [
            { label: 'Purge', value: purge() },
            { label: 'Owner emailed', value: 'No' },
        ]);
        assert.strictEqual(stubs.requests.at(-1).data.note, 'bye');
    });

    test('limits edits only what changed and saves it with a reason', async function (assert) {
        const { stubs, component } = await this.build(
            { id: 'limits' },
            { org_limits: true },
            {
                'get admin/organizations/org-uuid/limits': {
                    limits: [
                        { key: 'users', title: 'Users', usage: 3, limit: 10 },
                        { key: 'drivers', title: 'Drivers', limit: null, default: 5 },
                    ],
                },
                'put admin/organizations/org-uuid/limits': { audit_log: { id: 'a4' } },
            }
        );
        assert.deepEqual([component.title, component.icon, component.tone, component.submitText], ['Limits for Acme', 'sliders', 'info', 'Save limits']);
        assert.deepEqual(component.reasons, LIMIT_REASONS);
        assert.false(component.canContinue);

        const [users, drivers] = component.limits;
        component.setLimit(users, { target: { value: '10' } });
        assert.deepEqual(component.limitDraft, {}, 'the same limit is no change');
        component.setLimit(users, { target: { value: ' 20 ' } });
        component.setLimit(drivers, { target: { value: '' } });
        assert.deepEqual(component.limitDraft, { users: 20 }, 'clearing a limit that has none is no change');
        component.setLimit(users, { target: { value: '' } });
        assert.deepEqual(component.limitDraft, { users: null }, 'clearing a set limit removes it');
        await fillIn('.console-admin-limit-input', '25');
        assert.deepEqual(component.limitDraft, { users: 25 });
        assert.false(component.canContinue, 'still needs a reason');
        component.setReason({ target: { value: 'Temporary increase' } });
        assert.true(component.canContinue);
        await click('[data-test-flow-next]');
        component.limitDraft = { users: 25, drivers: null };
        await settled();
        assert.dom(this.element).containsText('No limit');

        const result = await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { limits: { users: 25, drivers: null }, reason: 'Temporary increase', email_owner: true });
        assert.deepEqual(result.lines, [
            { label: 'users', value: 25 },
            { label: 'drivers', value: 'No limit' },
        ]);

        stubs.routes['get admin/organizations/org-uuid/limits'] = {};
        await component.prepare.perform();
        assert.deepEqual(component.limits, []);
        stubs.routes['get admin/organizations/org-uuid/limits'] = new Error('x');
        await component.prepare.perform();
        assert.deepEqual(component.limits, []);
    });

    test('transfer picks another member as the new owner', async function (assert) {
        const members = [
            { uuid: 'owner-uuid', name: 'Olu', email: 'olu@acme.test' },
            { uuid: 'm2', name: 'Bea', email: 'bea@acme.test' },
            { id: 'm3', name: 'Cy', email: 'cy@acme.test' },
        ];
        const { stubs, component } = await this.build({ id: 'transfer' }, {}, { 'get companies/company_1/users': { users: members } });
        assert.deepEqual(stubs.requests[0].data, { limit: 500, paginate: 1 });
        assert.deepEqual(
            component.candidates.map((member) => member.name),
            ['Bea', 'Cy'],
            'the owner is not a candidate'
        );
        assert.deepEqual(
            [component.title, component.icon, component.submitText, component.confirmNote],
            ['Transfer ownership of Acme', 'crown', 'Transfer ownership', 'The new owner gets every owner permission at once.']
        );
        assert.false(component.canContinue);

        await select('[data-test-flow-new-owner]', 'm3');
        assert.strictEqual(component.newOwner.name, 'Cy');
        await select('[data-test-flow-new-owner]', '');
        assert.strictEqual(component.newOwner, null);
        await select('[data-test-flow-new-owner]', 'm2');
        assert.true(component.canContinue);

        let result = await component.submit(null);
        assert.deepEqual(stubs.requests.at(-1), { method: 'post', path: 'companies/org-uuid/transfer-ownership', data: { newOwner: 'm2' }, options: undefined });
        assert.deepEqual(result, { title: 'Bea now owns Acme', lines: [{ label: 'Previous owner', value: 'Olu' }] });

        component.newOwner = { id: 'm3', name: 'Cy' };
        this.set('flow', { id: 'transfer', organization: { ...ORG, owner: undefined, owner_uuid: 'm2' } });
        assert.deepEqual(
            component.candidates.map((member) => member.name),
            ['Olu', 'Cy'],
            'owner_uuid names the owner when there is no owner record'
        );
        result = await component.submit(null);
        assert.deepEqual(stubs.requests.at(-1).data, { newOwner: 'm3' });
        assert.deepEqual(result.lines, [{ label: 'Previous owner', value: '—' }]);
        assert.strictEqual(component.maskedOwnerEmail, '—');

        stubs.routes['get companies/company_1/users'] = {};
        await component.prepare.perform();
        assert.deepEqual(component.members, []);
        stubs.routes['get companies/company_1/users'] = new Error('x');
        component.members = members;
        await component.prepare.perform();
        assert.deepEqual(component.members, []);
    });

    test('impersonating the owner is logged, time-limited, and hands over to the impersonation service', async function (assert) {
        const begun = [];
        class ImpersonationStub extends Service {
            begin(token, options) {
                begun.push([token, options]);
                return Promise.resolve();
            }
        }
        this.owner.register('service:admin-impersonation', ImpersonationStub);
        const { stubs, component } = await this.build(
            { id: 'impersonate' },
            { impersonation: true },
            {
                'post admin/impersonations': { token: 'imp-token', impersonation: { expires_at: '2026-12-23T10:30:00Z' } },
            }
        );
        assert.deepEqual(
            [component.title, component.icon, component.tone, component.submitText, component.capability],
            ['Impersonate the owner of Acme', 'right-to-bracket', 'warn', 'Start impersonating', 'impersonation']
        );
        assert.deepEqual(component.reasons, IMPERSONATE_REASONS);
        assert.strictEqual(component.confirmNote, 'You act as the owner. Every page you open is logged against this impersonation.');

        await select('[data-test-flow-reason]', 'Bug report');
        await select('.console-admin-flow-field select:not([data-test-flow-reason])', '60');
        assert.strictEqual(component.minutes, 60);
        await click('[data-test-flow-next]');
        assert.dom(this.element).containsText('60 minutes');

        const result = await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { user: 'owner-uuid', reason: 'Bug report', minutes: 60, notify_user: true, company: 'org-uuid' });
        assert.deepEqual(begun, [['imp-token', { name: 'Olu', expiresAt: '2026-12-23T10:30:00Z' }]]);
        assert.deepEqual(result, { title: 'Impersonating Olu', lines: [] });
    });

    test('legacy impersonation signs in as the owner and reloads', async function (assert) {
        const { stubs, component } = await this.build({ id: 'impersonate', legacy: true }, {}, { 'post auth/impersonate': { token: 'legacy-token' } });
        const transitions = [];
        const authenticated = [];
        let reloads = 0;
        Object.defineProperty(component, 'router', { configurable: true, value: { transitionTo: (...args) => transitions.push(args) } });
        Object.defineProperty(component, 'session', { configurable: true, value: { manuallyAuthenticate: (token) => authenticated.push(token) } });
        window.location.reload = () => reloads++;

        assert.dom(this.element).containsText('This server runs the action as it does today');

        const result = await component.submit(null);
        assert.deepEqual(stubs.requests.at(-1), { method: 'post', path: 'auth/impersonate', data: { user: 'owner-uuid' }, options: undefined });
        assert.deepEqual(transitions, [['console']]);
        assert.deepEqual(authenticated, ['legacy-token']);
        assert.strictEqual(reloads, 1);
        assert.strictEqual(result.title, 'Impersonating Olu');
    });

    test('a record owner, no owner at all, and closing without @onClose', async function (assert) {
        const owner = EmberObject.create({ id: 'o9', uuid: 'u9', name: 'Rec', email: 'rec@x.test' });
        const { component } = await this.build({ id: 'transfer', organization: { ...ORG, owner } }, {}, { 'get companies/company_1/users': { users: [] } });
        assert.deepEqual(component.owner, { id: 'o9', uuid: 'u9', name: 'Rec', email: 'rec@x.test' });
        assert.strictEqual(component.ownerId, 'u9');
        assert.strictEqual(component.maskedOwnerEmail, 'r***@x.test');

        this.set('flow', { id: 'transfer', organization: { ...ORG, owner: { id: 'only-id' } } });
        assert.strictEqual(component.ownerId, 'only-id');

        this.set('flow', { id: 'transfer', organization: undefined });
        assert.strictEqual(component.name, undefined);
        assert.strictEqual(component.owner, undefined);
        assert.strictEqual(component.ownerId, undefined);
        assert.strictEqual(component.members_count, 0);

        this.set('flow', { id: 'other', organization: ORG });
        assert.deepEqual(component.reasons, SUSPEND_REASONS, 'suspend reasons by default');
        assert.strictEqual(component.capability, 'org_moderation');
        assert.true(component.canContinue === false);
        assert.strictEqual(await component.submit('tok'), undefined, 'an unknown action does nothing');

        await render(hbs`<Admin::Organizations::Flows @flow={{this.flow}} />`);
        this.captured.instance.close({});
        assert.ok(true, 'closing without @onClose does not throw');
    });
});
