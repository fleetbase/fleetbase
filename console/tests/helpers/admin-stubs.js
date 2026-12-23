import Service from '@ember/service';

/**
 * Stubs for the System admin components' tests: a fetch service answered from a route
 * table, and a notifications service that records what it was told.
 *
 *     const stubs = stubAdminServices(this.owner, { jobs: true });
 *     stubs.routes['get admin/jobs/queues'] = { queues: [] };
 *     stubs.routes['post admin/jobs/failed/retry'] = new Error('nope');      // rejects
 *     stubs.routes['get admin/users'] = (query) => ({ users: [] });          // computed
 *
 * A route not in the table answers `{}`. Every call is kept in `stubs.requests` as
 * `{ method, path, data, options }`. The capabilities are set on the real
 * admin-capabilities service, so templates and components read them as in the app.
 *
 * @param {Owner} owner The test container owner
 * @param {Object} capabilities The server's capabilities, e.g. `{ jobs: true }`
 */
export function stubAdminServices(owner, capabilities = {}) {
    const stubs = {
        requests: [],
        routes: {},
        notifications: { success: [], error: [], warning: [], info: [], serverError: [] },
    };

    const respond = (method, path, data, options) => {
        stubs.requests.push({ method, path, data, options });
        let answer = stubs.routes[`${method} ${path}`];
        if (typeof answer === 'function') {
            try {
                answer = answer(data, options);
            } catch (error) {
                return Promise.reject(error);
            }
        }
        if (answer instanceof Error) {
            return Promise.reject(answer);
        }
        return Promise.resolve(answer === undefined ? {} : answer);
    };

    class FetchStub extends Service {
        get(path, query, options) {
            return respond('get', path, query, options);
        }
        post(path, data, options) {
            return respond('post', path, data, options);
        }
        put(path, data, options) {
            return respond('put', path, data, options);
        }
        patch(path, data, options) {
            return respond('patch', path, data, options);
        }
        delete(path, data, options) {
            return respond('delete', path, data, options);
        }
    }

    class NotificationsStub extends Service {
        success(message) {
            stubs.notifications.success.push(message);
        }
        error(message) {
            stubs.notifications.error.push(message);
        }
        warning(message) {
            stubs.notifications.warning.push(message);
        }
        info(message) {
            stubs.notifications.info.push(message);
        }
        serverError(error) {
            stubs.notifications.serverError.push(error?.message ?? error);
        }
    }

    owner.register('service:fetch', FetchStub);
    owner.register('service:notifications', NotificationsStub);
    const service = owner.lookup('service:admin-capabilities');
    service.capabilities = capabilities;
    service.loaded = true;
    stubs.capabilities = service;

    return stubs;
}

/** Lets native promises (which settled() does not track) resolve. */
export function flush() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

export default stubAdminServices;
