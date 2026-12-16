// The morning huddle's figures on the phone (web components/huddle/huddle.ts huddleFigures, the task and idea part):
// how yesterday went, what today holds, what needs a decision. Read from the tasks and ideas the signed-in person may
// see, so a worker gets their own huddle and a manager their team's. Pure; huddle_screen.dart shows it and
// test/huddle_test.dart states the rules.

/// How many days ahead a task nobody has started counts as at risk (the web's AT_RISK_DAYS).
const atRiskDays = 2;

class HuddleFigures {
  const HuddleFigures({
    required this.finishedYesterday,
    required this.dueToday,
    required this.late,
    required this.atRisk,
    required this.nobodyOnIt,
    required this.ideasWaiting,
  });

  final List<Map<String, dynamic>> finishedYesterday;
  final List<Map<String, dynamic>> dueToday;

  /// Open and past their date, the oldest first.
  final List<Map<String, dynamic>> late;

  /// Not started and due within [atRiskDays], the soonest first.
  final List<Map<String, dynamic>> atRisk;
  final List<Map<String, dynamic>> nobodyOnIt;
  final List<Map<String, dynamic>> ideasWaiting;
}

// A stamp (completedAt) is read on its local day: sliced, one made before 08:00 in Ulaanbaatar fell on the UTC day
// before. A plain yyyy-mm-dd (a due date) stays as written.
String? _day(Object? value) {
  if (value is! String || value.length < 10) return null;
  if (value.length == 10) return value;
  final moment = DateTime.tryParse(value);
  return moment == null ? value.substring(0, 10) : moment.toLocal().toIso8601String().substring(0, 10);
}

bool _open(Map<String, dynamic> task) => task['status'] != 'done' && task['status'] != 'backlog';

/// yyyy-mm-dd of [day] moved by [days], on the calendar (no clock, so no daylight-saving slip).
String shiftDay(String day, int days) {
  final parts = day.split('-').map(int.parse).toList();
  final moved = DateTime.utc(parts[0], parts[1], parts[2] + days);
  return moved.toIso8601String().substring(0, 10);
}

int _byDue(Map<String, dynamic> a, Map<String, dynamic> b) =>
    (_day(a['dueDate']) ?? '').compareTo(_day(b['dueDate']) ?? '');

/// The huddle for [today] (yyyy-mm-dd in the organisation's day) from what the server sent.
HuddleFigures huddleFigures({
  required String today,
  required List<Map<String, dynamic>> tasks,
  required List<Map<String, dynamic>> ideas,
}) {
  final yesterday = shiftDay(today, -1);
  final atRiskUntil = shiftDay(today, atRiskDays);
  return HuddleFigures(
    finishedYesterday:
        tasks.where((task) => task['status'] == 'done' && _day(task['completedAt']) == yesterday).toList(),
    dueToday: tasks.where((task) => _open(task) && _day(task['dueDate']) == today).toList(),
    late: tasks.where((task) {
      final due = _day(task['dueDate']);
      return _open(task) && due != null && due.compareTo(today) < 0;
    }).toList()
      ..sort(_byDue),
    atRisk: tasks.where((task) {
      final due = _day(task['dueDate']);
      return task['status'] == 'todo' && due != null && due.compareTo(today) >= 0 && due.compareTo(atRiskUntil) <= 0;
    }).toList()
      ..sort(_byDue),
    nobodyOnIt: tasks.where((task) => _open(task) && task['assigneeId'] == null).toList(),
    ideasWaiting: ideas.where((idea) => idea['status'] == 'submitted').toList(),
  );
}
