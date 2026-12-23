// The user's tasks grouped by status, with the account menu.

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/task_model.dart';
import '../models/work_log_model.dart' show localDay;
import '../providers/auth_provider.dart';
import '../providers/task_provider.dart';
import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';
import 'calendar_screen.dart';
import 'checklist_sheet.dart';
import 'deliverables_sheet.dart';
import 'goals_screen.dart';
import 'notes_screen.dart';
import 'org_screen.dart';
import 'profile_screen.dart';
import 'monitoring_screen.dart';
import 'new_task_sheet.dart';
import '../providers/theme_provider.dart';
import 'team_workload_screen.dart';

class TasksScreen extends StatefulWidget {
  const TasksScreen({super.key});
  @override
  State<TasksScreen> createState() => _TasksScreenState();
}

class _TasksScreenState extends State<TasksScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    final tasks = context.read<TaskProvider>();
    await tasks.load(assigneeId: context.read<AuthProvider>().user?.id);
    if (mounted && tasks.sessionExpired)
      await context.read<AuthProvider>().expireSession();
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    return Scaffold(
      appBar: AppBar(title: Text(strings.text('tasks')), actions: [
        AccountMenu(api: context.read<TaskProvider>().api),
      ]),
      // A new task - with its deadline and, for a planner, whose it is.
      floatingActionButton: FloatingActionButton.extended(
        key: const Key('new-task'),
        onPressed: () async {
          if (await showNewTaskSheet(context, api: context.read<TaskProvider>().api)) await _load();
        },
        icon: const Icon(Icons.add),
        label: Text(strings.text('newTask.title')),
      ),
      body: Consumer<TaskProvider>(builder: (context, provider, _) {
        if (provider.loading && provider.tasks.isEmpty)
          return const Center(child: CircularProgressIndicator());
        if (provider.error != null && provider.tasks.isEmpty)
          return Center(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(strings.error(provider.error!)),
            const SizedBox(height: 12),
            FilledButton(onPressed: _load, child: Text(strings.text('retry'))),
          ]));
        if (provider.tasks.isEmpty)
          return Center(child: Text(strings.text('noTasks')));
        // In the order they need the person: late, today, this week,
        // later, with no date, and what is finished last.
        final groups = groupTasks(provider.tasks, DateTime.now());
        // One flat row list (a group heading, then its tasks) built lazily, so a
        // long history of finished tasks costs only the cards on screen.
        final rows = <Object>[
          for (final group in groups) ...[group, ...group.tasks],
        ];
        return RefreshIndicator(
            onRefresh: _load,
            child: ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: rows.length,
              itemBuilder: (context, index) {
                final row = rows[index];
                if (row is Task) return _TaskCard(task: row, strings: strings);
                final group = row as TaskGroup;
                return Padding(
                  padding: const EdgeInsets.only(top: 8, bottom: 8),
                  child: Text('${strings.text('group.${group.key}')} (${group.tasks.length})',
                      key: Key('task-group-${group.key}'),
                      style: Theme.of(context).textTheme.titleSmall?.copyWith(
                          color: group.key == 'late' ? Theme.of(context).colorScheme.error : null)),
                );
              },
            ));
      }),
    );
  }
}

class _TaskCard extends StatelessWidget {
  const _TaskCard({required this.task, required this.strings});
  final Task task;
  final PhaseOneStrings strings;

