import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled, click, fillIn } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminMailSettingsComponent from '@fleetbase/console/components/admin/mail-settings';

/**
 * Lets the services fetch (a native promise, which settled() does not track) resolve.
 */
function flush() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

module('Integration | Component | admin/mail-settings', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.mailConfig = {
            mailers: ['smtp', 'ses', 'custom-relay'],
            mailer: 'smtp',
            fromName: 'Fleetbase',
            fromAddress: 'hello@fleetbase.test',
            smtpHost: 'smtp.acme.test',
            smtpPort: 465,
            smtpEncryption: 'tls',
            smtpPassword: 'hunter2',
        };
        this.servicesConfig = { awsRegion: 'eu-west-1', awsKey: 'AKIA' };
        this.fail = {};
        this.testResult = { status: 'success', message: 'Test email sent.' };

        class FetchStub extends Service {
            get(path) {
                context.requests.push({ method: 'get', path });
                if (path === 'settings/services-config') {
                    return context.fail.services ? Promise.reject(new Error('services failed')) : Promise.resolve(context.servicesConfig);
                }
                return context.pending ?? Promise.resolve(context.mailConfig);
            }
            post(path, payload) {
                context.requests.push({ method: 'post', path, payload });
                if (context.fail.post) {
                    return Promise.reject(new Error('post failed'));
                }
                return Promise.resolve(path === 'settings/test-mail-config' ? context.testResult : { status: 'OK' });
            }
        }
        class NotificationsStub extends Service {
            successes = [];
            errors = [];
            success(message) {
                this.successes.push(message);
            }
            serverError(error) {
                this.errors.push(error.message);
            }
        }
        class CurrentUserStub extends Service {
            email = 'admin@fleetbase.test';
        }

        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:notifications', NotificationsStub);
        this.owner.register('service:current-user', CurrentUserStub);
        this.notifications = () => this.owner.lookup('service:notifications');

        const captured = captureComponent(this.owner, 'admin/mail-settings', AdminMailSettingsComponent);
        this.build = async () => {
            await render(hbs`<Admin::MailSettings />`);
            await flush();
            await settled();
            return captured.instance;
        };
    });

    test('it shows the SMTP delivery and sender, with nothing to save', async function (assert) {
        const component = await this.build();

        assert.deepEqual(
            this.requests.map(({ path }) => path),
            ['settings/mail-config', 'settings/services-config']
        );
        assert.deepEqual(
            component.mailerOptions,
            [
                { key: 'smtp', label: 'SMTP' },
                { key: 'ses', label: 'Amazon SES' },
                { key: 'custom-relay', label: 'custom-relay' },
            ],
            'the server’s mailers, a mailer without a name under its key'
        );
        assert.dom('[data-test-mail-mailer] option').exists({ count: 3 });
        assert.dom('[data-test-mail-mailer]').hasValue('smtp');
        assert.strictEqual(component.mailerName, 'SMTP');
        assert.dom('#mail-smtpHost').hasValue('smtp.acme.test');
        assert.dom('#mail-smtpPort').hasAttribute('type', 'number');
        assert.dom('#mail-smtpPassword').hasAttribute('type', 'password', 'a secret is masked');
        assert.dom('#mail-smtpPassword').hasAttribute('autocomplete', 'new-password');
        assert.dom('#mail-smtpHost').hasAttribute('type', 'text');
        assert.dom('[data-test-admin-mail]').containsText('Seconds', 'a field’s own line shows');
        assert.dom('[aria-label="TLS encryption"]').hasAttribute('aria-checked', 'true');
        assert.dom('#mail-from-name').hasValue('Fleetbase');
        assert.dom('#mail-from-address').hasValue('hello@fleetbase.test');
        assert.deepEqual(component.aws, { region: 'eu-west-1', configured: true });
        assert.deepEqual(component.changes, []);
        assert.false(component.isSes);
    });

    test('without a list from the server every known mailer is offered', async function (assert) {
        this.mailConfig = { mailer: 'log' };
        const component = await this.build();

        assert.strictEqual(component.mailerOptions.length, 11);
        assert.deepEqual(component.mailerOptions.at(-1), { key: 'failover', label: 'Failover' });
        assert.strictEqual(component.mailerName, 'Log only (nothing is sent)');
        assert.deepEqual(component.fields, [], 'a mailer without its own fields shows none');
    });

    test('edits are listed by their labels, and discard puts every field back', async function (assert) {
        const component = await this.build();

        await fillIn('#mail-smtpHost', 'smtp.other.test');
        await fillIn('#mail-from-name', 'Acme');
        await click('[aria-label="TLS encryption"]');
        assert.strictEqual(component.smtpEncryption, null);
        assert.deepEqual(component.changes, ['From name', 'Encryption', 'Host']);

        component.discard();
        await settled();
        assert.strictEqual(component.smtpHost, 'smtp.acme.test');
        assert.strictEqual(component.fromName, 'Fleetbase');
        assert.strictEqual(component.smtpEncryption, 'tls');
        assert.deepEqual(component.changes, []);
    });

    test('changing the mailer shows its own fields; SES borrows the AWS keys', async function (assert) {
        const component = await this.build();

        await fillIn('[data-test-mail-mailer]', 'ses');
        assert.strictEqual(component.mailer, 'ses');
        assert.true(component.isSes);
        assert.deepEqual(component.fields, []);
        assert.dom('[data-test-admin-mail]').containsText('eu-west-1');
        assert.dom('[data-test-admin-mail]').containsText('Shared with AWS');
        assert.dom('[data-test-admin-mail]').containsText('Must be verified in SES');
        assert.deepEqual(component.changes, ['Mailer']);

        component.setMailer('microsoft-graph');
        await settled();
        assert.deepEqual(
            component.fields.map(({ key }) => key),
            ['microsoftGraphClient_id', 'microsoftGraphClient_secret', 'microsoftGraphTenant_id']
        );
        await click('[aria-label="Save to sent items"]');
        assert.true(component.microsoftGraphSave_to_sent_items, 'a toggle hands its value, not an event');
        assert.deepEqual(component.changes, ['Mailer', 'Save to sent items']);
    });

    test('SES without AWS keys says so', async function (assert) {
        this.mailConfig = { mailer: 'ses' };
        this.servicesConfig = {};
        const component = await this.build();

        assert.deepEqual(component.aws, { region: undefined, configured: false });
        assert.dom('[data-test-admin-mail]').containsText('No AWS keys');
    });

    test('services that cannot be read leave the AWS state unknown', async function (assert) {
        this.fail.services = true;
        const component = await this.build();

        assert.strictEqual(component.aws, null);
        assert.deepEqual(this.notifications().errors, [], 'it is not reported: only SES reads it');
    });

    test('a test goes to the admin through the settings as they stand', async function (assert) {
        const component = await this.build();

        await click('[data-test-mail-send-test]');
        assert.true(component.testing);
        assert.dom('#mail-test-to').hasValue('admin@fleetbase.test');

        await fillIn('#mail-smtpHost', 'smtp.unsaved.test');
        await component.sendTest.perform();
        await settled();

        const sent = this.requests.at(-1);
        assert.strictEqual(sent.path, 'settings/test-mail-config');
        assert.strictEqual(sent.payload.smtp.host, 'smtp.unsaved.test', 'unsaved edits are used');
        assert.true(component.testSucceeded);
        assert.ok(/^\d+\.\d$/.test(component.testTook), 'the time it took, to a tenth of a second');
        assert.dom('[data-test-mail-test] [role="status"]').hasClass('is-ok');
        assert.dom('[data-test-mail-test] [role="status"]').containsText('Sent through SMTP in');
        assert.dom('[data-test-mail-test] [role="status"]').containsText('Test email sent.');

        await click('[data-test-mail-send-test]');
        assert.false(component.testing, 'the button closes it again');
        assert.strictEqual(component.testResponse, null);
        assert.strictEqual(component.testTook, null);
    });

    test('a test the server rejects reports its reason', async function (assert) {
        this.testResult = { status: 'error', message: 'Connection refused' };
        const component = await this.build();

        assert.notOk(component.testSucceeded, 'no test yet');
        await click('[data-test-mail-send-test]');
        await component.sendTest.perform();
        await settled();

        assert.false(component.testSucceeded);
        assert.dom('[data-test-mail-test] [role="status"]').hasClass('is-critical');
        assert.dom('[data-test-mail-test] [role="status"]').doesNotContainText('Sent through');
        assert.dom('[data-test-mail-test] [role="status"]').containsText('Connection refused');
    });

    test('saving sends every mailer’s settings, then the bar clears', async function (assert) {
        const component = await this.build();

        await fillIn('#mail-from-name', 'Acme');
        await component.saveAll.perform();
        await settled();

        const { path, payload } = this.requests.at(-1);
        assert.strictEqual(path, 'settings/mail-config');
        assert.strictEqual(payload.mailer, 'smtp');
        assert.deepEqual(payload.from, { address: 'hello@fleetbase.test', name: 'Acme' });
        assert.strictEqual(payload.smtp.host, 'smtp.acme.test');
        assert.deepEqual(Object.keys(payload).sort(), ['from', 'mailer', 'mailgun', 'microsoftGraph', 'postmark', 'resend', 'sendgrid', 'smtp']);
        assert.deepEqual(component.changes, []);
        assert.strictEqual(component.saved.fromName, 'Acme');
        assert.deepEqual(this.notifications().successes, ['Mail configuration saved.']);
    });

    test('a failed save keeps the edits', async function (assert) {
        const component = await this.build();

        await fillIn('#mail-from-name', 'Acme');
        this.fail.post = true;
        await component.saveAll.perform();

        assert.deepEqual(component.changes, ['From name']);
        assert.deepEqual(this.notifications().errors, ['post failed']);
    });

    test('before the settings load, there is nothing to compare', async function (assert) {
        const component = await this.build();
        component.saved = null;

        assert.deepEqual(component.changes, []);
    });

    test('while the settings load, the settings bar is told of no changes', async function (assert) {
        let resolve;
        this.pending = new Promise((done) => (resolve = done));
        await render(hbs`<Admin::MailSettings />`);
        const drafts = this.owner.lookup('service:settings-draft');

        assert.strictEqual(drafts.sources.length, 1);
        assert.deepEqual(drafts.editedSources, [], 'nothing loaded, nothing to compare');

        resolve(this.mailConfig);
        await flush();
        await settled();
        await fillIn('#mail-from-name', 'Acme');
        assert.deepEqual(drafts.editedSources[0].fields, ['From name']);
    });

    test('a test through a mailer the console has no name for is reported under its key', async function (assert) {
        const component = await this.build();

        await fillIn('[data-test-mail-mailer]', 'custom-relay');
        assert.strictEqual(component.mailerName, 'custom-relay');
        await click('[data-test-mail-send-test]');
        await component.sendTest.perform();
        await settled();
        assert.dom('[data-test-mail-test] [role="status"]').containsText('Sent through custom-relay in');
    });
});
