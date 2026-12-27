import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../providers/auth_provider.dart';
import '../providers/inbox_provider.dart';
import '../providers/task_provider.dart';
import '../providers/work_log_provider.dart';
import '../theme.dart';
import '../utils/phase_one_strings.dart';
import 'sus_screen.dart';
import 'tasks_screen.dart';
import 'calendar_screen.dart';
import 'goals_screen.dart';
import 'huddle_screen.dart';
import 'monitoring_screen.dart';
import 'my_requests_screen.dart';
import 'notes_screen.dart';
import 'projects_screen.dart';
import 'requests_screen.dart';
import 'team_workload_screen.dart';
import '../services/api_service.dart';
import '../widgets/may_write.dart';

/// The first thing on the phone: what is due today, whether today's work is
/// written up and the morning's messages read, and one large button to check
/// an area by its label - the job somebody on the floor most often opens the
/// app to do.
class TodayScreen extends StatefulWidget {
  const TodayScreen({
    super.key,
    required this.onScan,
    required this.onWriteLog,
    required this.onOpenInbox,
  });

  final VoidCallback onScan;
  final VoidCallback onWriteLog;
  final VoidCallback onOpenInbox;

  @override
  State<TodayScreen> createState() => _TodayScreenState();
}

class _TodayScreenState extends State<TodayScreen> {
  final _survey = GlobalKey<SusReminderCardState>();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    final tasks = context.read<TaskProvider>();
    final logs = context.read<WorkLogProvider>();
    final auth = context.read<AuthProvider>();
    _survey.currentState?.reload();
    await Future.wait([tasks.load(assigneeId: auth.user?.id), if (mayWrite(context)) logs.load()]);
    if (mounted && (tasks.sessionExpired || logs.sessionExpired)) {
      await auth.expireSession();
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    final tasks = context.watch<TaskProvider>();
    final logs = context.watch<WorkLogProvider>();
    final unread = context.watch<InboxProvider>().unread;
    final now = DateTime.now();
    final groups = groupTasks(tasks.tasks, now);
    final due = [
      for (final group in groups)
        if (group.key == 'late' || group.key == 'today') ...group.tasks
    ];
    final open = tasks.tasks.where((task) => task.status != 'done').length;
    final logged = logs.today.isNotEmpty;
    final writes = mayWrite(context);

    return Scaffold(
      appBar: AppBar(title: Text(strings.text('todayTitle')), actions: [
        AccountMenu(api: tasks.api),
      ]),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          SizedBox(
            height: 64,
            child: FilledButton.icon(
              key: const Key('today-scan'),
              onPressed: widget.onScan,
              icon: const Icon(Icons.qr_code_scanner, size: 28),
              label: Text(strings.text(writes ? 'todayScan' : 'scanLabel'),
                  style: theme.textTheme.titleMedium?.copyWith(color: theme.colorScheme.onPrimary)),
            ),
          ),
          const SizedBox(height: 16),
          if (writes) Card(
            child: ListTile(
              key: const Key('today-log-state'),
              leading: Icon(logged ? Icons.check_circle : Icons.pending_actions,
                  color: logged ? theme.colorScheme.good : theme.colorScheme.error),
              title: Text(logged ? strings.text('todayLogged') : strings.text('todayNotLogged')),
              subtitle: Text(logged
                  ? strings.hoursValue(logs.hoursToday)
                  : strings.text('todayReminderHint')),
              trailing: logged ? null : TextButton(onPressed: widget.onWriteLog, child: Text(strings.text('todayWrite'))),
            ),
          ),
          Card(
            child: ListTile(
              key: const Key('today-inbox-state'),
              leading: Icon(unread > 0 ? Icons.mark_email_unread_outlined : Icons.mark_email_read_outlined),
              title: Text(unread > 0 ? strings.todayUnread(unread) : strings.text('todayAllRead')),
              onTap: widget.onOpenInbox,
            ),
          ),
          // Only while the usability questionnaire is open and not yet answered.
          SusReminderCard(key: _survey, api: tasks.api),
          const SizedBox(height: 8),
          Text('${strings.text('todayDue')} (${due.length})', style: theme.textTheme.headlineSmall),
          const SizedBox(height: 4),
          if (tasks.loading && tasks.tasks.isEmpty)
            const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()))
          else if (due.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Text(strings.text('todayNothingDue')),
            )
          else
            for (final task in due)
              ListTile(
                key: Key('today-task-${task.id}'),
                contentPadding: EdgeInsets.zero,
                leading: Icon(isLate(task, now) ? Icons.warning_amber : Icons.radio_button_unchecked,
                    color: isLate(task, now) ? theme.colorScheme.error : null),
                title: Text(strings.taskTitle(title: task.title, key: task.titleKey, params: task.titleParams)),
                subtitle: Text(isLate(task, now) ? strings.text('group.late') : strings.text('group.today')),
              ),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              key: const Key('today-all-tasks'),
              onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const TasksScreen())),
              child: Text(strings.todayAllTasks(open)),
            ),
          ),
          // Calendar, goals, notes and tasks used to sit in the account menu, where nobody found them.
          TodayShortcuts(api: tasks.api),
        ]),
      ),
    );
  }
}

