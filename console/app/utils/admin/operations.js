import { format, isValid, parseISO, formatDistanceStrict } from 'date-fns';

/**
 * Shared by the System admin's operations pages: Overview (OV1), Backups (MA1,
 * MR1) and Jobs and schedule (MA2).
 */

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The scheduler's heartbeat: stale after 10 minutes without a run, critical after 60 (contract C). */
export const HEARTBEAT_STALE_MS = 10 * MINUTE;
export const HEARTBEAT_CRITICAL_MS = 60 * MINUTE;

export function toDate(value) {
    if (!value) {
        return null;
    }
    const date = value instanceof Date ? value : parseISO(String(value));
    return isValid(date) ? date : null;
}

const UTC_FORMAT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' });

/** "2 Dec 03:28". In UTC by default: schedules, cron and backups run in UTC (`{ utc: false }` for local). */
export function formatWhen(value, { utc = true } = {}) {
    const date = toDate(value);
    if (!date) {
        return '—';
    }
    return utc ? UTC_FORMAT.format(date).replace(',', '').replace('Sept', 'Sep') : format(date, 'd MMM HH:mm');
}

const UTC_DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "2 Dec", in UTC by default. */
export function formatDay(value, { utc = true } = {}) {
    const date = toDate(value);
    if (!date) {
        return '—';
    }
    return utc ? UTC_DAY.format(date).replace('Sept', 'Sep') : format(date, 'd MMM');
}

/** "15 days", "3 hours", "2 min": how long ago, without "ago". */
export function formatAge(value, now = Date.now()) {
    const date = toDate(value);
    if (!date) {
        return null;
    }
    return formatDistanceStrict(date, now, { roundingMethod: 'floor' })
        .replace(/ minutes?$/, ' min')
        .replace(/ seconds?$/, ' s');
}

export function ageMs(value, now = Date.now()) {
    const date = toDate(value);
    return date ? now - date.getTime() : null;
}

/** 1536 => "1.5 KB" */
export function formatBytes(bytes) {
    if (bytes === null || bytes === undefined || bytes === '' || Number.isNaN(Number(bytes))) {
        return '—';
    }
    let value = Number(bytes);
    if (value < 1024) {
        return `${value} B`;
    }
    const units = ['KB', 'MB', 'GB', 'TB'];
    let unit = -1;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
    }
    return `${Math.round(value * 10) / 10} ${units[unit]}`;
}

