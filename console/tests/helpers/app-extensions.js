/**
 * Gives this test its own `application.extensions`.
 *
 * Every test boots the app, and `load-extensions` fetches /extensions.json without the test
 * waiting for it: a late answer replaced a list set on the shared application mid-test. The
 * owner gets an application of its own instead, so neither that answer nor another test
 * reaches the list, and nothing has to be put back afterwards.
 */
export function stubApplicationExtensions(owner, extensions) {
    const application = Object.create(owner.application, {
        extensions: { value: extensions, writable: true, configurable: true, enumerable: true },
    });
    owner.application = application;
    return application;
}
