// Widget tests for the fixes from the phone UX review (task 7): the Today shortcut rows (no duplicate of the
// task list, room for Mongolian labels, the manager's own screens), empty screens that say what belongs on
// them, worded add buttons on the calendar and the notes, and the weekly check-in named in the work log.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:productivity_mobile/providers/auth_provider.dart';
import 'package:productivity_mobile/providers/task_provider.dart';
import 'package:productivity_mobile/providers/work_log_provider.dart';
import 'package:productivity_mobile/screens/calendar_screen.dart';
import 'package:productivity_mobile/screens/goals_screen.dart';
import 'package:productivity_mobile/screens/my_requests_screen.dart';
import 'package:productivity_mobile/screens/notes_screen.dart';
import 'package:productivity_mobile/screens/today_screen.dart';
import 'package:productivity_mobile/screens/weekly_checkin_screen.dart';
import 'package:productivity_mobile/screens/work_log_screen.dart';
import 'package:productivity_mobile/services/api_service.dart';

import 'support/fake_api.dart';

Widget _app(Widget home) => MaterialApp(
    locale: const Locale('mn'),
    supportedLocales: const [Locale('en'), Locale('mn')],
    localizationsDelegates: testDelegates,
    home: home);

/// Signed in with [role], as the Today screen is shown after sign-in.
Future<AuthProvider> _signedIn(ApiService api, String role) async {
  final auth = AuthProvider(apiService: api);
  await auth.fromJson({
    'user': {'id': 'u1', 'email': 'a@example.com', 'fullName': 'A', 'role': role},
    'isAuthenticated': true
  });
  return auth;
}

void main() {
  testWidgets('Today keeps no second way to the task list and lays its places out three to a row', (tester) async {
    final (api, _, _) = await makeApi((_) => jsonReply(envelope([])));
    final auth = await _signedIn(api, 'user');
    await tester.pumpWidget(ChangeNotifierProvider.value(
        value: auth, child: _app(Scaffold(body: TodayShortcuts(api: api)))));

    // "All tasks" sits right above the rows; a "My tasks" place repeated it.
    expect(find.byKey(const Key('shortcut-tasks')), findsNothing);
    // Six places: two full rows of three, so "Өнөөдрийн зорилго" no longer breaks inside a word.
    expect(find.byType(Row), findsNWidgets(2));
    expect(find.descendant(of: find.byType(Row).first, matching: find.byType(InkWell)), findsNWidgets(3));
    // The manager's screens are not offered to somebody the server would refuse.
    expect(find.byKey(const Key('shortcut-workload.title')), findsNothing);
  });

  testWidgets('a manager finds the team workload, monitoring and requests to decide on Today', (tester) async {
    final (api, _, _) = await makeApi((_) => jsonReply(envelope([])));
    final auth = await _signedIn(api, 'manager');
    await tester.pumpWidget(ChangeNotifierProvider.value(
        value: auth, child: _app(Scaffold(body: SingleChildScrollView(child: TodayShortcuts(api: api))))));

    for (final label in ['workload.title', 'me.title', 'requests.title']) {
      expect(find.byKey(Key('shortcut-$label')), findsOneWidget);
    }
    // Nine places: three rows of three.
    expect(find.byType(Row), findsNWidgets(3));
  });

  testWidgets('an empty goals list says what to write there', (tester) async {
    final (api, _, _) = await makeApi((_) => jsonReply(envelope([])));
    await tester.pumpWidget(_app(GoalsScreen(api: api)));
    await settleUntil(tester, () => find.textContaining('Өнөөдөр зорилго алга').evaluate().isNotEmpty);

    expect(find.textContaining('гол зорилгоо дээр бичээд'), findsOneWidget);
  });

  testWidgets('an empty list of my requests says what can be asked for and where', (tester) async {
    final (api, _, _) = await makeApi((_) => jsonReply(envelope({'toMe': [], 'mine': []})));
    await tester.pumpWidget(_app(MyRequestsScreen(api: api)));
    await settleUntil(tester, () => find.textContaining('хүсэлт гаргаагүй').evaluate().isNotEmpty);

    expect(find.textContaining('«Ур чадвар хүсэх»'), findsOneWidget);
  });

  testWidgets('the calendar and the notes say in words what their add button adds', (tester) async {
    final (api, _, _) = await makeApi((request) => request.path.contains('calendar')
        ? jsonReply(envelope({'from': '2026-12-01', 'to': '2026-12-31', 'items': []}))
        : jsonReply(envelope([])));
    await tester.pumpWidget(_app(CalendarScreen(api: api)));
    await tester.pumpAndSettle();
    expect(find.descendant(of: find.byKey(const Key('calendar-add')), matching: find.text('Энэ өдөрт ажил нэмэх')),
        findsOneWidget);

    await tester.pumpWidget(_app(NotesScreen(api: api)));
    await tester.pumpAndSettle();
    expect(find.descendant(of: find.byKey(const Key('note-new')), matching: find.text('Шинэ тэмдэглэл')),
        findsOneWidget);
  });

  testWidgets('the work log names the weekly check-in in its body and opens it', (tester) async {
    final (api, _, _) = await makeApi((_) => jsonReply(envelope([])));
    final auth = await _signedIn(api, 'user');
    await tester.pumpWidget(MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: auth),
        ChangeNotifierProvider.value(value: TaskProvider(api)),
        ChangeNotifierProvider.value(value: WorkLogProvider(api)),
      ],
      child: _app(const WorkLogScreen()),
    ));
    await tester.pumpAndSettle();

    final link = find.byKey(const Key('week-link'));
    await tester.scrollUntilVisible(link, 200, scrollable: find.byType(Scrollable).first);
    expect(find.descendant(of: link, matching: find.text('Миний долоо хоног')), findsOneWidget);
    await tester.tap(link);
    await tester.pumpAndSettle();
    expect(find.byType(WeeklyCheckinScreen), findsOneWidget);
  });
}
