import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useWebClient } from '@cockatrice/datatrice/react';
import { server, normalizeLogs, type ServerStateLogs } from '@cockatrice/datatrice';
import type { ServerInfo_ChatMessage, ViewLogHistoryParams } from '@cockatrice/sockatrice/generated';
import type { WebsocketTypes } from '@cockatrice/sockatrice/types';
import { useCommandFailureMessage, useReduxEffect, useRequestTracker, useUserCapabilities } from '@app/hooks';
import { useAppDispatch, useAppSelector } from '@app/store';
import { useStaffToolAvailable } from '@app/feature-wrappers/staff';

import { logDateRangeHours, type LogSearchFormValues } from './LogSearchForm/logSearchFormSchema';

export interface LogsNotice {
  id: number;
  title: string;
  message: string;
  severity: 'info' | 'error';
}

export interface Logs {
  developer: boolean;
  logs: ServerStateLogs;
  notice: LogsNotice | null;
  dismissNotice: () => void;
  onSubmit: (values: LogSearchFormValues) => void;
}

const LOG_LOCATIONS = ['room', 'game', 'chat'] as const;

export function toViewLogHistoryParams(values: LogSearchFormValues): ViewLogHistoryParams {
  const text = (value: string) => value.trim() || undefined;
  return {
    $typeName: 'Command_ViewLogHistory.Params',
    userName: text(values.userName),
    ipAddress: text(values.ipAddress),
    gameName: text(values.gameName),
    gameId: text(values.gameId),
    message: text(values.message),
    logLocation: LOG_LOCATIONS.filter((location) => values.logLocation[location]),
    dateRange: logDateRangeHours(values),
    maximumResults: values.maximumResults,
  } as ViewLogHistoryParams;
}

export function useLogs(): Logs {
  const { t } = useTranslation();
  const describeFailure = useCommandFailureMessage();
  const dispatch = useAppDispatch();
  const storedLogs = useAppSelector(server.Selectors.getLogs);
  const [logs, setLogs] = useState(() => storedLogs);
  const webClient = useWebClient();
  const [notices, setNotices] = useState<LogsNotice[]>([]);
  const nextNoticeId = useRef(0);
  const notify = useCallback((notice: Omit<LogsNotice, 'id'>) => {
    const id = nextNoticeId.current++;
    setNotices((queue) => [...queue, { ...notice, id }]);
  }, []);
  const requests = useRequestTracker();
  const { developerOnlyLogs: developer } = useUserCapabilities();
  const available = useStaffToolAvailable('logs');

  useEffect(() => {
    return () => {
      dispatch(server.Actions.clearLogs());
    };
  }, [dispatch]);

  useReduxEffect<{ logs: ServerInfo_ChatMessage[]; requestId?: string }>(({ payload }) => {
    if (!requests.settle(payload.requestId)) {
      return;
    }
    setLogs(normalizeLogs(payload.logs));
    if (payload.logs.length === 0) {
      notify({ title: t('Logs.notice.title'), message: t('Logs.notice.empty'), severity: 'info' });
    }
  }, server.Types.VIEW_LOGS, [notify, requests, t]);

  useReduxEffect<{ command: string; failure?: WebsocketTypes.CommandFailure; requestId?: string }>(({ payload }) => {
    if (payload.command !== 'viewLogHistory' || !requests.settle(payload.requestId)) {
      return;
    }
    notify({
      title: t('Logs.notice.title'),
      message: describeFailure(payload.failure, t('Logs.notice.failed')),
      severity: 'error',
    });
  }, server.Types.MODERATOR_COMMAND_FAILED, [describeFailure, notify, requests, t]);

  const onSubmit = useCallback((values: LogSearchFormValues) => {
    if (!available) {
      return;
    }
    const requestId = requests.begin();
    requests.track(requestId);
    if (developer) {
      webClient.request.developer.viewLogHistory(toViewLogHistoryParams(values), requestId);
    } else {
      webClient.request.moderator.viewLogHistory(toViewLogHistoryParams(values), requestId);
    }
  }, [available, developer, requests, webClient]);

  const dismissNotice = useCallback(() => setNotices((queue) => queue.slice(1)), []);

  return { developer, logs, notice: notices[0] ?? null, dismissNotice, onSubmit };
}
