/**
 * /requests - "Requests to me" and "My requests" (PLAN_V2 M1). The approver approves (the change is made then, on the
 * server) or returns with a reason; the requester sees where each request stands and may take one back while it
 * waits. A request handed to a substitute or moved up says so. An administrator also sets who decides each kind of
 * request (the approval matrix), and for any kind an earlier step - somebody who recommends before that person decides;
 * such a request says which step it is at and who recommended it. Everything is decided by the server (backend
 * operations/approvals.ts).
 *
 * The earlier step may be the committee (CommitteeCard sets its members): each member sees the request, votes once
 * with the same two buttons, and the request shows the votes so far against the majority it needs.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import CommitteeCard from '../components/requests/CommitteeCard';
import { useAuth } from '../contexts/AuthContext';
import { apiErrorMessage } from '../i18n/apiError';
import { peopleService } from '../services/people.service';
import { ApprovalRequest, ApproverRule, committeeMajority, RequestLists, requestsService, RequestType, StepRule, StepRules } from '../services/requests.service';
import { memberName, TeamUser } from '../types/people.types';
import { dayOfStamp } from '../utils/localDay';

const statusTone: Record<ApprovalRequest['status'], string> = {
  submitted: 'bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200',
  approved: 'bg-green-50 text-green-800 dark:bg-green-950/40 dark:text-green-200',
  returned: 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
  cancelled: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
};

const RequestsPage: React.FC = () => {
  const { t } = useTranslation();
  const { hasPermission, user } = useAuth();
  const [lists, setLists] = useState<RequestLists | null>(null);
  const [members, setMembers] = useState<TeamUser[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [matrix, setMatrix] = useState<Record<RequestType, ApproverRule> | null>(null);
  const [steps, setSteps] = useState<StepRules | null>(null);

  const load = useCallback(
    () =>
      requestsService
        .list()
        .then(setLists)
        .catch((loadError) => setError(apiErrorMessage(loadError, t))),
    [t],
  );
  const canSetMatrix = hasPermission('org:update');
  useEffect(() => {
    load();
    peopleService.getMembers().then(setMembers).catch(() => undefined);
    if (canSetMatrix) {
      requestsService.matrix().then(setMatrix).catch(() => undefined);
      requestsService.steps().then(setSteps).catch(() => undefined);
    }
  }, [load, canSetMatrix]);

  const nameOf = (id?: string | null) => {
    const member = members.find((candidate) => candidate.id === id);
    return member ? memberName(member) : t('requests.someone');
  };

  const step = async (id: string, action: () => Promise<unknown>) => {
    setBusy(id);
    setError(null);
    try {
      await action();
      await load();
    } catch (stepError) {
      setError(apiErrorMessage(stepError, t));
    } finally {
      setBusy(null);
    }
  };

  /** A committee member who has voted waits for the others; nothing more is theirs to do. */
  const votedAlready = (request: ApprovalRequest) => (request.votes ?? []).some((vote) => vote.userId === user?.id);

  const row = (request: ApprovalRequest, forMe: boolean) => (
    <li key={request.id} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700" data-testid={`request-${request.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-xs uppercase text-gray-600 dark:text-gray-400">{t(`requests.type.${request.type}`)}</div>
          <div className="font-medium text-gray-900 dark:text-white">{request.subject}</div>
          <div className="text-xs text-gray-600 dark:text-gray-400">
            {forMe ? t('requests.from', { name: nameOf(request.requesterId) }) : t('requests.to', { name: nameOf(request.approverId) })}
            {' · '}
            {dayOfStamp(request.submittedAt)}
            {request.originalApproverId && <> · {t('requests.movedFrom', { name: nameOf(request.originalApproverId) })}</>}
          </div>
          {/* A request in more than one step: where it is, and who recommended it on the way. */}
          {(request.chain?.length ?? 1) > 1 && (
            <div className="text-xs text-gray-600 dark:text-gray-400" data-testid="request-steps">
              {request.status === 'submitted' && t('requests.stepOf', { step: (request.stage ?? 0) + 1, of: request.chain!.length })}
              {(request.trail ?? [])
                .filter((entry) => entry.approverId !== request.decidedBy)
                .map((entry) => (
                  <span key={entry.approverId}>
                    {' · '}
                    {t('requests.recommendedBy', { name: nameOf(entry.approverId) })}
                  </span>
                ))}
            </div>
          )}
          {/* At a committee step: the votes so far, against the majority it needs. */}
          {request.status === 'submitted' && (request.committee?.length ?? 0) > 0 && (
            <div className="mt-1 text-xs text-gray-600 dark:text-gray-400" data-testid="request-committee">
              {t('requests.committee.tally', {
                approve: (request.votes ?? []).filter((vote) => vote.vote === 'approve').length,
                needed: committeeMajority(request.committee!.length),
                of: request.committee!.length,
              })}
              {(request.votes ?? []).map((vote) => (
                <span key={vote.userId}>
                  {' · '}
                  {t(vote.vote === 'approve' ? 'requests.committee.approvedBy' : 'requests.committee.returnedBy', { name: nameOf(vote.userId) })}
                </span>
              ))}
            </div>
          )}
          {request.type !== 'skill' && typeof request.payload.assigneeId === 'string' && (
            <div className="text-sm text-gray-700 dark:text-gray-300">{t('requests.forPerson', { name: nameOf(request.payload.assigneeId) })}</div>
          )}
          {request.reason && <p className="mt-1 text-sm text-gray-700 dark:text-gray-300">“{request.reason}”</p>}
          {request.decisionNote && <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">{t('requests.note', { note: request.decisionNote })}</p>}
        </div>
        <span className={`rounded-full px-2 py-0.5 text-xs ${statusTone[request.status]}`}>{t(`requests.status.${request.status}`)}</span>
      </div>
      {forMe && request.status === 'submitted' && votedAlready(request) && (
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('requests.committee.youVoted')}</p>
      )}
      {forMe && request.status === 'submitted' && !votedAlready(request) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
            placeholder={t('requests.notePlaceholder')}
            aria-label={t('requests.notePlaceholder')}
            value={notes[request.id] ?? ''}
            onChange={(event) => setNotes({ ...notes, [request.id]: event.target.value })}
          />
          <Button type="button" size="sm" disabled={busy !== null} onClick={() => step(request.id, () => requestsService.approve(request.id, notes[request.id]))}>
            {t('requests.approve')}
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => step(request.id, () => requestsService.returnRequest(request.id, notes[request.id] ?? ''))}>
            {t('requests.return')}
          </Button>
        </div>
      )}
      {!forMe && request.status === 'submitted' && (
        <button type="button" className="mt-2 text-sm text-gray-600 hover:underline dark:text-gray-400" disabled={busy !== null} onClick={() => step(request.id, () => requestsService.cancel(request.id))}>
          {t('requests.cancel')}
        </button>
      )}
    </li>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('requests.title')}</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('requests.subtitle')}</p>
      </div>
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}
      <Card title={`${t('requests.toMe')} (${lists?.waitingForMe ?? 0})`} loading={!lists && !error}>
        <ul className="space-y-2">{lists?.toMe.map((request) => row(request, true))}</ul>
        {lists && !lists.toMe.length && <p className="text-sm text-gray-600 dark:text-gray-400">{t('requests.none')}</p>}
      </Card>
      <Card title={t('requests.mine')} loading={!lists && !error}>
        <ul className="space-y-2">{lists?.mine.map((request) => row(request, false))}</ul>
        {lists && !lists.mine.length && <p className="text-sm text-gray-600 dark:text-gray-400">{t('requests.none')}</p>}
      </Card>
      {matrix && (
        <Card title={t('requests.matrix.title')} subtitle={t('requests.matrix.hint')}>
          <div className="grid gap-3 sm:grid-cols-3">
            {(Object.keys(matrix) as RequestType[]).map((type) => (
              <label key={type} className="text-sm text-gray-700 dark:text-gray-300">
                {t(`requests.type.${type}`)}
                <select
                  className="mt-1 block w-full rounded-md border border-gray-300 px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800"
                  value={matrix[type]}
                  onChange={(event) => {
                    const next = { ...matrix, [type]: event.target.value as ApproverRule };
                    setMatrix(next);
                    requestsService.setMatrix(next).then(setMatrix).catch((saveError) => setError(apiErrorMessage(saveError, t)));
                  }}
                >
                  {(['target_department_manager', 'own_department_manager', 'organization_admin'] as const).map((rule) => (
                    <option key={rule} value={rule}>{t(`requests.matrix.${rule}`)}</option>
                  ))}
                </select>
                {steps && (
                  <select
                    className="mt-1 block w-full rounded-md border border-gray-300 px-2 py-1.5 text-xs dark:border-gray-600 dark:bg-gray-800"
                    aria-label={t('requests.matrix.stepFor', { type: t(`requests.type.${type}`) })}
                    value={steps[type] ?? ''}
                    onChange={(event) => {
                      const next = { ...steps, [type]: (event.target.value || null) as StepRule | null };
                      setSteps(next);
                      requestsService.setSteps(next).then(setSteps).catch((saveError) => setError(apiErrorMessage(saveError, t)));
                    }}
                  >
                    <option value="">{t('requests.matrix.noStep')}</option>
                    {(['own_department_manager', 'target_department_manager', 'organization_admin', 'committee'] as const).map((rule) => (
                      <option key={rule} value={rule}>{t('requests.matrix.firstBy', { who: t(`requests.matrix.${rule}`) })}</option>
                    ))}
                  </select>
                )}
              </label>
            ))}
          </div>
        </Card>
      )}
      {canSetMatrix && <CommitteeCard people={members} />}
    </div>
  );
};

export default RequestsPage;
