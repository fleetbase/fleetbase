export function initialize(application) {
    const leafletService = application.lookup('service:leaflet');
    if (leafletService) {
        leafletService.load({
            onReady: function (L) {
                // Point the default marker icons at root-absolute URLs. Leaflet
                // otherwise builds a relative path (assets/images/marker-icon.png)
                // from its auto-detected imagePath, which 404s on nested routes
                // and leaves map markers missing (issue #808). Deleting
                // _getIconUrl stops Leaflet prepending imagePath to these URLs,
                // which would duplicate the path.
                delete L.Icon.Default.prototype._getIconUrl;
                L.Icon.Default.mergeOptions({
                    iconUrl: '/assets/images/marker-icon.png',
                    iconRetinaUrl: '/assets/images/marker-icon-2x.png',
                    shadowUrl: '/assets/images/marker-shadow.png',
                });

                // This will prevent the awkward scroll bug produced by Chrome browsers
                // https://github.com/Leaflet/Leaflet/issues/4125#issuecomment-356289643
                L.Control.include({
                    _refocusOnMap: L.Util.falseFn,
                });
            },
        });
    }
}

export default {
    name: 'load-leaflet',
    initialize,
};
