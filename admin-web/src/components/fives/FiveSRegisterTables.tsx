/**
 * The two row-by-row registers of the 5S guideline page: the improvement
 * register (what went wrong, why, what the team decided) and the
 * implementation cards (red-tagged items and what became of them).
 *
 * Split out of FiveSGuidelineRegisters, which owns the register state, saves
 * it and confirms removals; these tables only show the rows and hand each edit
 * back as (row id, changed fields). The improvement table also offers to raise
 * a task for a row, through the page.
 */
import React from 'react';
import { Download, ListPlus, Plus, Tag, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import Button from '../common/Button';
import Card from '../common/Card';
import { scrollArea } from '../common/scrollArea';
import { WorkTask } from '../../types/operations.types';
import {
  FiveSImplementationCard,
  FiveSImplementationReason,
  FiveSImplementationStatus,
  FiveSImprovementRecord,
  FiveSImprovementStatus,
} from '../../types/fiveS.types';

export const fieldClass = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900';
export const textareaClass = `${fieldClass} min-h-[72px]`;

/*
  The choices are worded from the locale files. They were half English and
  half Mongolian here, so each language got a register that was partly in the
  other one.
*/
const improvementStatuses: FiveSImprovementStatus[] = ['open', 'in_progress', 'management_review', 'closed'];
const reasons: FiveSImplementationReason[] = ['defective', 'unused', 'excess', 'unnecessary'];
const implementationStatuses: FiveSImplementationStatus[] = ['identified', 'review', 'approved', 'removed', 'returned'];

const cell = 'px-3 py-3 align-top';
const headCell = 'px-3 py-3';
const headRow = 'bg-gray-50 text-left text-xs font-medium uppercase text-gray-500 dark:bg-gray-800';

interface RegisterActions {
  /** False until the register has loaded, so a row is never added to an empty copy. */
  loaded: boolean;
  /** Whether the reader may write in the register (guidelines:update). */
  canEdit: boolean;
  onExport: () => void;
  onAdd: () => void;
  /** Asks the page to remove the row; the page confirms first. */
  onRemove: (id: string) => void;
}

interface ImprovementRegisterProps extends RegisterActions {
  items: FiveSImprovementRecord[];
  onChange: (id: string, patch: Partial<FiveSImprovementRecord>) => void;
  /** The task raised for a row, by the row's id, while there is one. */
  tasks: Map<string, WorkTask>;
  canRaiseTasks: boolean;
  onRaiseTask: (item: FiveSImprovementRecord) => void;
}

/** The improvement register: one row per problem, from symptom to management decision. */
export const ImprovementRegister: React.FC<ImprovementRegisterProps> = ({
  items,
  loaded,
  canEdit,
  onExport,
  onAdd,
  onRemove,
  onChange,
  tasks,
  canRaiseTasks,
  onRaiseTask,
}) => {
  const { t } = useTranslation();

  /** The row's task as a link while it is open, else the offer to raise one. */
  const taskCell = (item: FiveSImprovementRecord) => {
    const task = tasks.get(item.id);
    if (task && task.status !== 'done') {
      return (
        <Link
          to="/progress"
          className="mt-2 inline-flex rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 hover:underline dark:bg-blue-900/30 dark:text-blue-300"
        >
          {t('fiveSRegisters.improvementTaskStatus', {
            status: t(`tasks.status.${task.status === 'in_progress' ? 'inProgress' : task.status}`),
          })}
        </Link>
      );
    }

    return canRaiseTasks && item.status !== 'closed' ? (
      <Button className="mt-2" variant="outline" size="sm" icon={ListPlus} onClick={() => onRaiseTask(item)} type="button">
        {t('fiveSRegisters.raiseImprovementTask')}
      </Button>
    ) : null;
  };

  return (
    <Card
      title={t('fiveSRegisters.improvementsTitle')}
      subtitle={t('fiveSRegisters.improvementsSubtitle')}
      actions={
        <>
          <Button variant="outline" size="sm" icon={Download} onClick={onExport} type="button">
            CSV
          </Button>
          {canEdit && (
            <Button size="sm" icon={Plus} onClick={onAdd} type="button" disabled={!loaded}>
              {t('fiveSRegisters.addRow')}
            </Button>
          )}
        </>
      }
    >
      <div className={scrollArea} tabIndex={0}>
        {/* Disabled as a whole for a reader: every cell is a field, and a change would only be refused. */}
        <fieldset disabled={!canEdit}>
        <table className="min-w-[1280px] divide-y divide-gray-200 text-sm dark:divide-gray-700">
          <thead className={headRow}>
            <tr>
              {['areaOwner', 'date', 'when', 'duration', 'symptomLoss', 'rootCause', 'teamDecision', 'actionPlan', 'management', 'status'].map((key) => (
                <th key={key} className={headCell}>
                  {t(`fiveSRegisters.${key}`)}
                </th>
              ))}
              <th className={headCell} aria-label={t('fiveSRegisters.actions')} />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
            {items.map((item) => {
              const text = (field: keyof FiveSImprovementRecord, labelKey: string, multiline = false) => {
                const props = {
                  'aria-label': t(`fiveSRegisters.${labelKey}`),
                  value: String(item[field] ?? ''),
                  onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                    onChange(item.id, { [field]: event.target.value }),
                };
                return multiline ? <textarea className={textareaClass} {...props} /> : <input className={fieldClass} {...props} />;
              };

              return (
                <tr key={item.id}>
                  <td className={cell}>
                    <div className="space-y-2">
                      <input
                        className={fieldClass}
                        aria-label={t('fiveSRegisters.areaPlaceholder')}
                        value={item.area}
                        placeholder={t('fiveSRegisters.areaPlaceholder')}
                        onChange={(event) => onChange(item.id, { area: event.target.value })}
                      />
                      <input
                        className={fieldClass}
                        aria-label={t('fiveSRegisters.ownerPlaceholder')}
                        value={item.responsible}
                        placeholder={t('fiveSRegisters.ownerPlaceholder')}
                        onChange={(event) => onChange(item.id, { responsible: event.target.value })}
                      />
                    </div>
                  </td>
                  <td className={cell}>
                    <input
                      className={fieldClass}
                      aria-label={t('fiveSRegisters.date')}
                      type="date"
                      value={item.recordDate}
                      onChange={(event) => onChange(item.id, { recordDate: event.target.value })}
                    />
                  </td>
                  <td className={cell}>{text('whenObserved', 'when')}</td>
                  <td className={cell}>{text('duration', 'duration')}</td>
                  <td className={cell}>{text('symptomLoss', 'symptomLoss', true)}</td>
                  <td className={cell}>{text('rootCause', 'rootCause', true)}</td>
                  <td className={cell}>{text('teamDecision', 'teamDecision', true)}</td>
                  <td className={cell}>
                    {text('actionPlan', 'actionPlan', true)}
                    {taskCell(item)}
                  </td>
                  <td className={cell}>{text('managementDecision', 'management', true)}</td>
                  <td className={cell}>
                    <select
                      className={fieldClass}
                      aria-label={t('fiveSRegisters.status')}
                      value={item.status}
                      onChange={(event) => onChange(item.id, { status: event.target.value as FiveSImprovementStatus })}
                    >
                      {improvementStatuses.map((value) => (
                        <option key={value} value={value}>
                          {t(`fiveSRegisters.improvementStatus.${value}`)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={cell}>
                    <Button variant="ghost" size="sm" icon={Trash2} onClick={() => onRemove(item.id)} aria-label={t('fiveS.deleteImprovement')} type="button" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </fieldset>
      </div>
    </Card>
  );
};

interface ImplementationCardsProps extends RegisterActions {
  items: FiveSImplementationCard[];
  onChange: (id: string, patch: Partial<FiveSImplementationCard>) => void;
}

/** The implementation cards: one row per tagged item, from the tag to its removal or return. */
export const ImplementationCards: React.FC<ImplementationCardsProps> = ({ items, loaded, canEdit, onExport, onAdd, onRemove, onChange }) => {
  const { t } = useTranslation();

  return (
    <Card
      title={t('fiveSRegisters.cardsTitle')}
      subtitle={t('fiveSRegisters.cardsSubtitle')}
      actions={
        <>
          <Button variant="outline" size="sm" icon={Download} onClick={onExport} type="button">
            CSV
          </Button>
          {canEdit && (
            <Button size="sm" icon={Tag} onClick={onAdd} type="button" disabled={!loaded}>
              {t('fiveSRegisters.addCard')}
            </Button>
          )}
        </>
      }
    >
      <div className={scrollArea} tabIndex={0}>
        {/* Disabled as a whole for a reader: every cell is a field, and a change would only be refused. */}
        <fieldset disabled={!canEdit}>
        <table className="min-w-[1040px] divide-y divide-gray-200 text-sm dark:divide-gray-700">
          <thead className={headRow}>
            <tr>
              {['tag', 'numberQuantity', 'item', 'reason', 'department', 'date', 'owner', 'decision', 'status'].map((key) => (
                <th key={key} className={headCell}>
                  {t(`fiveSRegisters.${key}`)}
                </th>
              ))}
              <th className={headCell} aria-label={t('fiveSRegisters.actions')} />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
            {items.map((item) => {
              const input = (field: keyof FiveSImplementationCard, labelKey: string, extra: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {}) => (
                <input
                  className={fieldClass}
                  aria-label={t(`fiveSRegisters.${labelKey}`)}
                  value={String(item[field] ?? '')}
                  onChange={(event) => onChange(item.id, { [field]: event.target.value })}
                  {...extra}
                />
              );

              return (
                <tr key={item.id}>
                  <td className={cell}>
                    <select
                      className={fieldClass}
                      aria-label={t('fiveSRegisters.tag')}
                      value={item.tagType}
                      onChange={(event) => onChange(item.id, { tagType: event.target.value as FiveSImplementationCard['tagType'] })}
                    >
                      <option value="1C">1C</option>
                      <option value="2C">2C</option>
                      <option value="3C">3C</option>
                    </select>
                  </td>
                  <td className={cell}>
                    <div className="space-y-2">
                      {input('itemNumber', 'numberPlaceholder', { placeholder: t('fiveSRegisters.numberPlaceholder') })}
                      {input('quantity', 'quantityPlaceholder', { placeholder: t('fiveSRegisters.quantityPlaceholder') })}
                    </div>
                  </td>
                  <td className={cell}>{input('itemName', 'item')}</td>
                  <td className={cell}>
                    <select
                      className={fieldClass}
                      aria-label={t('fiveSRegisters.reason')}
                      value={item.reason}
                      onChange={(event) => onChange(item.id, { reason: event.target.value as FiveSImplementationReason })}
                    >
                      {reasons.map((value) => (
                        <option key={value} value={value}>
                          {t(`fiveSRegisters.reasons.${value}`)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={cell}>{input('department', 'department')}</td>
                  <td className={cell}>{input('date', 'date', { type: 'date' })}</td>
                  <td className={cell}>{input('owner', 'owner')}</td>
                  <td className={cell}>
                    <textarea
                      className={textareaClass}
                      aria-label={t('fiveSRegisters.decision')}
                      value={item.decision}
                      onChange={(event) => onChange(item.id, { decision: event.target.value })}
                    />
                  </td>
                  <td className={cell}>
                    <select
                      className={fieldClass}
                      aria-label={t('fiveSRegisters.status')}
                      value={item.status}
                      onChange={(event) => onChange(item.id, { status: event.target.value as FiveSImplementationStatus })}
                    >
                      {implementationStatuses.map((value) => (
                        <option key={value} value={value}>
                          {t(`fiveSRegisters.cardStatus.${value}`)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={cell}>
                    <Button variant="ghost" size="sm" icon={Trash2} onClick={() => onRemove(item.id)} aria-label={t('fiveS.deleteImplementationCard')} type="button" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </fieldset>
      </div>
    </Card>
  );
};
