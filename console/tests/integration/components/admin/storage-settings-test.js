import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminStorageSettingsComponent from '@fleetbase/console/components/admin/storage-settings';

/** Lets the component's native promise chains (which settled() does not track) resolve. */
async function flush(times = 3) {
    for (let i = 0; i < times; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
}

module('Integration | Component | admin/storage-settings', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.services = () => Promise.resolve({ awsKey: 'AKIA123', awsRegion: 'eu-west-1' });
        this.config = { driver: 's3', disks: ['local', 's3', 'gcs', 'azure'], s3Bucket: 'files', s3Url: null, s3Endpoint: null };
        this.postResponse = () => Promise.resolve({ status: 'ok', message: 'Wrote test.txt.' });

        class FetchStub extends Service {
            get(path) {
                context.requests.push({ method: 'get', path });
                return path === 'settings/services-config' ? context.services() : Promise.resolve(context.config);
            }
            post(path, payload) {
                context.requests.push({ method: 'post', path, payload });
                return context.postResponse(path);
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
        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:notifications', NotificationsStub);
        this.notifications = () => this.owner.lookup('service:notifications');
        this.owner.setupRouter();

        const captured = captureComponent(this.owner, 'admin/storage-settings', AdminStorageSettingsComponent);
        this.build = async () => {
            await render(hbs`<Admin::StorageSettings />`);
            await flush();
            return captured.instance;
        };
    });

    test('S3 shows the AWS keys it shares with Services and its own fields', async function (assert) {
        const component = await this.build();

        assert.false(component.isFirstLoad);
        assert.deepEqual(component.aws, { region: 'eu-west-1', configured: true });
        assert.true(component.isS3);
        assert.false(component.isGcs);
        assert.deepEqual(
            component.diskOptions.map((option) => option.label),
            ['Local (server disk)', 'Amazon S3', 'Google Cloud Storage', 'azure']
        );
        assert.strictEqual(component.diskName, 'Amazon S3');
        assert.strictEqual(component.diskSub, 'Kept in an S3 bucket');
        assert.deepEqual(
            component.fields.map((field) => [field.key, field.value]),
            [
                ['s3Bucket', 'files'],
                ['s3Url', null],
                ['s3Endpoint', null],
            ]
        );
        assert.dom('[data-test-admin-storage]').containsText('Shared with AWS').containsText('eu-west-1');
        assert.dom('#storage-s3Bucket').hasValue('files');

        component.setDriver('azure');
        assert.strictEqual(component.diskName, 'azure', 'an unknown disk reads as its key');
        assert.strictEqual(component.diskSub, 'Where uploaded files are kept');
        assert.deepEqual(component.fields, []);
    });

    test('without AWS keys S3 says so; without disks every disk is offered', async function (assert) {
        this.services = () => Promise.resolve(null);
        this.config = { driver: 'local' };
        const component = await this.build();

        assert.deepEqual(component.aws, { region: undefined, configured: false });
        assert.deepEqual(
            component.diskOptions.map((option) => option.key),
            ['local', 'public', 's3', 'gcs']
        );
        component.selectDisk({ target: { value: 's3' } });
        await settled();
        assert.dom('[data-test-admin-storage]').containsText('No AWS keys').containsText('—');
    });

    test('a failed services answer leaves the AWS row unknown', async function (assert) {
        this.services = () => Promise.reject(new Error('forbidden'));
        const component = await this.build();

        assert.strictEqual(component.aws, null);
    });

    test('Google Cloud Storage warns when the environment configures it, and shows its key file', async function (assert) {
        this.config = {
            driver: 'gcs',
            gcsBucket: 'bucket',
            isGoogleCloudStorageEnvConfigued: true,
            gcsCredentialsFileId: 'file-1',
            gcsCredentialsFile: { id: 'file-1', original_filename: 'key.json' },
        };
        const component = await this.build();

        assert.dom('[data-test-storage-gcs-env]').exists();
        assert.dom('[data-test-storage-gcs-key]').containsText('key.json');
        assert.strictEqual(component.savedFile.original_filename, 'key.json');

        component.removeGcsCredentialsFile();
        assert.deepEqual(component.changes, ['Service account key']);
        await settled();
        assert.dom('[data-test-storage-gcs-upload]').exists('without a key the upload shows');

        component.discard();
        assert.strictEqual(component.gcsCredentialsFile.original_filename, 'key.json', 'discard brings the file back');
        assert.deepEqual(component.changes, []);
    });

    test('edits are named in the save bar, then saved', async function (assert) {
        const component = await this.build();
        assert.strictEqual(component.savedFile, null);

        component.set('s3Bucket', { target: { value: 'other' } });
        component.set('s3Url', 'https://cdn.example.com');
        component.setDriver('gcs');
        component.set('gcsBucket', 'gcs-files');
        assert.deepEqual(component.changes, ['Default disk', 'Bucket', 'URL', 'Bucket']);

        await component.saveAll.perform();
        assert.deepEqual(this.requests.at(-1), {
            method: 'post',
            path: 'settings/filesystem-config',
            payload: { driver: 'gcs', s3: { bucket: 'other', url: 'https://cdn.example.com', endpoint: null }, gcsCredentialsFileId: null, gcsBucket: 'gcs-files' },
        });
        assert.deepEqual(component.changes, []);
        assert.deepEqual(this.notifications().successes, ['Filesystem configuration saved.']);

        this.postResponse = () => Promise.reject(new Error('save failed'));
        await component.saveAll.perform();
        assert.deepEqual(this.notifications().errors, ['save failed']);
    });

    test('the test result shows only while its disk is still the one chosen', async function (assert) {
        const component = await this.build();
        assert.strictEqual(component.testResult, null);

        await component.runTest.perform();
        assert.deepEqual(this.requests.at(-1).payload, { disk: 's3' });
        assert.deepEqual(component.testResult, { passed: true, label: 'Passed', tone: 'ok', message: 'Wrote test.txt.' });
        await settled();
        assert.dom('[data-test-storage-test]').containsText('Passed');

        component.setDriver('local');
        assert.strictEqual(component.testResult, null);

        this.postResponse = () => Promise.reject(new Error('access denied'));
        await component.runTest.perform();
        assert.deepEqual(component.testResult, { passed: false, label: 'Failed', tone: 'crit', message: 'access denied' });

        this.postResponse = () => Promise.reject(undefined);
        await component.runTest.perform();
        assert.strictEqual(component.testResult.message, 'The test could not run.');
    });

    test('while the settings load there is nothing to save', async function (assert) {
        let answer;
        const config = this.config;
        this.config = new Promise((resolve) => (answer = () => resolve(config)));
        const component = await this.build();

        assert.true(component.isFirstLoad);
        assert.strictEqual(component.saved, null);
        assert.deepEqual(component.changes, []);

        answer();
        await flush();
        assert.false(component.isFirstLoad);
        assert.ok(component.saved, 'the loaded settings become the baseline');
    });
});
