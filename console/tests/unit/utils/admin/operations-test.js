import { module, test } from 'qunit';
import {
    toDate,
    formatWhen,
    formatDay,
    formatAge,
    ageMs,
    formatBytes,
    formatDuration,
    describeCron,
    taskState,
    newestStart,
    heartbeatStatus,
    HEARTBEAT_STALE_MS,
    HEARTBEAT_CRITICAL_MS,
    STATUS_TONES,
    BACKUP_INTERVALS,
    BACKUP_FREQUENCY_LABELS,
} from '@fleetbase/console/utils/admin/operations';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-12-02T12:00:00Z');
const ago = (ms) => new Date(NOW - ms).toISOString();

module('Unit | Utility | admin/operations', function () {
    test('toDate reads a Date, an ISO string, and nothing or nonsense as null', function (assert) {
        const date = new Date('2026-12-02T03:28:00Z');
        assert.strictEqual(toDate(date), date);
        assert.strictEqual(toDate('2026-12-02T03:28:00Z').getTime(), date.getTime());
        assert.strictEqual(toDate(null), null);
        assert.strictEqual(toDate(''), null);
        assert.strictEqual(toDate('not a date'), null);
        assert.strictEqual(toDate(new Date('nope')), null);
    });

    test('formatWhen writes a time in UTC unless asked for local time', function (assert) {
        const value = '2026-12-02T03:28:00Z';
        assert.strictEqual(formatWhen(value), '2 Dec 03:28');
        assert.strictEqual(formatWhen(value, {}), '2 Dec 03:28');
        assert.strictEqual(formatWhen('2026-09-05T10:00:00Z'), '5 Sep 10:00', 'September is three letters');
        const local = new Date(2026, 11, 2, 3, 28);
        assert.strictEqual(formatWhen(local, { utc: false }), '2 Dec 03:28');
        assert.strictEqual(formatWhen(null), '—');
    });

    test('formatDay writes the day in UTC unless asked for local time', function (assert) {
        assert.strictEqual(formatDay('2026-12-02T23:30:00Z'), '2 Dec');
        assert.strictEqual(formatDay('2026-09-05T10:00:00Z', {}), '5 Sep');
        assert.strictEqual(formatDay(new Date(2026, 11, 2, 12), { utc: false }), '2 Dec');
        assert.strictEqual(formatDay('garbage'), '—');
    });

    test('formatAge says how long ago without "ago", shortening minutes and seconds', function (assert) {
        assert.strictEqual(formatAge(ago(15 * DAY), NOW), '15 days');
        assert.strictEqual(formatAge(ago(3 * HOUR + 59 * MINUTE), NOW), '3 hours');
        assert.strictEqual(formatAge(ago(2 * MINUTE + 30000), NOW), '2 min');
        assert.strictEqual(formatAge(ago(1 * MINUTE), NOW), '1 min');
        assert.strictEqual(formatAge(ago(40000), NOW), '40 s');
        assert.strictEqual(formatAge(ago(1000), NOW), '1 s');
        assert.strictEqual(formatAge(null, NOW), null);
        assert.strictEqual(formatAge(new Date(Date.now() - 5 * DAY)), '5 days', 'now defaults to the clock');
    });

    test('ageMs is the age in milliseconds, or null without a date', function (assert) {
        assert.strictEqual(ageMs(ago(5000), NOW), 5000);
        assert.strictEqual(ageMs(undefined, NOW), null);
        const age = ageMs(new Date(Date.now() - HOUR));
        assert.ok(age >= HOUR && age < HOUR + 5000, 'now defaults to the clock');
    });

    test('formatBytes picks the unit and stops at TB', function (assert) {
        assert.strictEqual(formatBytes(null), '—');
        assert.strictEqual(formatBytes(undefined), '—');
        assert.strictEqual(formatBytes(''), '—');
        assert.strictEqual(formatBytes('lots'), '—');
        assert.strictEqual(formatBytes(0), '0 B');
        assert.strictEqual(formatBytes('1023'), '1023 B');
        assert.strictEqual(formatBytes(1536), '1.5 KB');
        assert.strictEqual(formatBytes(5 * 1024 * 1024), '5 MB');
        assert.strictEqual(formatBytes(3 * 1024 ** 3), '3 GB');
        assert.strictEqual(formatBytes(2 * 1024 ** 5), '2048 TB');
    });

    test('formatDuration writes ms, seconds or minutes and seconds', function (assert) {
        assert.strictEqual(formatDuration(null), '—');
        assert.strictEqual(formatDuration(undefined), '—');
        assert.strictEqual(formatDuration('slow'), '—');
        assert.strictEqual(formatDuration(450), '450 ms');
        assert.strictEqual(formatDuration(1500), '1.5 s');
        assert.strictEqual(formatDuration(125000), '2m 5s');
    });

    test('describeCron names the common shapes and their longest gap', function (assert) {
        const cases = [
            ['* * * * *', 'every minute', MINUTE],
            ['*/5 * * * *', 'every 5 min', 5 * MINUTE],
            ['0 * * * *', 'hourly', HOUR],
            ['0,15,30,45 * * * *', '4 times an hour', HOUR],
            ['0 */6 * * *', 'every 6 hours', 6 * HOUR],
            ['0 3 * * *', 'daily', DAY],
            ['30 3,15 * * *', '03:30 and 15:30', 12 * HOUR],
            ['0 9,1,2 * * *', '01:00, 02:00 and 09:00', 16 * HOUR],
            ['0 3 * * 1', 'weekly', 7 * DAY],
            ['0 3 * * 1,4', 'weekly', 7 * DAY],
            ['0 3 1 * *', 'monthly', 31 * DAY],
        ];
        for (const [expression, label, intervalMs] of cases) {
            assert.deepEqual(describeCron(expression), { label, intervalMs }, expression);
        }
    });

    test('describeCron gives anything else back as it is, without an interval', function (assert) {
        assert.deepEqual(describeCron(null), { label: '—', intervalMs: null }, 'nothing');
        assert.deepEqual(describeCron(undefined), { label: '—', intervalMs: null }, 'undefined');
        assert.deepEqual(describeCron('@daily'), { label: '@daily', intervalMs: null }, 'not five fields');
        assert.deepEqual(describeCron('  0 3 * * *  ').label, 'daily', 'spaces around are ignored');
        for (const expression of [
            'x * * * *', // a minute field that is neither a step nor numbers
            '*/5 */2 * * *', // an hour step without a single minute
            '0 */2 1 * *', // an hour step on one day of the month
            '0,30 3 * * *', // two minutes in a set hour
            '0 x * * *', // a minute but an hour that is not numbers
            '0 3 * 1 *', // one month, every day of it
            '0 3 1 * 1', // a day of the month and of the week
            '0 3 1 1 *', // a day of one month
            '0 3 * * x', // a day of the week that is not numbers
        ]) {
            assert.deepEqual(describeCron(expression), { label: expression, intervalMs: null }, expression);
        }
    });

    test('taskState: a failure newer than the last finish shows first', function (assert) {
        assert.strictEqual(taskState({ last_failed_at: ago(HOUR), last_started_at: ago(HOUR) }, NOW).id, 'failed', 'never finished');
        assert.deepEqual(taskState({ last_failed_at: ago(MINUTE), last_finished_at: ago(HOUR), last_started_at: ago(HOUR) }, NOW), {
            id: 'failed',
            label: 'Failed',
            tone: 'crit',
        });
        assert.strictEqual(
            taskState({ last_failed_at: ago(2 * HOUR), last_finished_at: ago(HOUR), last_started_at: ago(HOUR + MINUTE), is_stale: false }, NOW).id,
            'ok',
            'an older failure is history'
        );
    });

    test('taskState: never run, stale from the server or from the cron, running and OK', function (assert) {
        assert.deepEqual(taskState(undefined, NOW), { id: 'never', label: 'Never run', tone: 'neutral' });
        assert.deepEqual(taskState({ last_started_at: ago(MINUTE), is_stale: true }, NOW), { id: 'stale', label: 'Stale', tone: 'crit' });

        const everyFive = { cron_expression: '*/5 * * * *', last_finished_at: ago(11 * MINUTE + 30000) };
        assert.strictEqual(taskState({ ...everyFive, last_started_at: ago(11 * MINUTE) }, NOW).id, 'stale', 'interval and the default 5 minutes of grace have passed');
        assert.strictEqual(taskState({ ...everyFive, last_started_at: ago(9 * MINUTE) }, NOW).id, 'running', 'within interval plus grace, started after the last finish');
        assert.strictEqual(taskState({ ...everyFive, last_started_at: ago(11 * MINUTE), grace_time_in_minutes: 10 }, NOW).id, 'running', 'a longer grace time keeps it fresh');
        assert.strictEqual(taskState({ cron_expression: 'whenever', last_started_at: ago(30 * DAY) }, NOW).id, 'running', 'no interval, never stale; not finished');
        assert.deepEqual(taskState({ last_started_at: ago(2 * MINUTE), last_finished_at: ago(MINUTE), is_stale: false }, NOW), { id: 'ok', label: 'OK', tone: 'ok' });
        assert.strictEqual(taskState({ last_started_at: new Date(Date.now() - MINUTE), last_finished_at: new Date(), is_stale: false }).id, 'ok', 'now defaults to the clock');
    });

    test('newestStart finds the latest start, skipping tasks that never started', function (assert) {
        assert.strictEqual(newestStart(), null);
        assert.strictEqual(newestStart(null), null);
        const newest = newestStart([{ last_started_at: ago(HOUR) }, {}, null, { last_started_at: ago(MINUTE) }, { last_started_at: ago(DAY) }]);
        assert.strictEqual(newest.getTime(), NOW - MINUTE);
    });

    test('heartbeatStatus: unknown, ok, warning past 10 minutes, critical past 60', function (assert) {
        assert.strictEqual(heartbeatStatus(), 'unknown');
        assert.strictEqual(heartbeatStatus([{ last_started_at: ago(MINUTE) }], NOW), 'ok');
        assert.strictEqual(heartbeatStatus([{ last_started_at: ago(HEARTBEAT_STALE_MS + MINUTE) }], NOW), 'warning');
        assert.strictEqual(heartbeatStatus([{ last_started_at: ago(HEARTBEAT_CRITICAL_MS + MINUTE) }], NOW), 'critical');
        assert.strictEqual(heartbeatStatus([{ last_started_at: new Date() }]), 'ok', 'now defaults to the clock');
    });

    test('the tone, interval and label tables', function (assert) {
        assert.strictEqual(STATUS_TONES.critical, 'crit');
        assert.strictEqual(BACKUP_INTERVALS.every_six_hours, 6 * HOUR);
        assert.strictEqual(BACKUP_FREQUENCY_LABELS.every_twelve_hours, 'Every 12 hours');
        assert.deepEqual(Object.keys(BACKUP_INTERVALS), Object.keys(BACKUP_FREQUENCY_LABELS));
    });
});
