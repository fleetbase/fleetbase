import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import Controller from '@ember/controller';
import Service from '@ember/service';

// Captures whatever the controller hands to the modals manager so the modal's
// `confirm` callback can be driven directly.
class ModalsManagerStub extends Service {
    lastOptions = null;
    shown = [];

    show(name, options) {
        this.shown.push(name);
        this.lastOptions = options;
        return Promise.resolve();
    }

    setOption(key, value) {
        this.lastOptions[key] = value;
    }

    getOption(key) {
        return this.lastOptions[key];
    }
}

class NotificationsStub extends Service {
    successes = [];
    errors = [];
    success(m) {
        this.successes.push(m);
    }
    serverError(e) {
        this.errors.push(e);
    }
}

class ConsoleStub extends Controller {
    calls = [];
    switchOrganization(organization) {
        this.calls.push(['switchOrganization', organization]);
        return Promise.resolve();
    }
    createOrJoinOrg(...args) {
        this.calls.push(['createOrJoinOrg', ...args]);
    }
}

// A stand-in for the modal instance passed to `confirm`.
function fakeModal() {
    return {
        loading: false,
        startLoading() {
            this.loading = true;
        },
        stopLoading() {
            this.loading = false;
        },
    };
}

/** An organization owned by someone else, with several members. */
function organization(attrs = {}) {
    return {
        id: 'org_1',
        name: 'Acme',
        ownerId: 'user_9',
        users_count: 3,
        users: [
            { id: 'user_2', name: 'Mia Tan' },
            { id: 'user_3', name: 'Ben Ong' },
        ],
        calls: [],
        loadUsers(params) {
            this.calls.push(['loadUsers', params]);
        },
        transferOwnership(newOwnerId, params) {
            this.calls.push(['transferOwnership', newOwnerId, params]);
            return Promise.resolve();
        },
        leave() {
            this.calls.push(['leave']);
            return Promise.resolve();
        },
        save() {
            this.calls.push(['save']);
            return Promise.resolve();
        },
        rollbackAttributes() {
            this.calls.push(['rollbackAttributes']);
        },
        ...attrs,
    };
}

const owned = (attrs) => organization({ ownerId: 'user_1', ...attrs });
const GLOBEX = { id: 'org_2', name: 'Globex', ownerId: 'user_9', users_count: 2 };
const INVITATION = { id: 'inv_1', organization: { id: 'org_5', name: 'Initech' } };

