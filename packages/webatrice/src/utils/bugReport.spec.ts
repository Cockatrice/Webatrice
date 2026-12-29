import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { generatePath } from 'react-router-dom';

import { RouteEnum } from '@app/types';

import { CLIENT_VERSION } from '../clientConfig';
import { bugReportUrl } from './bugReport';

const read = (pathname: string) => new URL(bugReportUrl(pathname));

const commit = execSync('git rev-parse HEAD', { cwd: __dirname }).toString().slice(0, 7);

describe('bugReportUrl', () => {
  it('fills in fields that the GitHub form has', () => {
    const { template, ...fields } = Object.fromEntries(read(RouteEnum.DECKS).searchParams);
    const form = readFileSync(path.resolve(__dirname, '../../../../.github/ISSUE_TEMPLATE', template), 'utf8');

    expect(Object.keys(fields)).toEqual(['version', 'browser', 'page']);
    Object.keys(fields).forEach((id) => expect(form).toMatch(new RegExp(`^ +id: ${id}$`, 'm')));
  });

  it('opens the bug form with the version, browser and page filled in', () => {
    const url = read(RouteEnum.DECKS);

    expect(url.origin + url.pathname).toBe('https://github.com/Cockatrice/Webatrice/issues/new');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      template: 'bug_report.yml',
      version: `${CLIENT_VERSION} ${commit}`,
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