/** 29340 => "29.3 s", 95000 => "1m 35s" */
export function formatDuration(ms) {
    if (ms === null || ms === undefined || Number.isNaN(Number(ms))) {
        return '—';
    }
    if (ms < 1000) {
        return `${ms} ms`;
    }
    if (ms < 60000) {
        return `${Math.round(ms / 100) / 10} s`;
    }
    return `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;
}

const pad = (value) => String(value).padStart(2, '0');

function numbers(field) {
    if (!/^\d+(,\d+)*$/.test(field)) {
        return null;
    }
    return field.split(',').map(Number);
}

/**
 * A cron expression as words and as the longest gap between two runs, so a
 * task can be called stale without a server round trip (MA2: "stale computed
 * from the cron expression").
 *
 * @param {String} expression five fields: minute hour day-of-month month day-of-week
 * @returns {{ label: String, intervalMs: Number|null }}
 */
export function describeCron(expression) {
    const fields = String(expression ?? '')
        .trim()
        .split(/\s+/);
    if (fields.length !== 5) {
        return { label: expression || '—', intervalMs: null };
    }
    const [minute, hour, dom, month, dow] = fields;
    const everyDay = dom === '*' && month === '*' && dow === '*';

    if (everyDay && hour === '*') {
        if (minute === '*') {
            return { label: 'every minute', intervalMs: MINUTE };
        }
        const step = minute.match(/^\*\/(\d+)$/);
        if (step) {
            return { label: `every ${step[1]} min`, intervalMs: Number(step[1]) * MINUTE };
        }
        const minutes = numbers(minute);
        if (minutes?.length === 1) {
            return { label: 'hourly', intervalMs: HOUR };
        }
        if (minutes) {
            return { label: `${minutes.length} times an hour`, intervalMs: HOUR };
        }
    }

    const hourStep = hour.match(/^\*\/(\d+)$/);
    if (everyDay && hourStep && numbers(minute)?.length === 1) {
        return { label: `every ${hourStep[1]} hours`, intervalMs: Number(hourStep[1]) * HOUR };
    }

    const minutes = numbers(minute);
    const hours = numbers(hour);
    if (minutes?.length === 1 && hours) {
        if (everyDay) {
            if (hours.length === 1) {
                return { label: 'daily', intervalMs: DAY };
            }
            const sorted = [...hours].sort((a, b) => a - b);
            const gaps = sorted.map((value, index) => (index ? value - sorted[index - 1] : value + 24 - sorted[sorted.length - 1]));
            const times = sorted.map((value) => `${pad(value)}:${pad(minutes[0])}`);
            const label = times.length === 2 ? times.join(' and ') : `${times.slice(0, -1).join(', ')} and ${times[times.length - 1]}`;
            return { label, intervalMs: Math.max(...gaps) * HOUR };
        }
        if (dom === '*' && month === '*' && numbers(dow)) {
            return { label: 'weekly', intervalMs: 7 * DAY };
        }
        if (numbers(dom) && month === '*' && dow === '*') {
            return { label: 'monthly', intervalMs: 31 * DAY };
        }
    }

    return { label: expression, intervalMs: null };
}

/**
 * A monitored task's state (MA2). The server's `is_stale` wins once PR C
 * sends it; until then a task is stale when it has not started within its
 * cron interval plus its grace time. A failure newer than the last finish
 * shows first.
 *
 * @returns {{ id: 'failed'|'stale'|'never'|'running'|'ok', label, tone }}
 */
export function taskState(task, now = Date.now()) {
    const started = toDate(task?.last_started_at);
    const finished = toDate(task?.last_finished_at);
    const failed = toDate(task?.last_failed_at);

    if (failed && (!finished || failed > finished)) {
        return { id: 'failed', label: 'Failed', tone: 'crit' };
    }
    if (!started) {
        return { id: 'never', label: 'Never run', tone: 'neutral' };
    }

    let stale = task?.is_stale;
    if (typeof stale !== 'boolean') {
        const { intervalMs } = describeCron(task?.cron_expression);
        const grace = Number(task?.grace_time_in_minutes ?? 5) * MINUTE;
        stale = intervalMs ? now - started.getTime() > intervalMs + grace : false;
    }
    if (stale) {
        return { id: 'stale', label: 'Stale', tone: 'crit' };
    }
    if (!finished || started > finished) {
        return { id: 'running', label: 'Running', tone: 'info' };
    }
    return { id: 'ok', label: 'OK', tone: 'ok' };
}

/** The newest start across the monitored tasks: the scheduler's heartbeat. */
export function newestStart(tasks = []) {
    return (tasks ?? []).reduce((newest, task) => {
        const date = toDate(task?.last_started_at);
        return date && (!newest || date > newest) ? date : newest;
    }, null);
}

/** `ok`, `warning` or `critical` for the heartbeat's age. */
export function heartbeatStatus(tasks = [], now = Date.now()) {
    const newest = newestStart(tasks);
    if (!newest) {
        return 'unknown';
    }
    const age = now - newest.getTime();
    if (age > HEARTBEAT_CRITICAL_MS) {
        return 'critical';
    }
    return age > HEARTBEAT_STALE_MS ? 'warning' : 'ok';
}

/** A health status as a pill tone. */
export const STATUS_TONES = { ok: 'ok', warning: 'warn', critical: 'crit', unknown: 'warn', pending: 'neutral' };

/** How often each backup frequency runs, for its age check. */
export const BACKUP_INTERVALS = {
    hourly: HOUR,
    every_six_hours: 6 * HOUR,
    every_twelve_hours: 12 * HOUR,
    daily: DAY,
    weekly: 7 * DAY,
};

export const BACKUP_FREQUENCY_LABELS = {
    hourly: 'Hourly',
    every_six_hours: 'Every 6 hours',
    every_twelve_hours: 'Every 12 hours',
    daily: 'Daily',
    weekly: 'Weekly',
};
