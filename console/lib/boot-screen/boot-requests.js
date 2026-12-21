/**
 * Asks the API what start-up needs while the scripts are still downloading, so the answers are
 * there when the scripts are. Who asks for one of these later takes the answer from
 * `fleetbaseEarly` (ember-core's utils/early-response), and asks again itself when there is
 * none, or it failed: leaving one out, or this whole file, costs time and nothing else.
 *
 * Signed out: the engine list, and whether this is a new installation. Signed in: the engine
 * lists, the session, the person, their organizations and the branding.
 */
(function (w, d) {
    try {
        var read = function (key) {
            return JSON.parse(w.localStorage.getItem(key));
        };
        // The part of config/environment.js this needs, written in by index.js.
        var env = w.fleetbaseBootConfig;
        var early = (w.fleetbaseEarly = {});
        var ask = function (url, token, credentials) {
            var response = w.fetch(url, { credentials: credentials || 'same-origin', headers: token ? { Authorization: 'Bearer ' + token } : {} });
            early[url] = { response: response, token: token, at: Date.now() };
            return response;
        };

        var session = (read('ember_simple_auth-session') || {}).authenticated || {};
        var token = session.token || null;
        var options = read('@fleetbase/storage:user-options') || {};
        // These add a header, and see other data.
        var isSandbox = options[session.user + ':sandbox'] || options[session.user + ':test-key'];

        var preload = function (engine) {
            // An engine this console was built with, whose release is not used.
            if (d.querySelector('meta[name="' + engine.name + '/config/environment"]')) {
                return;
            }
            [engine.routes, engine.hostApp, engine.extension].forEach(function (file) {
                if (typeof file === 'string' && file) {
                    var link = d.createElement('link');
                    link.rel = 'preload';
                    link.as = 'script';
                    link.href = /^([a-z][a-z0-9+.-]*:|\/)/i.test(file) ? file : engine.baseUrl + file;
                    d.head.appendChild(link);
                }
            });
        };

        var start = function (config) {
            var host = config.API_HOST || env.host || w.location.protocol + '//' + w.location.hostname;
            var api = host + '/' + (config.API_NAMESPACE || env.namespace) + '/';
            var registry = host + '/~registry/v1/engines';

            ask(registry + '/runtime', token)
                .then(function (response) {
                    return response.ok ? response.clone().json() : null;
                })
                .then(function (list) {
                    ((list && list.engines) || [])
                        .filter(function (engine) {
                            return engine.baseUrl;
                        })
                        .forEach(preload);
                })
                .catch(function () {});

            var also = [];
            if (token) {
                also = ['auth/session'].concat(isSandbox ? [] : ['users/me', 'auth/organizations', 'settings/branding']);
                ask(registry, token).catch(function () {});
            } else if (/^\/(auth(\/login)?\/?)?$/.test(w.location.pathname)) {
                also = ['onboard/should-onboard'];
            }
            also.forEach(function (path) {
                ask(api + path, token, 'include').catch(function () {});
            });
        };

        // Where the API is: the same places, in the same order, as app/utils/runtime-config.js.
        if (env.disableRuntimeConfig) {
            start({});
        } else {
            var saved = read('fleetbase_runtime_config');
            var isFresh = saved && w.localStorage.getItem('fleetbase_runtime_config_version') === env.version && Date.now() - saved.timestamp < 3600000;
            if (isFresh && env.isProduction) {
                start(saved.config);
            } else {
                ask('/fleetbase.config.json')
                    .then(function (response) {
                        return response.ok ? response.clone().json() : {};
                    })
                    .then(start)
                    .catch(function () {});
            }
        }
    } catch (e) {
        w.fleetbaseEarly = w.fleetbaseEarly || {};
    }
})(window, document);
