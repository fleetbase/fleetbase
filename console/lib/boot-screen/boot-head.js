/**
 * Runs before the style files. Sets the theme, and turns the style file tags that follow
 * into a comment: a style file in the head keeps the page blank until it has arrived.
 * boot-screen.js puts them back, in the same place and order, as files that do not.
 *
 * Where inline scripts are not allowed neither runs: the tags stay as they are and the
 * page shows the plain start message.
 */
(function (w, d) {
    var boot = (w.fleetbaseBoot = { theme: 'dark', user: null, saved: null });
    var read = function (key) {
        try {
            return JSON.parse(w.localStorage.getItem(key));
        } catch (e) {
            return null;
        }
    };

    try {
        var session = (read('ember_simple_auth-session') || {}).authenticated || {};
        boot.user = session.token && session.user ? String(session.user) : null;

        // The rule of ember-core's theme service: the person's choice, else dark.
        var options = read('@fleetbase/storage:user-options') || {};
        boot.theme = options[(boot.user || 'anon') + ':theme'] === 'light' ? 'light' : 'dark';

        // The language's file (lib/locale-files) comes with the scripts, not after them.
        var locale = options[(boot.user || 'anon') + ':locale'];
        var files = d.querySelector('meta[name="fleetbase:locales"]');
        var file = files && JSON.parse(files.content)[String(locale).toLowerCase().replace(/_/g, '-')];
        if (file) {
            var link = d.createElement('link');
            link.rel = 'preload';
            link.as = 'script';
            link.href = file;
            d.head.appendChild(link);
        }

        var saved = read('fleetbase:boot-desk');
        boot.saved = saved && saved.v === 1 ? saved : null;
        d.documentElement.setAttribute('data-boot-theme', boot.theme);
        d.documentElement.lang = (boot.saved && boot.saved.lang) || 'en';

        if (d.currentScript && d.readyState === 'loading') {
            d.write('<!' + '--');
            boot.held = true;
        }
    } catch (e) {
        boot.error = e;
    }
})(window, document);
