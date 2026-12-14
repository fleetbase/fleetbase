import { module, test } from 'qunit';
import { initialize } from '@fleetbase/console/instance-initializers/load-leaflet';

module('Unit | Instance Initializer | load-leaflet', function () {
    test('it loads leaflet and patches Control to stop refocusing the map', function (assert) {
        let loadOptions;
        initialize({
            lookup: () => ({
                load(options) {
                    loadOptions = options;
                },
            }),
        });

        assert.strictEqual(typeof loadOptions.onReady, 'function', 'an onReady callback is supplied');

        // Drive onReady with a stand-in for the Leaflet global.
        let included;
        loadOptions.onReady({
            Control: {
                include(mixin) {
                    included = mixin;
                },
            },
            Icon: {
                Default: {
                    prototype: { _getIconUrl() {} },
                    mergeOptions() {},
                },
            },
            Util: { falseFn: 'false-fn' },
        });

        assert.deepEqual(included, { _refocusOnMap: 'false-fn' }, 'map refocusing is disabled');
    });

    test('it points default marker icons at root-absolute URLs', function (assert) {
        let loadOptions;
        initialize({
            lookup: () => ({
                load(options) {
                    loadOptions = options;
                },
            }),
        });

        // Stand-in for L.Icon.Default: _getIconUrl is what prepends the
        // auto-detected imagePath, and mergeOptions captures the icon URLs.
        let mergedOptions;
        const iconDefault = {
            prototype: { _getIconUrl() {} },
            mergeOptions(options) {
                mergedOptions = options;
            },
        };

        loadOptions.onReady({
            Control: { include() {} },
            Icon: { Default: iconDefault },
            Util: { falseFn: 'false-fn' },
        });

        assert.strictEqual(iconDefault.prototype._getIconUrl, undefined, '_getIconUrl is deleted so Leaflet does not prepend imagePath');
        assert.deepEqual(
            mergedOptions,
            {
                iconUrl: '/assets/images/marker-icon.png',
                iconRetinaUrl: '/assets/images/marker-icon-2x.png',
                shadowUrl: '/assets/images/marker-shadow.png',
            },
            'marker icon URLs are root-absolute, so they resolve on nested routes'
        );
    });

    test('it is a no-op when the leaflet service is unavailable', function (assert) {
        initialize({ lookup: () => undefined });

        assert.ok(true, 'no error is thrown without a leaflet service');
    });
});