  Future<void> _changeStatus(
      BuildContext context, Task task, String status) async {
    final tasks = context.read<TaskProvider>();
    await tasks.changeStatus(task, status);
    if (!context.mounted) return;
    if (tasks.sessionExpired) {
      await context.read<AuthProvider>().expireSession();
    } else if (tasks.error != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(strings.error(tasks.error!)),
      ));
    }
  }

  /// Opens the task in the edit sheet; what the server saved replaces the card.
  Future<void> _edit(BuildContext context) async {
    final tasks = context.read<TaskProvider>();
    final saved = await showEditTaskSheet(context,
        api: tasks.api,
        task: task,
        shownTitle: strings.taskTitle(title: task.title, key: task.titleKey, params: task.titleParams));
    if (saved != null) tasks.replaceTask(saved);
  }

  @override
  Widget build(BuildContext context) => Card(
        margin: const EdgeInsets.only(bottom: 12),
        child: Padding(
            padding: const EdgeInsets.all(16),
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                // Finishing a task is one tap, where the task is.
                IconButton(
                  key: Key('done-${task.id}'),
                  tooltip: task.status == 'done' ? strings.text('reopen') : strings.text('markDone'),
                  onPressed: () => _changeStatus(context, task, task.status == 'done' ? 'todo' : 'done'),
                  icon: Icon(task.status == 'done' ? Icons.check_circle : Icons.radio_button_unchecked,
                      color: task.status == 'done' ? Colors.green.shade700 : null),
                ),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: Text(
                        strings.taskTitle(
                            title: task.title,
                            key: task.titleKey,
                            params: task.titleParams),
                        style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            decoration: task.status == 'done' ? TextDecoration.lineThrough : null)),
                  ),
                ),
                // Changing the title, the deadline or (for a planner) the person: the same sheet as a new task.
                IconButton(
                  key: Key('edit-${task.id}'),
                  tooltip: strings.text('editTask.edit'),
                  onPressed: () => _edit(context),
                  icon: const Icon(Icons.edit_outlined),
                ),
              ]),
              if (task.dueDate != null)
                Padding(
                  padding: const EdgeInsets.only(left: 48),
                  child: Text(strings.dueOn(localDay(task.dueDate!)),
                      style: TextStyle(
                          color: isLate(task, DateTime.now()) ? Theme.of(context).colorScheme.error : null)),
                ),
              if (task.description?.isNotEmpty == true ||
                  task.descriptionKey != null) ...[
                const SizedBox(height: 8),
                Text(strings.taskTitle(
                    title: task.description ?? '',
                    key: task.descriptionKey,
                    params: task.descriptionParams))
              ],
              const SizedBox(height: 12),
              Row(children: [
                Text(strings.text('status')),
                const SizedBox(width: 12),
                Expanded(
                    child: DropdownButton<String>(
                  value: task.status,
                  isExpanded: true,
                  items: const [
                    'backlog',
                    'todo',
                    'in_progress',
                    'review',
                    'done'
                  ]
                      .map((value) => DropdownMenuItem(
                          value: value, child: Text(strings.text(value))))
                      .toList(),
                  onChanged: (value) {
                    if (value != null) _changeStatus(context, task, value);
                  },
                ))
              ]),
              // The task's documents: a photo of the finished work, sent for review.
              Row(children: [
                TextButton.icon(
                  key: Key('docs-${task.id}'),
                  onPressed: () {
                    final tasks = context.read<TaskProvider>();
                    showDeliverablesSheet(context,
                        api: tasks.api,
                        taskId: task.id,
                        outbox: tasks.outbox,
                        onStatus: (status) =>
                            tasks.setReviewStatus(task.id, status));
                  },
                  icon: const Icon(Icons.attach_file),
                  label: Text(strings.text('docs')),
                ),
                // The step's checklist (PLAN_V2 M2); ticks are kept offline like a status change.
                TextButton.icon(
                  key: Key('checklist-${task.id}'),
                  onPressed: () {
                    final tasks = context.read<TaskProvider>();
                    showChecklistSheet(context, api: tasks.api, taskId: task.id, outbox: tasks.outbox);
                  },
                  icon: const Icon(Icons.checklist),
                  label: Text(strings.text('checklist.title')),
                ),
                if (task.reviewStatus != null && task.reviewStatus != 'none')
                  Text(strings.text('docs.status.${task.reviewStatus}'),
                      key: Key('review-${task.id}'),
                      style: TextStyle(
                          color: task.reviewStatus == 'returned'
                              ? Colors.amber.shade900
                              : Theme.of(context).colorScheme.primary)),
              ]),
            ])),
      );
}

/// Asks, then sends the request to the organization's administrators.
/// The account's ways out and in: the profile, signing out, and asking for
/// the account to be deleted - which Google Play asks every app with accounts
/// to offer. On every screen that is somebody's first tab.
class AccountMenu extends StatelessWidget {
  const AccountMenu({super.key, required this.api});
  final ApiService api;

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final screens = <String, Widget Function()>{
      'goals': () => GoalsScreen(api: api),
      'calendar': () => CalendarScreen(api: api),
      'notes': () => NotesScreen(api: api),
      'org': () => OrgScreen(api: api),
      'workload': () => TeamWorkloadScreen(api: api),
      'monitoring': () => MonitoringScreen(api: api),
    };
    // The team's workload only for those who give out work; others would be refused by the server.
    String? role;
    try {
      role = context.read<AuthProvider>().user?.role;
    } catch (_) {}
    return PopupMenuButton<String>(
      key: const Key('account-menu'),
      tooltip: strings.text('account'),
      icon: const Icon(Icons.account_circle_outlined),
      onSelected: (choice) {
        if (choice == 'theme') {
          _pickTheme(context);
        } else if (choice == 'logout') {
          context.read<AuthProvider>().logout();
        } else if (choice == 'profile') {
          Navigator.of(context).push(MaterialPageRoute(builder: (_) => ProfileScreen(api: api)));
        } else if (screens.containsKey(choice)) {
          // My calendar, notes and today's goals (M3), and the organisation as a list (M13).
          Navigator.of(context).push(MaterialPageRoute(builder: (_) => screens[choice]!()));
        } else {
          _requestDeletion(context, api);
        }
      },
      itemBuilder: (_) => [
        PopupMenuItem(value: 'profile', child: Text(strings.text('profile'))),
        PopupMenuItem(value: 'goals', child: Text(strings.text('goals.title'))),
        PopupMenuItem(value: 'calendar', child: Text(strings.text('calendar.title'))),
        PopupMenuItem(value: 'notes', child: Text(strings.text('notes.title'))),
        PopupMenuItem(value: 'org', child: Text(strings.text('org.title'))),
        if (plannerRoles.contains(role))
          PopupMenuItem(value: 'workload', child: Text(strings.text('workload.title'))),
        // Monitoring and evaluation: the same roles hold reports:close on the server.
        if (plannerRoles.contains(role))
          PopupMenuItem(value: 'monitoring', child: Text(strings.text('me.title'))),
        PopupMenuItem(value: 'theme', child: Text(strings.text('theme.title'))),
        PopupMenuItem(value: 'logout', child: Text(strings.text('logout'))),
        PopupMenuItem(value: 'delete', child: Text(strings.text('deleteAccount'))),
      ],
    );
  }
}

