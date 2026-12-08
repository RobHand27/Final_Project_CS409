import { describe, expect, it } from 'vitest';
import { isCourseraFeedUrl, isImportPlatform } from './platforms';

describe('Coursera feed URL validation', () => {
  it('accepts HTTPS Coursera calendar links and tokenized ICS URLs', () => {
    expect(isCourseraFeedUrl('https://www.coursera.org/api/calendar/feed?token=private')).toBe(true);
    expect(isCourseraFeedUrl('https://coursera.org/calendar.ics?token=private')).toBe(true);
  });

  it('accepts Coursera’s legacy learner-calendar HTTP URL for HTTPS upgrade by the backend', () => {
    expect(isCourseraFeedUrl('http://www.coursera.org/api/rest/v1/learnercalendars/example-code')).toBe(true);
    expect(isCourseraFeedUrl('http://www.coursera.org/api/rest/v1/learnercalendars/example/code')).toBe(true);
  });

  it('rejects non-Coursera hosts, insecure links and non-calendar pages', () => {
    expect(isCourseraFeedUrl('http://www.coursera.org/calendar.ics')).toBe(false);
    expect(isCourseraFeedUrl('http://www.coursera.org/api/rest/v1/learnercalendars')).toBe(false);
    expect(isCourseraFeedUrl('https://coursera.org.evil.example/calendar.ics')).toBe(false);
    expect(isCourseraFeedUrl('https://www.coursera.org/account/profile')).toBe(false);
  });

  it('keeps Coursera out of browser-import platforms', () => {
    expect(isImportPlatform('coursera')).toBe(false);
    expect(isImportPlatform('gradescope')).toBe(true);
  });
});