module('Unit | Controller | console/account/organizations', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        this.owner.register('service:modals-manager', ModalsManagerStub);
        this.owner.register('service:notifications', NotificationsStub);
        this.owner.register('controller:console', ConsoleStub);

        // Registered before the controller is looked up — the controller resolves its
        // injections on creation, so a stub registered later would never reach it and the
        // real fetch service would issue a request.
        const context = this;
        this.requests = [];
        this.failure = null;
        class FetchStub extends Service {
            post(path, payload) {
                return this.answer('post', path, payload);
            }
            delete(path) {
                return this.answer('delete', path);
            }
            answer(...request) {
                context.requests.push(request);
                return context.failure ? Promise.reject(context.failure) : Promise.resolve({});
            }
        }
        this.owner.register('service:fetch', FetchStub);

        this.controller = this.owner.lookup('controller:console/account/organizations');
        this.console = this.owner.lookup('controller:console');
        this.modals = this.owner.lookup('service:modals-manager');
        this.notifications = this.owner.lookup('service:notifications');
        this.controller.currentUser.userSnapshot = { id: 'user_1', company_uuid: 'org_1' };

        // The real one leaves the page.
        this.opened = [];
        this.controller.organizations.open = (name) => this.opened.push(name);

        // router is the built-in RouterService, which owner.register cannot swap.
        this.refreshed = 0;
        this.controller.router.refresh = () => this.refreshed++;

        /** The menu of one row, each item as `[label, why it cannot be chosen]`. */
        this.menu = (index = 0) => this.controller.rows[index].items.map(({ label, description, disabled }) => [label, disabled ? description : null]);
    });

    module('rows', function () {
        test('there are none before the list is loaded', function (assert) {
            this.controller.model = undefined;

            assert.deepEqual(this.controller.rows, []);
        });

        test('each says which one is open and what the person is there', function (assert) {
            this.controller.model = [owned(), { ...GLOBEX, role: 'Dispatcher' }, { id: 'org_3', name: 'Initech' }];

            assert.deepEqual(
                this.controller.rows.map(({ organization: { name }, isCurrent, role }) => [name, isCurrent, role]),
                [
                    ['Acme', true, 'Owner'],
                    ['Globex', false, 'Dispatcher'],
                    ['Initech', false, 'Member'],
                ]
            );
        });

        test('an owner can edit, give away and leave the open one', function (assert) {
            this.controller.model = [owned(), GLOBEX];

            assert.deepEqual(this.menu(), [
                ['Edit', null],
                ['Give to someone else', null],
                ['Leave', null],
            ]);
        });

        test('a member can only leave', function (assert) {
            this.controller.model = [organization(), GLOBEX];

            assert.deepEqual(this.menu(), [['Leave', null]]);
        });

        test('one that is not open must be opened first', function (assert) {
            this.controller.model = [organization(), owned({ id: 'org_2' })];

            assert.deepEqual(this.menu(1), [
                ['Edit', 'Open it first'],
                ['Give to someone else', 'Open it first'],
                ['Leave', 'Open it first'],
            ]);
        });

        test('its only member can neither give it away nor leave', function (assert) {
            this.controller.model = [owned({ users_count: 1 }), GLOBEX];

            assert.deepEqual(this.menu(), [
                ['Edit', null],
                ['Give to someone else', 'You are its only member'],
                ['Leave', 'You are its only member'],
            ]);
        });

        test('the only organization cannot be left', function (assert) {
            this.controller.model = [owned()];

            assert.deepEqual(this.menu(), [
                ['Edit', null],
                ['Give to someone else', null],
                ['Leave', 'It is your only organization'],
            ]);
        });

        test('the menu items do what they say', function (assert) {
            const acme = owned();
            this.controller.model = [acme, GLOBEX];
            const [edit, give, leave] = this.controller.rows[0].items;

            edit.action();
            assert.strictEqual(this.controller.edited, acme);

            give.action();
            assert.strictEqual(this.modals.lastOptions.title, 'Give Acme to someone else');

            leave.action();
            assert.strictEqual(this.modals.lastOptions.title, 'Choose a new owner first');
        });
    });

    test('opening one and adding one go through the console', async function (assert) {
        await this.controller.openOrganization(GLOBEX);
        this.controller.addOrganization({ type: 'click' });

        assert.deepEqual(this.console.calls, [['switchOrganization', GLOBEX], ['createOrJoinOrg']]);
    });

    module('invitations', function () {
        test('joining opens the organization', async function (assert) {
            await this.controller.joinOrganization(INVITATION);

            assert.deepEqual(this.requests, [['post', 'auth/join-organization', { next: 'org_5' }]]);
            assert.deepEqual(this.opened, ['Initech']);
        });

        test('declining says so', async function (assert) {
            this.controller.organizations.invitations = [INVITATION];
            await this.controller.declineInvitation(INVITATION);

            assert.deepEqual(this.requests, [['delete', 'auth/invitations/inv_1']]);
            assert.deepEqual(this.controller.organizations.invitations, []);
            assert.deepEqual(this.notifications.successes, ['Invitation from Initech declined']);
        });

        test('a failure is reported', async function (assert) {
            this.failure = new Error('expired');
            await this.controller.joinOrganization(INVITATION);
            await this.controller.declineInvitation(INVITATION);

            assert.deepEqual(this.notifications.errors, [this.failure, this.failure]);
            assert.deepEqual(this.notifications.successes, []);
            assert.deepEqual(this.opened, []);
        });
    });

    module('leaving', function () {
        test('a member leaves, and lands in the one that is left', async function (assert) {
            const acme = organization();
            this.controller.model = [acme, GLOBEX];
            this.controller.leaveOrganization(acme);

            const options = this.modals.lastOptions;
            assert.deepEqual(this.modals.shown, ['modals/leave-organization']);
            assert.strictEqual(options.title, 'Leave Acme?');
            assert.strictEqual(options.organization, acme);
            assert.notOk(options.needsOwner);

            const modal = fakeModal();
            await options.confirm(modal);
            assert.deepEqual(acme.calls, [['leave']]);
            assert.deepEqual(this.opened, ['Globex']);
            assert.true(modal.loading, 'it stays busy until the page has left');
        });

        test('with several left, the server chooses: no name is given', async function (assert) {
            const acme = organization();
            this.controller.model = [acme, GLOBEX, { id: 'org_3', name: 'Initech' }];
            this.controller.leaveOrganization(acme);
            await this.modals.lastOptions.confirm(fakeModal());

            assert.deepEqual(this.opened, [null]);
        });

        test('a failure is reported and the person stays', async function (assert) {
            const error = new Error('nope');
            const acme = organization({ leave: () => Promise.reject(error) });
            this.controller.model = [acme, GLOBEX];
            this.controller.leaveOrganization(acme);

            const modal = fakeModal();
            assert.true(this.modals.lastOptions.keepOpen, 'the dialog stays to try again');
            await this.modals.lastOptions.confirm(modal);
            assert.false(modal.loading);
            assert.deepEqual(this.notifications.errors, [error]);
            assert.deepEqual(this.opened, []);
        });

        test('an owner names the new one first', async function (assert) {
            const acme = owned();
            this.controller.model = [acme, GLOBEX];
            this.controller.leaveOrganization(acme);

            const options = this.modals.lastOptions;
            assert.deepEqual(this.modals.shown, ['modals/leave-organization']);
            assert.strictEqual(options.title, 'Choose a new owner first');
            assert.true(options.needsOwner);
            assert.true(options.leave);
            assert.true(options.acceptButtonDisabled, 'not before someone is chosen');
            assert.strictEqual(options.acceptButtonText, 'Give it and leave');
            assert.deepEqual(acme.calls, [['loadUsers', { exclude: ['user_1'] }]], 'the other members are offered');

            options.selectNewOwner('user_2');
            assert.strictEqual(options.newOwnerId, 'user_2');
            assert.false(options.acceptButtonDisabled);
            assert.strictEqual(options.acceptButtonText, 'Give it to Mia Tan and leave');

            await options.confirm(fakeModal());
            assert.deepEqual(acme.calls.at(-1), ['transferOwnership', 'user_2', { leave: true }]);
            assert.deepEqual(this.opened, ['Globex']);
            assert.deepEqual(this.notifications.successes, [], 'the next page says where they are');
        });
    });

    module('giving it to someone else', function () {
        test('the person stays, and the list is loaded again', async function (assert) {
            const acme = owned();
            this.controller.model = [acme];
            this.controller.giveOrganization(acme);

            const options = this.modals.lastOptions;
            assert.strictEqual(options.title, 'Give Acme to someone else');
            assert.false(options.leave);
            assert.strictEqual(options.acceptButtonText, 'Give it');

            options.selectNewOwner('user_3');
            assert.strictEqual(options.acceptButtonText, 'Give it to Ben Ong');

            await options.confirm(fakeModal());
            assert.deepEqual(acme.calls.at(-1), ['transferOwnership', 'user_3', {}]);
            assert.deepEqual(this.notifications.successes, ['Acme has a new owner']);
            assert.strictEqual(this.refreshed, 1);
            assert.deepEqual(this.opened, []);
        });

        test('a member who is not listed keeps the plain button', function (assert) {
            const acme = owned({ users: undefined });
            this.controller.model = [acme];
            this.controller.giveOrganization(acme);
            const options = this.modals.lastOptions;

            options.selectNewOwner('user_2');
            assert.strictEqual(options.acceptButtonText, 'Give it');
            assert.false(options.acceptButtonDisabled);

            options.selectNewOwner(null);
            assert.true(options.acceptButtonDisabled, 'and nobody blocks it');
        });

        test('a failure is reported and nothing changes', async function (assert) {
            const error = new Error('nope');
            const acme = owned({ transferOwnership: () => Promise.reject(error) });
            this.controller.model = [acme];
            this.controller.giveOrganization(acme);
            this.modals.lastOptions.selectNewOwner('user_2');

            const modal = fakeModal();
            assert.true(this.modals.lastOptions.keepOpen, 'the dialog stays to try again');
            await this.modals.lastOptions.confirm(modal);
            assert.false(modal.loading);
            assert.deepEqual(this.notifications.errors, [error]);
            assert.strictEqual(this.refreshed, 0);
        });
    });

    module('editing', function () {
        test('saving closes the sheet and loads the list again', async function (assert) {
            const acme = owned();
            this.controller.editOrganization(acme);
            assert.strictEqual(this.controller.edited, acme);

            assert.true(await this.controller.saveOrganization(acme));
            assert.deepEqual(acme.calls, [['save']]);
            assert.strictEqual(this.controller.edited, null);
            assert.strictEqual(this.refreshed, 1);
        });

        test('one that could not be saved keeps the sheet open', async function (assert) {
            const error = new Error('nope');
            const acme = owned({ save: () => Promise.reject(error) });
            this.controller.editOrganization(acme);

            assert.false(await this.controller.saveOrganization(acme));
            assert.strictEqual(this.controller.edited, acme);
            assert.deepEqual(this.notifications.errors, [error]);
            assert.strictEqual(this.refreshed, 0);
        });

        test('closing the sheet drops the edits, unless they are being saved', function (assert) {
            const acme = owned();
            this.controller.editOrganization(acme);
            this.controller.closeSheet();
            assert.deepEqual(acme.calls, [['rollbackAttributes']]);
            assert.strictEqual(this.controller.edited, null);

            const saving = owned({ isSaving: true });
            this.controller.editOrganization(saving);
            this.controller.closeSheet();
            assert.deepEqual(saving.calls, []);

            this.controller.closeSheet();
            assert.strictEqual(this.controller.edited, null, 'closing it twice is harmless');
        });
    });
    test('no organization is open in the sheet at first', function (assert) {
        assert.strictEqual(this.owner.lookup('controller:console/account/organizations').edited, null);
    });
});
