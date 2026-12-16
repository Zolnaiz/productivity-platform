// Unit test for utils/huddle.dart: the morning huddle's figures from tasks and ideas, as on the web (huddle.ts).
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/utils/huddle.dart';

Map<String, dynamic> task(String id, {String status = 'todo', String? due, String? completedAt, String? assigneeId = 'me'}) => {
      'id': id,
      'title': id,
      'status': status,
      'dueDate': due,
      'completedAt': completedAt,
      'assigneeId': assigneeId,
    };

List<String> ids(List<Map<String, dynamic>> rows) => [for (final row in rows) '${row['id']}'];

void main() {
  const today = '2026-12-16';

  test('moves days on the calendar, across a month and a year', () {
    expect(shiftDay('2026-03-01', -1), '2026-02-28');
    expect(shiftDay('2026-12-31', 1), '2027-01-01');
  });

  test('sorts the work into yesterday, today, late, at risk and nobody', () {
    final figures = huddleFigures(today: today, ideas: const [], tasks: [
      task('done-yesterday', status: 'done', completedAt: '2026-12-15T09:00:00.000Z'),
      task('done-before', status: 'done', completedAt: '2026-12-10T09:00:00.000Z'),
      task('due-today', status: 'in_progress', due: today),
      task('late-older', due: '2026-12-01'),
      task('late-newer', status: 'in_progress', due: '2026-12-14'),
      task('done-late', status: 'done', due: '2026-12-01'),
      task('at-risk', due: '2026-12-18'),
      task('started-soon', status: 'in_progress', due: '2026-12-17'),
      task('far-off', due: '2026-12-30'),
      task('unassigned', due: '2026-12-30', assigneeId: null),
      task('parked', status: 'backlog', due: '2026-12-01'),
    ]);

    expect(ids(figures.finishedYesterday), ['done-yesterday']);
    expect(ids(figures.dueToday), ['due-today']);
    // Oldest first: the one that has waited longest is talked about first.
    expect(ids(figures.late), ['late-older', 'late-newer']);
    // Only work not yet started counts as at risk; today's own counts too.
    expect(ids(figures.atRisk), ['at-risk']);
    expect(ids(figures.nobodyOnIt), ['unassigned']);
  });

  test('counts a task finished before eight in the morning on the local day it was finished', () {
    // Built from local clock readings, so the test holds in any time zone; in
    // Ulaanbaatar (UTC+8) both stamps fall on the UTC day before.
    String earlyOn(int date) => DateTime(2026, 12, date, 7, 30).toUtc().toIso8601String();
    final figures = huddleFigures(today: today, ideas: const [], tasks: [
      task('yesterday-early', status: 'done', completedAt: earlyOn(15)),
      task('today-early', status: 'done', completedAt: earlyOn(16)),
    ]);

    expect(ids(figures.finishedYesterday), ['yesterday-early']);
  });

  test('counts the ideas still waiting for a decision', () {
    final figures = huddleFigures(today: today, tasks: const [], ideas: [
      {'id': 'new', 'title': 'Label the shelves', 'status': 'submitted'},
      {'id': 'old', 'title': 'Paint the floor', 'status': 'accepted'},
    ]);

    expect(ids(figures.ideasWaiting), ['new']);
  });
}
