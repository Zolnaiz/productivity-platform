/**
 * /admin - workspace health for administrators: people, work in flight, audit quality, configuration.
 */
import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Card from '../components/common/Card';
import EmptyState from '../components/common/EmptyState';
import KpiCard from '../components/widgets/KpiCard';
import { adminService } from '../services/admin.service';
import { operationsService } from '../services/operations.service';
import { peopleService } from '../services/people.service';
import { useAuth } from '../contexts/AuthContext';
import { AuditLogEntry, WorkspaceProfile } from '../types/admin.types';
import { OperationsSummary } from '../types/operations.types';
import { Department, memberRoles, TeamUser } from '../types/people.types';
import { stampDayTime } from '../utils/localDay';
import { saidByNotice } from '../utils/saidByNotice';

const AdminDashboardPage: React.FC = () => {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<WorkspaceProfile | null>(null);
  const [summary, setSummary] = useState<OperationsSummary | null>(null);
  const [users, setUsers] = useState<TeamUser[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const canReadLog = useAuth().hasPermission('auditlog:read');
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      adminService.getWorkspaceProfile(),
      operationsService.getSummary(),
      peopleService.getMembers(),
      peopleService.getDepartments(),
      // The log is the workspace owner's to read (navigation.ts); for anybody else the rest of the page still opens.
      canReadLog ? adminService.getAuditLog().catch(() => []) : [],
    ]).then(([workspace, operations, teamUsers, teamDepartments, auditLogs]) => {
      setProfile(workspace);
      setSummary(operations);
      setUsers(teamUsers);
      setDepartments(teamDepartments);
      setLogs(auditLogs);
    }).catch(saidByNotice).finally(() => setLoading(false));
  }, [canReadLog]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">{t('adminDashboard.title')}</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('adminDashboard.subtitle')}</p>
      </div>

      {loading ? (
        <Card loading title={t('common.loading')}>
          <div />
        </Card>
      ) : !profile || !summary ? null : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <KpiCard title={t('adminDashboard.users')} value={users.length} description={t('adminDashboard.activeCount', { count: users.filter((member) => member.isActive).length })} />
            <KpiCard title={t('adminDashboard.departments')} value={departments.length} description={t('adminDashboard.teamStructure')} />
            <KpiCard title={t('adminDashboard.openTasks')} value={summary.totals.tasks - summary.totals.completedTasks} description={t('adminDashboard.percentComplete', { percent: summary.kpis.taskCompletionRate })} />
            <KpiCard title={t('adminDashboard.auditScore')} value={`${summary.kpis.averageAuditScore}%`} description={t('adminDashboard.submittedCount', { count: summary.totals.auditRuns })} />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Card title={t('adminDashboard.workspace')}>
          <div className="space-y-3 text-sm">
            <div>
              <div className="text-gray-500">{t('admin.fieldName')}</div>
              <div className="font-medium text-gray-900 dark:text-white">{profile.name}</div>
            </div>
            <div>
              <div className="text-gray-500">{t('admin.fieldIndustry')}</div>
              <div className="font-medium text-gray-900 dark:text-white">{profile.industry}</div>
            </div>
            <div>
              <div className="text-gray-500">{t('admin.fieldContact')}</div>
              <div className="font-medium text-gray-900 dark:text-white">{profile.contactEmail}</div>
            </div>
          </div>
            </Card>

            <Card title={t('adminDashboard.roleMix')}>
          <div className="space-y-3 text-sm">
            {memberRoles.map((role) => ({ role, holders: users.filter((user) => user.role === role).length }))
              .filter(({ holders }) => holders > 0)
              .map(({ role, holders }) => (
                <div key={role} className="flex items-center justify-between">
                  <span className="text-gray-600 dark:text-gray-400">{t(`users.roles.${role}`)}</span>
                  <span className="font-semibold text-gray-900 dark:text-white">{holders}</span>
                </div>
              ))}
          </div>
            </Card>

            {/* The owner's to read: an administrator, refused it, was told that nothing had happened. */}
            {canReadLog && <Card title={t('adminDashboard.recentOwnerLog')}>
          <div className="space-y-3">
            {logs.length ? (
              logs.slice(0, 4).map((log) => (
                <div key={log.id} className="rounded-lg border border-gray-200 p-3 text-sm dark:border-gray-700">
                  <div className="font-medium text-gray-900 dark:text-white">{log.action}</div>
                  <div className="text-xs text-gray-500">{log.module} - {stampDayTime(log.createdAt)}</div>
                </div>
              ))
            ) : (
              <EmptyState
                icon={ShieldCheck}
                title={t('adminDashboard.noOwnerActivityTitle')}
                description={t('adminDashboard.noOwnerActivityHint')}
              />
            )}
          </div>
            </Card>}
          </div>
        </>
      )}
    </div>
  );
};

export default AdminDashboardPage;
