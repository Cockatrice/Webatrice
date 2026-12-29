import { matchPath } from 'react-router-dom';

import { RouteEnum } from '@app/types';

import { CLIENT_VERSION } from '../clientConfig';

const NEW_ISSUE_URL = 'https://github.com/Cockatrice/Webatrice/issues/new';

export const FEEDBACK_FORMS_URL = `${NEW_ISSUE_URL}/choose`;

// Reports are public. Send the route pattern, never the path itself, which can hold a player's name.
// The parameter names are the field ids in .github/ISSUE_TEMPLATE/bug_report.yml.
export function bugReportUrl(pathname: string): string {
  const params = new URLSearchParams({
    template: 'bug_report.yml',
    version: `${CLIENT_VERSION} ${__WEBATRICE_COMMIT__}`.trim(),
    browser: navigator.userAgent,
  });
  const page = Object.values(RouteEnum).find((pattern) => matchPath(pattern, pathname));
  if (page) {
    params.set('page', page);
  }
  return `${NEW_ISSUE_URL}?${params}`;
}
