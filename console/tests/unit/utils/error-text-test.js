import errorText from '@fleetbase/console/utils/error-text';
import { module, test } from 'qunit';

module('Unit | Utility | error-text', function () {
    test('it takes the server’s own words', function (assert) {
        assert.strictEqual(errorText(new Error('Wrong code')), 'Wrong code');
        assert.strictEqual(errorText('Wrong code'), 'Wrong code');
        assert.strictEqual(errorText({ errors: ['Wrong code', 'Another'] }), 'Wrong code');
    });

    test('without any it falls back', function (assert) {
        for (const error of [undefined, null, '', '  ', {}, { errors: [] }, new Error(''), { message: { code: 1 } }]) {
            assert.strictEqual(errorText(error, 'Try again'), 'Try again');
        }
        assert.strictEqual(errorText(null), '');
    });
});
