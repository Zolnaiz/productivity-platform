import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../providers/auth_provider.dart';
import '../providers/five_s_provider.dart';
import '../providers/idea_provider.dart';
import '../providers/inbox_provider.dart';
import '../providers/task_provider.dart';
import '../providers/work_log_provider.dart';
import '../services/outbox.dart';
import '../services/push_registrar.dart';
import '../utils/phase_one_strings.dart';
import 'five_s_screen.dart';
import 'ideas_screen.dart';
import 'inbox_screen.dart';
import 'tasks_screen.dart';
import 'today_screen.dart';
import 'work_log_screen.dart';
import '../services/zone_links.dart';
import '../widgets/may_write.dart';
import '../services/telemetry.dart';

/// What somebody on shift does with the app: see their work, write up their
/// day, check their area, and read what they have been told. Kept side by side so writing up is
/// one tap away from the task it is about.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> with WidgetsBindingObserver {
  static const _tabNames = ['today', 'work-log', 'fives', 'ideas', 'inbox'];

  int _shownTab = 0;
  int get _tab => _shownTab;
  set _tab(int tab) {
    if (tab != _shownTab) Telemetry.instance.tab(_tabNames[tab]);
    _shownTab = tab;
  }

  /// Each press of "check an area by QR" on the Today tab, for the 5S tab to answer.
  final _scanRequests = ValueNotifier<int>(0);

  void _scanFromToday() {
    setState(() => _tab = 2);
    _scanRequests.value++;
  }

  /// The area a label's link opened the app for, handed to the 5S tab. Set
  /// to null first, so the same area asked for twice is opened twice.
  final _zoneRequests = ValueNotifier<({String planId, String zoneId})?>(null);

  void _takeZoneLink() {
    final zone = pendingZoneLink.value;
    if (zone == null || !mounted) return;
    pendingZoneLink.value = null;
    setState(() => _tab = 2);
    _zoneRequests.value = null;
    _zoneRequests.value = zone;
  }

  /// The tab holding what a message is about. A task given out a minute ago
  /// is not in the list read this morning, so the tasks are read again.
  ///
  /// A task given to them opens the whole list: Today holds only what is due
  /// today or late, so a task due next week was nowhere on the screen the
  /// message led to. The morning's list stays on Today, which is what it sums up.
  void _open(InboxItem item) {
    final link = item.link ?? '';
    final tab = link.startsWith('/tasks')
        ? 0
        : link.startsWith('/ideas')
            ? 3
            : null;
    if (tab == null) return;
    if (tab == 0) {
      context
          .read<TaskProvider>()
          .load(assigneeId: context.read<AuthProvider>().user?.id);
    }
    setState(() => _tab = tab);
    if (tab == 0 && item.sourceType == 'work_task') {
      Navigator.of(context)
          .push(screenRoute(const TasksScreen()));
    }
  }

  /// The outbox's signal that the network is back and its send is done.
  ValueNotifier<int>? _reconnected;

  /// Pushes arriving on screen and pushes tapped from the background.
  final _pushes = <StreamSubscription<PushNotice>>[];

  /// Registers this phone for push (once signed in, which this screen means)
  /// and answers pushes: one arriving while the app is open is shown as a
  /// bar, since the system shows none then; a tapped one opens the inbox.
  /// Without Firebase settings or with push off on the server, nothing here
  /// happens (push_registrar.dart).
  void _startPush() {
    PushRegistrar? registrar;
    try {
      registrar = context.read<AuthProvider>().push;
    } catch (_) {
      return; // A screen tested without sign-in state.
    }
    if (registrar == null) return;
    final push = registrar;
    _pushes
      ..add(push.arrivals.listen(_pushArrived))
      ..add(push.taps.listen(_pushTapped));
    // The push that opened the app is readable once the library has started.
    push.signedIn().then((_) => push.launchedBy()).then((notice) {
      if (notice != null) _pushTapped(notice);
    });
  }

  void _pushArrived(PushNotice notice) {
    if (!mounted) return;
    context.read<InboxProvider>().load();
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      // Flutter keeps a bar with a button up until it is touched; this one goes by itself.
      persist: false,
      content: Text(notice.title),
      action: SnackBarAction(
          label: strings.text('push.open'), onPressed: () => _pushTapped(notice)),
    ));
  }

  void _pushTapped(PushNotice notice) {
    if (!mounted) return;
    context.read<InboxProvider>().load();
    setState(() => _tab = 4);
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // Read once the tree is built: the outbox is provided above this screen.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final outbox = mounted ? _outbox : null;
      if (outbox == null) return;
      _reconnected = outbox.reconnected..addListener(_refresh);
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _startPush();
    });
    // A link may have arrived before sign-in; later ones arrive while here.
    pendingZoneLink.addListener(_takeZoneLink);
    WidgetsBinding.instance.addPostFrameCallback((_) => _takeZoneLink());
  }

  @override
  void dispose() {
    _reconnected?.removeListener(_refresh);
    for (final subscription in _pushes) {
      subscription.cancel();
    }
    WidgetsBinding.instance.removeObserver(this);
    _scanRequests.dispose();
    pendingZoneLink.removeListener(_takeZoneLink);
    _zoneRequests.dispose();
    super.dispose();
  }

  /// A phone opened again is usually a new part of the day: the morning's
  /// reminder has arrived, or a manager has given out work. The screens
  /// loaded once, when the app started, and showed yesterday's until it was
  /// closed and opened again.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) return;
    _refresh();
  }

  /// On coming back to the front and on the network's return. What was kept
  /// on the phone goes first, so the lists read back include it. The inbox
  /// and the tasks are always read again; any other tab still showing what
  /// it read offline is too, which is what takes the offline banner down.
  Future<void> _refresh() async {
    if (!mounted) return;
    final inbox = context.read<InboxProvider>();
    final tasks = context.read<TaskProvider>();
    final userId = context.read<AuthProvider>().user?.id;
    final stale = _reloadsForOfflineTabs();
    await _sendKept();
    inbox.load();
    tasks.load(assigneeId: userId);
    for (final load in stale) {
      load();
    }
  }

  /// How to read again each tab, besides tasks and inbox, that is showing a
  /// copy read offline or an entry kept on the phone. A list read online with
  /// one idea added offline still labelled it "kept" after the outbox had
  /// sent it (seen on an emulator, 12.13). Each provider is optional, as in
  /// [_offlineSince].
  List<Future<void> Function()> _reloadsForOfflineTabs() {
    final loads = <Future<void> Function()>[];
    void add<T extends ChangeNotifier>(bool Function(T provider) stale,
        Future<void> Function(T provider) load) {
      try {
        final provider = context.read<T>();
        if (stale(provider)) loads.add(() => load(provider));
      } catch (_) {}
    }

    add<WorkLogProvider>(
        (p) => p.offlineSince != null || p.holdsKept, (p) => p.load());
    add<FiveSProvider>((p) => p.offlineSince != null, (p) => p.load());
    add<IdeaProvider>(
        (p) => p.offlineSince != null || p.holdsKept, (p) => p.load());
    return loads;
  }

  Future<void> _sendKept() async {
    final outbox = _outbox;
    if (outbox == null) return;
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final messenger = ScaffoldMessenger.of(context);
    await outbox.flush();
    if (outbox.refused > 0) {
      messenger.showSnackBar(SnackBar(
          content: Text(strings.keptRefused(outbox.refused,
              conflicts: outbox.conflicts))));
      outbox.acknowledgeRefused();
    }
  }

  /// The earliest time a tab is showing a kept copy from, or null when
  /// every tab is fresh. Each provider is optional, as the outbox is.
  DateTime? _offlineSince() {
    final times = <DateTime?>[];
    void add<T extends ChangeNotifier>(DateTime? Function(T provider) since) {
      try {
        times.add(since(context.watch<T>()));
      } catch (_) {}
    }

    add<TaskProvider>((provider) => provider.offlineSince);
    add<WorkLogProvider>((provider) => provider.offlineSince);
    add<FiveSProvider>((provider) => provider.offlineSince);
    add<IdeaProvider>((provider) => provider.offlineSince);
    add<InboxProvider>((provider) => provider.offlineSince);
    final kept = times.whereType<DateTime>().toList()..sort();
    return kept.isEmpty ? null : kept.first;
  }

  // Optional, so a screen tested without one still draws.
  Outbox? get _outbox {
    try {
      return context.read<Outbox>();
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final writes = mayWrite(context);
    // The tabs in the bar, by their number in the stack below.
    final shown = [0, if (writes) 1, 2, 3, 4];
    // The signed-in person's own: changes another person left on a shared
    // phone are theirs to send, and counting them here would offer a "Send
    // now" that sends nothing.
    final kept =
        _outbox == null ? 0 : context.watch<Outbox>().ownPending.length;
    final readAt = _offlineSince();
    return Scaffold(
      body: Column(children: [
        // Said while any tab shows what it read earlier, with when: a list
        // read yesterday is not to be taken for what stands now.
        if (readAt != null)
          Material(
            key: const Key('offline-banner'),
            color: Theme.of(context).colorScheme.surfaceContainerHighest,
            child: SafeArea(
              bottom: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                child: Row(children: [
                  const Icon(Icons.wifi_off),
                  const SizedBox(width: 12),
                  Expanded(
                      child: Text(strings.readOffline(readAt, DateTime.now()))),
                ]),
              ),
            ),
          ),
        // Said at the top of every tab while anything is waiting: somebody
        // who walked an audit in the basement should not have to wonder
        // whether it counted.
        if (kept > 0)
          Material(
            key: const Key('outbox-banner'),
            color: Theme.of(context).colorScheme.tertiaryContainer,
            child: SafeArea(
              bottom: false,
              // The offline notice above already keeps clear of the status bar.
              top: readAt == null,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
                child: Row(children: [
                  Icon(Icons.cloud_off,
                      color: Theme.of(context).colorScheme.onTertiaryContainer),
                  const SizedBox(width: 12),
                  Expanded(
                      child: Text(strings.keptOnPhone(kept),
                          style: TextStyle(
                              color: Theme.of(context)
                                  .colorScheme
                                  .onTertiaryContainer))),
                  TextButton(
                      onPressed: _refresh,
                      child: Text(strings.text('sendNow'))),
                ]),
              ),
            ),
          ),
        // All kept alive, so a half-typed entry survives a look at the tasks.
        Expanded(
          child: IndexedStack(index: _tab, children: [
            TodayScreen(
              onScan: _scanFromToday,
              onWriteLog: () => setState(() => _tab = 1),
              onOpenInbox: () => setState(() => _tab = 4),
            ),
            // A viewer keeps no work log: an empty place holds the tab's number, which the links above count by.
            if (writes) const WorkLogScreen() else const SizedBox.shrink(),
            FiveSScreen(
                scanRequests: _scanRequests, zoneRequests: _zoneRequests),
            const IdeasScreen(),
            InboxScreen(onOpen: _open)
          ]),
        ),
      ]),
      bottomNavigationBar: NavigationBar(
        selectedIndex: shown.indexOf(_tab),
        onDestinationSelected: (index) => setState(() => _tab = shown[index]),
        destinations: [
          NavigationDestination(
              icon: const Icon(Icons.today), label: strings.text('today')),
          if (writes)
            NavigationDestination(
              icon: const Icon(Icons.edit_note),
              label: strings.text('workLogTab')),
          NavigationDestination(
              icon: const Icon(Icons.fact_check_outlined),
              label: strings.text('fiveS')),
          NavigationDestination(
              icon: const Icon(Icons.lightbulb_outline),
              label: strings.text('ideas')),
          NavigationDestination(
            icon: Badge(
              isLabelVisible: context.watch<InboxProvider>().unread > 0,
              label: Text('${context.watch<InboxProvider>().unread}'),
              child: const Icon(Icons.notifications_outlined),
            ),
            label: strings.text('inbox'),
          ),
        ],
      ),
    );
  }
}
