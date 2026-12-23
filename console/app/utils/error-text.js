/**
 * The words to show beside a field for a failed request: the server's own, else `fallback`.
 *
 * @param {Error|Object|String} error
 * @param {String} [fallback]
 */
export default function errorText(error, fallback = '') {
    const text = typeof error === 'string' ? error : (error?.message ?? error?.errors?.[0]);
    return typeof text === 'string' && text.trim() ? text : fallback;
}
