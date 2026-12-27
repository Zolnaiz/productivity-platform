/**
 * Top bar: search across pages and records (operations/assessment/finance services) on the left,
 * the bell, help and the account menu (HeaderActions) on the right.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Menu, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import HeaderActions from './HeaderActions';
import { NavSection, sections, visibleSections } from './navigation';
import { useAuth } from '../../contexts/AuthContext';
import { assessmentService } from '../../services/assessment.service';
import { financeService } from '../../services/finance.service';
import { fiveSLayoutService } from '../../services/fiveSLayout.service';
import { operationsService } from '../../services/operations.service';
import { peopleService } from '../../services/people.service';
import { raisedTitle } from '../common/raisedText';

interface HeaderProps {
  onMenuClick: () => void;
}

interface SearchItem {
  id: string;
  title: string;
  subtitle: string;
  path: string;
  type: string;
}

/**
 * The pages search can take somebody to.
 *
 * Worded from the same keys as the navigation, and described by each page's
 * own subtitle, so searching in Mongolian finds Mongolian page names. It was
 * a list of English titles, so "тайлан" found nothing, and it did not know
 * about pages added since it was written.
 */
const pageEntries: Array<{ key: string; subtitleKey?: string; path: string }> = [
  { key: 'dashboard', subtitleKey: 'dashboard.subtitle', path: '/dashboard' },
  { key: 'progressBoard', subtitleKey: 'progressBoard.subtitle', path: '/progress' },
  { key: 'monthPlan', subtitleKey: 'monthPlan.subtitle', path: '/plan' },
  { key: 'projects', subtitleKey: 'projects.subtitle', path: '/projects' },
  { key: 'organization', subtitleKey: 'org.subtitle', path: '/organization' },
  { key: 'requests', subtitleKey: 'requests.subtitle', path: '/requests' },
  { key: 'skills', subtitleKey: 'skills.subtitle', path: '/skills' },
  { key: 'performance', subtitleKey: 'performance.subtitle', path: '/performance' },
  { key: 'development', subtitleKey: 'development.subtitle', path: '/development' },
  { key: 'pay', subtitleKey: 'pay.subtitle', path: '/pay' },
  { key: 'hrAnalytics', subtitleKey: 'hr.subtitle', path: '/hr-analytics' },
  { key: 'tasks', subtitleKey: 'tasks.subtitle', path: '/tasks' },
  { key: 'calendar', subtitleKey: 'calendar.subtitle', path: '/calendar' },
  { key: 'workLogs', subtitleKey: 'workLogs.subtitle', path: '/work-logs' },
  { key: 'fiveS', subtitleKey: 'fiveS.subtitle', path: '/fives' },
  { key: 'responses', path: '/responses' },
  { key: 'reports', subtitleKey: 'monthlyReport.subtitle', path: '/reports' },
  { key: 'periodReports', subtitleKey: 'periodReport.subtitle', path: '/reports/period' },
  { key: 'analytics', subtitleKey: 'analytics.subtitle', path: '/analytics' },
  { key: 'expenses', subtitleKey: 'expenses.subtitle', path: '/expenses' },
  { key: 'notifications', subtitleKey: 'notifications.subtitle', path: '/notifications' },
  { key: 'users', subtitleKey: 'users.subtitle', path: '/users' },
  { key: 'departments', subtitleKey: 'departments.subtitle', path: '/departments' },
  { key: 'adminHome', subtitleKey: 'search.adminSubtitle', path: '/admin' },
  { key: 'organizations', subtitleKey: 'organizations.subtitle', path: '/organizations' },
  { key: 'settings', subtitleKey: 'settings.subtitle', path: '/settings' },
  { key: 'auditLog', subtitleKey: 'auditLog.subtitle', path: '/audit' },
  { key: 'profile', subtitleKey: 'profile.subtitle', path: '/profile' },
  { key: 'goals', subtitleKey: 'goals.subtitle', path: '/goals' },
  { key: 'notes', subtitleKey: 'notes.subtitle', path: '/notes' },
];

const pathsIn = (within: readonly NavSection[]) => new Set(within.flatMap((section) => section.pages.map((page) => page.path)));
const menuPaths = pathsIn(sections);

/** A page of the menu is offered to whoever has it in theirs (navigation.ts); a page outside it, to everybody. */
const offered = (path: string, roles: readonly string[], permissions?: readonly string[]) =>
  !menuPaths.has(path) || pathsIn(visibleSections(roles, permissions)).has(path);

