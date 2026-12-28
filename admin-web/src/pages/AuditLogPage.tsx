/**
 * /audit - the organisation's change history (who changed what), for administrators.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Card from '../components/common/Card';
import EmptyState from '../components/common/EmptyState';
import Select from '../components/common/Select';
import Table from '../components/common/Table';
import { adminService } from '../services/admin.service';
import { AuditLogEntry } from '../types/admin.types';
import { stampDayTime } from '../utils/localDay';
import { saidByNotice } from '../utils/saidByNotice';

const severityClasses = {
  info: 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
  warning: 'bg-yellow-50 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300',
  critical: 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300',
};

/** Each severity in the reader's words, for the filter and for the rows. */
const severityLabels = {
  info: 'auditLog.severityInfo',
  warning: 'auditLog.severityWarning',
  critical: 'auditLog.severityCritical',
} as const;

const AuditLogPage: React.FC = () => {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    adminService.getAuditLog().then(setLogs).catch(saidByNotice).finally(() => setLoading(false));
  }, []);

  const filteredLogs = useMemo(
    () => (filter === 'all' ? logs : logs.filter((log) => log.severity === filter || log.module === filter)),
    [filter, logs],
  );

  const modules = Array.from(new Set(logs.map((log) => log.module)));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">{t('auditLog.title')}</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('auditLog.subtitle')}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <div className="text-sm text-gray-500">{t('auditLog.totalEvents')}</div>
          <div className="mt-2 text-2xl font-semibold text-gray-900 dark:text-white">{logs.length}</div>
        </Card>
        <Card>
          <div className="text-sm text-gray-500">{t('auditLog.warnings')}</div>
          <div className="mt-2 text-2xl font-semibold text-yellow-700">
            {logs.filter((log) => log.severity === 'warning').length}
          </div>
        </Card>
        <Card>
          <div className="text-sm text-gray-500">{t('auditLog.critical')}</div>
          <div className="mt-2 text-2xl font-semibold text-red-700">
            {logs.filter((log) => log.severity === 'critical').length}
          </div>
        </Card>
      </div>

      <Card
        title={t('auditLog.systemActivity')}
        loading={loading}
        actions={
          <Select
            className="w-48"
            aria-label={t('auditLog.filterEvents')}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="all">{t('auditLog.allEvents')}</option>
            {Object.entries(severityLabels).map(([severity, label]) => (
              <option key={severity} value={severity}>
                {t(label)}
              </option>
            ))}
            {modules.map((module) => (
              <option key={module} value={module}>
                {module}
              </option>
            ))}
          </Select>
        }
      >
        <Table
          rows={filteredLogs}
          rowKey={(log) => log.id}
          columns={[
            {
              key: 'createdAt',
              header: t('auditLog.time'),
              className: 'py-3 text-gray-500',
              render: (log) => stampDayTime(log.createdAt),
            },
            {
              key: 'actor',
              header: t('auditLog.actor'),
              className: 'py-3 font-medium text-gray-900 dark:text-white',
              render: (log) => (
                <>
                  <div>{log.actorName || t('auditLog.unknownActor')}</div>
                  {log.actorRole && <div className="text-xs text-gray-500">{t(`users.roles.${log.actorRole}`)}</div>}
                </>
              ),
            },
            { key: 'module', header: t('auditLog.module') },
            {
              key: 'action',
              header: t('auditLog.action'),
              render: (log) => (
                <>
                  <div className="font-medium text-gray-800 dark:text-gray-200">{log.action}</div>
                  {/*
                    The exact route, because `module` and `action` are a coarse
                    grouping and evidence has to be specific about what was
                    touched.
                  */}
                  <div className="text-xs text-gray-500">
                    {log.method} {log.route}
                    {log.targetId ? ` · ${log.targetId}` : ''}
                  </div>
                </>
              ),
            },
            {
              key: 'changes',
              header: t('auditLog.changed'),
              render: (log) => {
                if (!log.changes?.fields?.length) {
                  // Nothing to say rather than an empty cell that reads as a
                  // change with no detail.
                  return <span className="text-xs text-gray-600 dark:text-gray-400">—</span>;
                }

                return (
                  <div className="space-y-0.5">
                    {log.changes.fields.slice(0, 4).map((field) => {
                      /*
                        What it was, when the trail could say. "Set to monthly"
                        is half an answer; the question a reader is asking is
                        what it was before they set it.
                      */
                      const had = log.before?.fields?.includes(field)
                        ? String(log.before?.values?.[field] ?? '')
                        : null;

                      return (
                        <div key={field} className="text-xs">
                          <span className="text-gray-500">{field}</span>
                          {had !== null && (
                            <span className="ml-1 text-gray-500 line-through">{had}</span>
                          )}
                          <span className="ml-1 text-gray-800 dark:text-gray-200">
                            {String(log.changes?.values?.[field] ?? '')}
                          </span>
                        </div>
                      );
                    })}
                    {(log.changes.fields.length > 4 || log.changes.more) && (
                      <div className="text-xs text-gray-600 dark:text-gray-400">
                        {t('auditLog.moreFields', {
                          count: log.changes.fields.length - Math.min(log.changes.fields.length, 4) + (log.changes.more ?? 0),
                        })}
                      </div>
                    )}
                  </div>
                );
              },
            },
            {
              key: 'severity',
              header: t('auditLog.severity'),
              render: (log) => (
                <span className={`rounded-full px-2 py-1 text-xs font-medium ${severityClasses[log.severity]}`}>
                  {t(severityLabels[log.severity])}
                </span>
              ),
            },
          ]}
          empty={
            <EmptyState
              icon={ShieldCheck}
              title={logs.length ? t('auditLog.noMatchTitle') : t('auditLog.emptyTitle')}
              description={
                logs.length ? t('auditLog.noMatchDescription') : t('auditLog.emptyDescription')
              }
            />
          }
        />
      </Card>
    </div>
  );
};

export default AuditLogPage;
