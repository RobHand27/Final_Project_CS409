import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FeedError } from './canvasFeed.ts';
import { normalizeCourseraFeedUrl, parseCourseraCalendar } from './courseraFeed.ts';

describe('normalizeCourseraFeedUrl', () => {
    it('accepts Coursera calendar links and preserves private query parameters', () => {
        assert.equal(
            normalizeCourseraFeedUrl('https://www.coursera.org/api/calendar/feed.ics?token=secret'),
            'https://www.coursera.org/api/calendar/feed.ics?token=secret',
        );
    });

    it('upgrades Coursera learner-calendar HTTP URLs to HTTPS', () => {
        assert.equal(
            normalizeCourseraFeedUrl('http://www.coursera.org/api/rest/v1/learnercalendars/example-code'),
            'https://www.coursera.org/api/rest/v1/learnercalendars/example-code',
        );
        assert.equal(
            normalizeCourseraFeedUrl('http://www.coursera.org/api/rest/v1/learnercalendars/example/code'),
            'https://www.coursera.org/api/rest/v1/learnercalendars/example/code',
        );
    });

    it('rejects links that are not HTTPS Coursera calendar URLs', () => {
        assert.equal(normalizeCourseraFeedUrl('http://www.coursera.org/calendar.ics'), null);
        assert.equal(normalizeCourseraFeedUrl('http://www.coursera.org/api/rest/v1/learnercalendars'), null);
        assert.equal(normalizeCourseraFeedUrl('https://coursera.org.evil.example/calendar.ics'), null);
        assert.equal(normalizeCourseraFeedUrl('https://example.com/calendar.ics'), null);
        assert.equal(normalizeCourseraFeedUrl('https://www.coursera.org/account/profile'), null);
    });
});

describe('parseCourseraCalendar', () => {
    it('turns due events into course assignments with stable ids and URLs', () => {
        const calendar = [
            'BEGIN:VCALENDAR',
            'BEGIN:VEVENT',
            'UID:quiz-123',
            'SUMMARY:Week 1 quiz',
            'DTSTART:20260701T120000Z',
            'URL:https://www.coursera.org/learn/example-course/assignment/123',
            'DESCRIPTION:Review the first module',
            'END:VEVENT',
            'END:VCALENDAR',
        ].join('\r\n');

        const result = parseCourseraCalendar(calendar, new Date('2026-06-01T00:00:00Z'));
        assert.equal(result.courses.length, 1);
        assert.equal(result.courses[0].key, 'coursera-example-course');
        assert.equal(result.items.length, 1);
        assert.equal(result.items[0].externalId, 'quiz-123');
        assert.equal(result.items[0].title, 'Week 1 quiz');
        assert.equal(result.items[0].courseKey, result.courses[0].key);
        assert.equal(result.items[0].dueAt.toISOString(), '2026-07-01T12:00:00.000Z');
        assert.equal(result.items[0].url, 'https://www.coursera.org/learn/example-course/assignment/123');
        assert.equal(result.items[0].done, false);
    });

    it('rejects non-calendar responses', () => {
        assert.throws(() => parseCourseraCalendar('<html>no feed</html>', new Date()), FeedError);
    });
});