/**
 * What people come to do, offered in search before anything is typed - the
 * command palette of Linear and Slack, where the same box that finds a page
 * also starts the work.
 */
const actionEntries = [
  { key: 'addTask', path: '/tasks?new=1' },
  { key: 'writeUp', path: '/work-logs' },
  { key: 'checkArea', path: '/fives' },
  { key: 'readNews', path: '/notifications' },
] as const;

const Header: React.FC<HeaderProps> = ({ onMenuClick }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const userRoles = useMemo(() => user?.roles || [], [user?.roles]);
  const visiblePageItems = useMemo<SearchItem[]>(
    () =>
      pageEntries
        .filter(({ path }) => offered(path, userRoles, user?.permissions))
        .map((item) => ({
          id: `page-${item.key}`,
          title: t(`nav.${item.key}`),
          subtitle: item.subtitleKey ? t(item.subtitleKey, { defaultValue: '' }) : '',
          path: item.path,
          type: t('search.typePage'),
        })),
    [t, userRoles, user?.permissions],
  );
  const actionItems = useMemo<SearchItem[]>(
    () =>
      actionEntries.map((item) => ({
        id: `action-${item.key}`,
        title: t(`quickActions.${item.key}`),
        subtitle: '',
        path: item.path,
        type: t('search.typeAction'),
      })),
    [t],
  );
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Ctrl+K (Cmd+K on a Mac) or "/" from anywhere puts the cursor in search,
  // as in Linear, Slack and GitHub. "/" only outside a field being typed in.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName));
      if ((event.key === 'k' || event.key === 'K') && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        inputRef.current?.focus();
      } else if (event.key === '/' && !typing) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
  // Records are read the first time somebody opens the search, not on every
  // page load: five whole lists were fetched for a box most visits never use.
  const [records, setRecords] = useState<SearchItem[]>([]);
  const asked = useRef(false);

  useEffect(() => {
    if (!focused || asked.current) return;
    asked.current = true;

    // Each list on its own: one a person may not read (403) used to empty the
    // search of everything they may.
    const read = <T,>(list: Promise<T[]>) => list.catch(() => [] as T[]);
    const add = (found: SearchItem[]) => setRecords((current) => [...current, ...found]);

    void read(operationsService.getTasks()).then((tasks) =>
      add(
        tasks.map((task) => ({
          id: `task-${task.id}`,
          title: raisedTitle(task, t),
          subtitle: `${t(`actions.status.${task.status}`, { defaultValue: task.status })} - ${t(`tasks.priorities.${task.priority}`, { defaultValue: task.priority })}`,
          path: `/tasks/${task.id}`,
          type: t('search.typeTask'),
        })),
      ),
    );
    void read(fiveSLayoutService.getPlans()).then((plans) =>
      add(
        plans.flatMap((plan) =>
          plan.zones.map((zone) => ({
            id: `zone-${plan.id}-${zone.id}`,
            title: `${zone.code} · ${zone.name}`,
            subtitle: [plan.name, zone.ownerName].filter(Boolean).join(' - '),
            path: `/zone/${plan.id}/${zone.id}`,
            type: t('search.typeArea'),
          })),
        ),
      ),
    );
    void read(peopleService.getMembers()).then((people) =>
      add(
        people.map((person) => ({
          id: `person-${person.id}`,
          title: `${person.firstName} ${person.lastName}`.trim(),
          subtitle: person.position ?? '',
          path: `/organization?person=${person.id}`,
          type: t('search.typePerson'),
        })),
      ),
    );
    void read(operationsService.getProjects()).then((projects) =>
      add(
        projects.map((project) => ({
          id: `project-${project.id}`,
          title: project.name,
          subtitle: `${t(`actions.status.${project.status}`, { defaultValue: project.status })} - ${t('actions.percentComplete', { percent: project.progress })}`,
          path: '/projects',
          type: t('search.typeProject'),
        })),
      ),
    );
    void read(operationsService.getAuditTemplates()).then((templates) =>
      add(
        templates.map((template) => ({
          id: `audit-template-${template.id}`,
          title: template.title,
          subtitle: `${template.industry || t('auditTemplates.general')} - ${template.category.replace('_', ' ')}`,
          path: '/audit-templates',
          type: t('search.typeAuditTemplate'),
        })),
      ),
    );
    void read(assessmentService.getResponses()).then((responses) =>
      add(
        responses.map((response) => ({
          id: `response-${response.id}`,
          title: response.respondent,
          subtitle: `${response.department} - ${response.score}% - ${t(`actions.status.${response.status}`, { defaultValue: response.status })}`,
          path: '/responses',
          type: t('search.typeResponse'),
        })),
      ),
    );
    void read(financeService.getExpenses()).then((expenses) =>
      add(
        expenses.map((expense) => ({
          id: `expense-${expense.id}`,
          title: expense.title,
          subtitle: `${expense.category} - ${t(`actions.status.${expense.status}`, { defaultValue: expense.status })}`,
          path: '/expenses',
          type: t('search.typeExpense'),
        })),
      ),
    );
  }, [focused, t]);
  const items = useMemo(() => [...visiblePageItems, ...records], [visiblePageItems, records]);

  const results = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return [...actionItems, ...visiblePageItems.slice(0, 4)];

    return [...actionItems, ...items]
      .filter((item) =>
        `${item.title} ${item.subtitle} ${item.type}`.toLowerCase().includes(normalized),
      )
      .slice(0, 8);
  }, [actionItems, items, query, visiblePageItems]);

  // A new query starts at its first result.
  useEffect(() => setActiveIndex(0), [query]);

  const goTo = (item: SearchItem) => {
    setQuery('');
    setFocused(false);
    inputRef.current?.blur();
    navigate(item.path);
  };

  return (
    <header className="no-print sticky top-0 z-40 flex h-16 items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 dark:border-gray-800 dark:bg-gray-900 sm:px-6 lg:px-8">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <button
          type="button"
          aria-label={t('search.openMenu')}
          className="rounded-lg p-2 text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800 lg:hidden"
          onClick={onMenuClick}
        >
          <Menu className="h-5 w-5" />
        </button>
        {/* min-w-0: the input's natural width otherwise pushed the search over
            the language switch on a phone, where nobody could then reach it. */}
        <div className="relative w-full min-w-0 max-w-xl">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
          <input
            ref={inputRef}
            className="w-full rounded-lg border border-transparent bg-gray-100 py-2 pl-9 pr-2 text-sm sm:pr-16 placeholder:text-gray-600 focus:border-blue-600 focus:bg-white focus:outline-none dark:bg-gray-800 dark:placeholder:text-gray-400 dark:focus:border-blue-400 dark:focus:bg-gray-900"
            placeholder={t('common.search')}
            aria-label={t('search.label')}
            type="search"
            role="combobox"
            aria-expanded={focused}
            aria-controls="search-results"
            aria-autocomplete="list"
            aria-activedescendant={focused && results[activeIndex] ? `search-${results[activeIndex].id}` : undefined}
            value={query}
            onBlur={() => window.setTimeout(() => setFocused(false), 150)}
            onChange={(event) => setQuery(event.target.value)}
            onFocus={() => setFocused(true)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActiveIndex((index) => Math.min(index + 1, results.length - 1));
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActiveIndex((index) => Math.max(index - 1, 0));
              }
              if (event.key === 'Enter' && results[activeIndex]) {
                goTo(results[activeIndex]);
              }
              if (event.key === 'Escape') {
                setFocused(false);
                inputRef.current?.blur();
              }
            }}
          />
          <kbd className="pointer-events-none absolute right-2 top-1.5 hidden rounded border border-gray-300 bg-white px-1.5 py-0.5 font-sans text-[11px] text-gray-600 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-400 sm:block">
            {t('search.shortcut')}
          </kbd>
          {focused && (
            <div
              id="search-results"
              role="listbox"
              aria-label={t('search.label')}
              className="absolute left-0 right-0 top-11 z-50 overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900"
            >
              {results.length ? (
                results.map((item, index) => (
                  <button
                    key={item.id}
                    id={`search-${item.id}`}
                    role="option"
                    aria-selected={index === activeIndex}
                    tabIndex={-1}
                    className={`flex w-full items-start gap-3 border-b border-gray-100 px-4 py-3 text-left last:border-b-0 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-800 ${
                      index === activeIndex ? 'bg-gray-100 dark:bg-gray-800' : ''
                    }`}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => goTo(item)}
                  >
                    <span className="mt-0.5 rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                      {item.type}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">
                        {item.title}
                      </span>
                      <span className="block truncate text-xs text-gray-500">{item.subtitle}</span>
                    </span>
                  </button>
                ))
              ) : (
                <div className="px-4 py-3 text-sm text-gray-500">{t('search.noResults')}</div>
              )}
            </div>
          )}
        </div>
      </div>

      <HeaderActions />
    </header>
  );
};

export default Header;
