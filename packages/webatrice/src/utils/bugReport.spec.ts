import { generatePath } from 'react-router-dom';

import { RouteEnum } from '@app/types';

import { CLIENT_VERSION } from '../clientConfig';
import { bugReportUrl } from './bugReport';

const read = (pathname: string) => new URL(bugReportUrl(pathname));

describe('bugReportUrl', () => {
  it('opens the bug form with the version, browser and page filled in', () => {
    const url = read(RouteEnum.DECKS);

    expect(url.origin + url.pathname).toBe('https://github.com/Cockatrice/Webatrice/issues/new');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      template: 'bug_report.yml',
      version: CLIENT_VERSION,
      browser: navigator.userAgent,
      page: '/decks',
    });
  });

  it.each([
    [RouteEnum.PLAYER, { name: 'SecretPlayer' }],
    [RouteEnum.PUBLIC_DECKS, { userName: 'SecretPlayer' }],
    [RouteEnum.REPLAY, { replayKey: 'SecretPlayer' }],
  ])('names the page %s without the player or replay in its path', (route, params) => {
    const url = read(generatePath(route as string, params));

    expect(url.searchParams.get('page')).toBe(route);
    expect(url.href).not.toContain('SecretPlayer');
  });

  it('leaves the page blank when the path matches no route', () => {
    const url = read('/somewhere/SecretPlayer');

    expect(url.searchParams.has('page')).toBe(false);
    expect(url.href).not.toContain('SecretPlayer');
  });
});
