import { describe, expect, it } from 'vitest';
import { isCourseraFeedUrl } from './platforms';

describe('Coursera feed URL validation', () => {
  it('accepts HTTPS Coursera calendar links and tokenized ICS URLs', () => {
    expect(isCourseraFeedUrl('https://www.coursera.org/api/calendar/feed?token=private')).toBe(true);
    expect(isCourseraFeedUrl('https://coursera.org/calendar.ics?token=private')).toBe(true);
  });

  it('accepts Coursera’s legacy learner-calendar HTTP URL', () => {
    expect(isCourseraFeedUrl('http://www.coursera.org/api/rest/v1/learnercalendars/example-code')).toBe(true);
    expect(isCourseraFeedUrl('http://www.coursera.org/api/rest/v1/learnercalendars/example/code')).toBe(true);
  });

  it('rejects unrelated or insecure URLs', () => {
    expect(isCourseraFeedUrl('http://www.coursera.org/calendar.ics')).toBe(false);
    expect(isCourseraFeedUrl('http://www.coursera.org/api/rest/v1/learnercalendars')).toBe(false);
    expect(isCourseraFeedUrl('https://coursera.org.evil.example/calendar.ics')).toBe(false);
    expect(isCourseraFeedUrl('https://www.coursera.org/account/profile')).toBe(false);
  });
});