/// Large buttons to the screens a person opens every day, three to a row.
class TodayShortcuts extends StatelessWidget {
  const TodayShortcuts({super.key, required this.api});
  final ApiService api;

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    // The role decides the manager's places; read optionally, as AccountMenu does,
    // so the rows still draw in a test without sign-in state.
    String? role;
    try {
      role = context.read<AuthProvider>().user?.role;
    } catch (_) {}
    final writes = mayWrite(context);
    // No "My tasks" place: the "All tasks" link right above the rows opens the same list.
    final places = <(String, IconData, Widget Function())>[
      ('calendar.title', Icons.calendar_month, () => CalendarScreen(api: api)),
      if (writes) ('goals.title', Icons.flag_outlined, () => GoalsScreen(api: api)),
      ('notes.title', Icons.sticky_note_2_outlined, () => NotesScreen(api: api)),
      ('projects.title', Icons.account_tree_outlined, () => ProjectsScreen(api: api)),
      if (writes) ('huddle.title', Icons.groups_outlined, () => HuddleScreen(api: api)),
      if (writes) ('myRequests.title', Icons.outbox_outlined, () => MyRequestsScreen(api: api)),
      // Those who give out work also decide and watch: these were only in the account
      // menu and behind an unnamed icon in the inbox. Same roles as the server allows.
      if (plannerRoles.contains(role)) ...[
        ('requests.title', Icons.how_to_reg_outlined, () => RequestsScreen(api: api)),
        ('workload.title', Icons.groups_2_outlined, () => TeamWorkloadScreen(api: api)),
        ('me.title', Icons.insights_outlined, () => MonitoringScreen(api: api)),
      ],
    ];
    // Three, not four: at four a Mongolian label such as "Өнөөдрийн зорилго" broke inside a word.
    const perRow = 3;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Column(children: [
        for (var start = 0; start < places.length; start += perRow)
          // One height for the row, however many lines a name takes.
          IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              for (var index = start; index < start + perRow; index++) ...[
                if (index > start) const SizedBox(width: 8),
                // A short last row keeps the same widths: the empty places hold their room.
                index < places.length ? _place(context, strings, places[index]) : const Spacer(),
              ],
            ]),
          ),
      ]),
    );
  }

  Widget _place(BuildContext context, PhaseOneStrings strings, (String, IconData, Widget Function()) place) {
    final (label, icon, open) = place;
    return Expanded(
      child: Card(
        child: InkWell(
          key: Key('shortcut-$label'),
          borderRadius: BorderRadius.circular(12),
          onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => open())),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
            child: Column(children: [
              Icon(icon, color: Theme.of(context).colorScheme.primary),
              const SizedBox(height: 6),
              Text(strings.text(label),
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: Theme.of(context).colorScheme.onSurface, fontSize: 12)),
            ]),
          ),
        ),
      ),
    );
  }
}