/// Light, dark, or as the phone is set: kept on the phone (ThemeProvider).
Future<void> _pickTheme(BuildContext context) async {
  final strings = PhaseOneStrings(Localizations.localeOf(context));
  final themes = context.read<ThemeProvider>();
  final picked = await showDialog<ThemeMode>(
    context: context,
    builder: (dialog) => SimpleDialog(
      title: Text(strings.text('theme.title')),
      children: [
        for (final (mode, label, icon) in [
          (ThemeMode.light, 'theme.light', Icons.light_mode_outlined),
          (ThemeMode.dark, 'theme.dark', Icons.dark_mode_outlined),
          (ThemeMode.system, 'theme.system', Icons.phone_android),
        ])
          ListTile(
            leading: Icon(icon),
            title: Text(strings.text(label)),
            trailing: themes.themeMode == mode ? const Icon(Icons.check) : null,
            onTap: () => Navigator.pop(dialog, mode),
          ),
      ],
    ),
  );
  if (picked != null) themes.setThemeMode(picked);
}

Future<void> _requestDeletion(BuildContext context, ApiService api) async {
  final strings = PhaseOneStrings(Localizations.localeOf(context));
  final messenger = ScaffoldMessenger.of(context);
  final sure = await showDialog<bool>(
    context: context,
    builder: (dialog) => AlertDialog(
      title: Text(strings.text('deleteAccount')),
      content: Text(strings.text('deleteAccountExplain')),
      actions: [
        TextButton(onPressed: () => Navigator.pop(dialog, false), child: Text(strings.text('cancel'))),
        FilledButton(
            key: const Key('confirm-delete-account'),
            onPressed: () => Navigator.pop(dialog, true),
            child: Text(strings.text('deleteAccountSend'))),
      ],
    ),
  );
  if (sure != true) return;
  try {
    await api.requestAccountDeletion();
    messenger.showSnackBar(SnackBar(content: Text(strings.text('deleteAccountSent'))));
  } catch (e) {
    messenger.showSnackBar(SnackBar(content: Text(strings.error(e))));
  }
}

/// Late: due before today and not finished. Backlog is nobody's promise yet.
bool isLate(Task task, DateTime now) =>
    task.dueDate != null &&
    task.status != 'done' &&
    task.status != 'backlog' &&
    localDay(task.dueDate!).compareTo(localDay(now)) < 0;

class TaskGroup {
  const TaskGroup(this.key, this.tasks);
  final String key;
  final List<Task> tasks;
}

/// The person's tasks in the order they need them, empty groups left out.
List<TaskGroup> groupTasks(List<Task> tasks, DateTime now) {
  final today = localDay(now);
  final weekEnd = localDay(DateTime(now.year, now.month, now.day + 7));
  final groups = <String, List<Task>>{
    'late': [],
    'today': [],
    'week': [],
    'later': [],
    'noDate': [],
    'done': [],
  };
  for (final task in tasks) {
    if (task.status == 'done') {
      groups['done']!.add(task);
    } else if (task.status == 'backlog') {
      // Not promised yet, whatever date it carries.
      groups['later']!.add(task);
    } else if (task.dueDate == null) {
      groups['noDate']!.add(task);
    } else if (isLate(task, now)) {
      groups['late']!.add(task);
    } else {
      final day = localDay(task.dueDate!);
      if (day == today) {
        groups['today']!.add(task);
      } else if (day.compareTo(weekEnd) <= 0) {
        groups['week']!.add(task);
      } else {
        groups['later']!.add(task);
      }
    }
  }
  return [
    for (final entry in groups.entries)
      if (entry.value.isNotEmpty) TaskGroup(entry.key, entry.value)
  ];
}
