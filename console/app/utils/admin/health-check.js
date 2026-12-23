import { STATUS_TONES } from './operations';

/** What a live check's status reads as on a row's pill. */
export const HEALTH_LABELS = { ok: 'OK', warning: 'Warning', critical: 'Critical', unknown: 'Unknown' };

/** A check's own words for some states, e.g. a queue that is fine is "Running". */
const CHECK_LABELS = {
    queue: { ok: 'Running' },
    database: { ok: 'Connected', warning: 'Slow', critical: 'Unreachable' },
    cache: { ok: 'Working' },
};

/**
 * One check from `GET admin/health` (core-api PR C) as a row: `{ status, label, tone, summary, detail }`,
 * or null when the server has no live checks, the request fails or the check is missing.
 * Infrastructure and Storage read the same report the Overview does.
 */
export async function loadHealthChecks(fetch, adminCapabilities, keys = []) {
    await adminCapabilities.load?.();
    if (!adminCapabilities.has('health')) {
        return null;
    }
    try {
        const report = await fetch.get('admin/health');
        const checks = report?.checks ?? [];
        const find = (key) => checks.find((check) => check.key === key);
        return Object.fromEntries(keys.map((key) => [key, toRow(find(key), CHECK_LABELS[key])]));
    } catch {
        return null;
    }
}

function toRow(check, labels = {}) {
    if (!check) {
        return null;
    }
    return {
        status: check.status,
        label: labels[check.status] ?? HEALTH_LABELS[check.status] ?? check.status,
        tone: STATUS_TONES[check.status] ?? 'neutral',
        summary: check.summary ?? '',
        detail: check.detail ?? '',
    };
}
