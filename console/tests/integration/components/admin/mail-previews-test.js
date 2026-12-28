import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, fillIn, waitFor } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import AdminMailPreviewsComponent from '@fleetbase/console/components/admin/mail-previews';
import AdminCapabilitiesService from '@fleetbase/console/services/admin-capabilities';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';

const EMAILS = [
    {
        id: 'core-confirm',
        name: 'Confirm your email',
        package: 'Core',
        group: 'Sign-up',
        sent: 'When an account is created',
        to: 'The person signing up',
        class: 'VerificationMail',
        previewable: true,
    },
    { id: 'core-invite', name: 'Organization invite', package: 'Core', group: 'Team', sent: null, to: null, class: 'UserInvited', previewable: true },
    { id: 'fleet-ops-split', name: 'Order Split', package: 'Fleet-Ops', group: 'Not previewable', sent: null, to: null, class: 'OrderSplit', previewable: false },
];

module('Integration | Component | admin/mail-previews', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.live = true;
        this.responses = { 'admin/mail-previews': { emails: EMAILS } };
        for (const email of EMAILS) {
            this.responses[`admin/mail-previews/${email.id}`] = {
                email: { ...email, subject: `Subject of ${email.name}`, from: 'Fleetbase <hello@example.com>', html: `<p>${email.name}</p>` },
            };
        }

        this.owner.register(
            'service:fetch',
            class extends Service {
                get(path) {
                    const response = context.responses[path];
                    return response instanceof Error ? Promise.reject(response) : Promise.resolve(response);
                }
            }
        );
        this.owner.register(
            'service:admin-capabilities',
            class extends Service {
                loaded = true;
                has = () => context.live;
                note = () => '';
            }
        );
    });

    test('it groups the emails by extension and opens the first', async function (assert) {
        await render(hbs`<Admin::MailPreviews />`);
        await waitFor('[data-test-mail-previews-frame]');

        assert.dom('[data-test-mail-previews-package]').exists({ count: 2 });
        assert.dom('[data-test-mail-previews-item="core-confirm"]').hasAttribute('aria-current', 'true');
        assert.dom('[data-test-mail-previews-subject]').hasText('Subject of Confirm your email');
        assert.dom('[data-test-mail-previews-sent]').hasText('When an account is created');
        assert.dom('[data-test-mail-previews-frame]').hasAttribute('srcdoc', '<p>Confirm your email</p>');
        assert.dom('[data-test-mail-previews-frame]').hasAttribute('sandbox', '');

        await click('[data-test-mail-previews-width="phone"]');
        assert.dom('[data-test-mail-previews-frame]').hasClass('is-phone');
    });

    test('it searches the list and says when nothing matches', async function (assert) {
        await render(hbs`<Admin::MailPreviews />`);
        await waitFor('[data-test-mail-previews-item]');

        await fillIn('[data-test-mail-previews-search]', 'core invite');
        assert.dom('[data-test-mail-previews-item]').exists({ count: 1 });

        await fillIn('[data-test-mail-previews-search]', 'nothing like it');
        assert.dom('[data-test-mail-previews-none]').exists();
    });

    test('an email without a sample, and one that fails to render, say so', async function (assert) {
        this.responses['admin/mail-previews/core-invite'] = new Error('This email could not be rendered: no view');
        await render(hbs`<Admin::MailPreviews />`);
        await waitFor('[data-test-mail-previews-frame]');

        await click('[data-test-mail-previews-item="fleet-ops-split"]');
        await waitFor('[data-test-mail-previews-unavailable]');
        assert.dom('[data-test-mail-previews-frame]').doesNotExist();

        await click('[data-test-mail-previews-item="core-invite"]');
        await waitFor('[data-test-mail-previews-error]');
        assert.dom('[data-test-mail-previews-error]').includesText('no view');
    });

    test('a list that fails to load can be tried again', async function (assert) {
        const list = this.responses['admin/mail-previews'];
        this.responses['admin/mail-previews'] = new Error('offline');
        await render(hbs`<Admin::MailPreviews />`);
        await waitFor('.console-admin-pending button');

        this.responses['admin/mail-previews'] = list;
        await click('.console-admin-pending button');
        await waitFor('[data-test-mail-previews-frame]');
        assert.dom('[data-test-mail-previews-item]').exists({ count: 3 });
    });

    test('an email that fails without a reason still says it could not be shown', async function (assert) {
        this.responses['admin/mail-previews/core-confirm'] = Object.assign(new Error(), { message: undefined });
        await render(hbs`<Admin::MailPreviews />`);
        await waitFor('[data-test-mail-previews-error]');

        assert.dom('[data-test-mail-previews-error]').includesText('This email could not be rendered.');
        assert.dom('[data-test-mail-previews-frame]').doesNotExist();
    });

    test('nothing opens by itself when no email has a sample', async function (assert) {
        this.responses['admin/mail-previews'] = { emails: EMAILS.filter((email) => !email.previewable) };
        await render(hbs`<Admin::MailPreviews />`);
        await waitFor('[data-test-mail-previews-item]');

        assert.dom('[data-test-mail-previews-item]').exists({ count: 1 });
        assert.dom('[data-test-mail-previews-item="fleet-ops-split"]').doesNotHaveAttribute('aria-current');
        assert.dom('.console-mail-previews-head').doesNotExist();
    });

    test('a response without a list shows an empty list, not a failure', async function (assert) {
        this.responses['admin/mail-previews'] = {};
        await render(hbs`<Admin::MailPreviews />`);

        assert.dom('[data-test-mail-previews]').exists();
        assert.dom('[data-test-mail-previews-item]').doesNotExist();
        assert.dom('.console-admin-pending').doesNotExist();
    });

    module('opened before the server has said what it can do', function (hooks) {
        hooks.beforeEach(function () {
            this.responses['admin/capabilities'] = new Promise((resolve) => (this.answer = (capabilities) => resolve({ capabilities })));
            this.owner.register('service:admin-capabilities', AdminCapabilitiesService);
        });

        test('it waits for the answer, then loads the emails', async function (assert) {
            await render(hbs`<Admin::MailPreviews />`);
            assert.dom('[data-test-mail-previews-waiting]').exists();
            assert.dom('[data-test-admin-pending]').doesNotExist('an unanswered question is not an older server');

            this.answer({ mail_previews: true });
            await waitFor('[data-test-mail-previews-frame]');
            assert.dom('[data-test-mail-previews-item]').exists({ count: 3 });
            assert.dom('[data-test-mail-previews-waiting]').doesNotExist();
        });

        test('it shows the note once an older server has answered', async function (assert) {
            await render(hbs`<Admin::MailPreviews />`);
            assert.dom('[data-test-mail-previews-waiting]').exists();

            this.answer({});
            await waitFor('[data-test-admin-pending="mail_previews"]');
            assert.dom('[data-test-mail-previews-waiting]').doesNotExist();
        });
    });

    test('an older server gets a note instead of a failing list', async function (assert) {
        this.live = false;
        const captured = captureComponent(this.owner, 'admin/mail-previews', AdminMailPreviewsComponent);
        await render(hbs`<Admin::MailPreviews />`);

        assert.dom('[data-test-admin-pending="mail_previews"]').exists();
        const { emails, listFailed, preview, error } = captured.instance;
        assert.deepEqual({ emails, listFailed, preview, error }, { emails: [], listFailed: false, preview: null, error: null }, 'nothing was loaded and nothing failed');
    });
});
