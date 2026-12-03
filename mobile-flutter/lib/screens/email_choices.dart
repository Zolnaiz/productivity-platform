// Which notifications also come by e-mail (PLAN_V2 §2), on the phone's profile screen. The in-app inbox always
// gets everything; requests and directives must reach the person and cannot be turned off (shown locked). Rules
// on the server: backend operations/notification-prefs.ts. Changing a choice needs a connection.

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';

class EmailChoices extends StatefulWidget {
  const EmailChoices({super.key, required this.api});
  final ApiService api;

  @override
  State<EmailChoices> createState() => _EmailChoicesState();
}

class _EmailChoicesState extends State<EmailChoices> {
  List<Map<String, dynamic>>? _rows;
  Object? _error;

  @override
  void initState() {
    super.initState();
    widget.api.getEmailChoices().then((rows) {
      if (mounted) setState(() => _rows = rows);
    }).catchError((Object error) {
      if (mounted) setState(() => _rows = const []);
    });
  }

  Future<void> _change(String category, bool email) async {
    final before = _rows;
    setState(() {
      _error = null;
      _rows = [for (final row in _rows ?? <Map<String, dynamic>>[]) row['category'] == category ? {...row, 'email': email} : row];
    });
    try {
      final rows = await widget.api.setEmailChoices({category: email});
      if (mounted) setState(() => _rows = rows);
    } catch (error) {
      if (mounted) {
        setState(() {
          _rows = before;
          _error = error;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final rows = _rows;
    if (rows == null || rows.isEmpty) return const SizedBox.shrink();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(strings.text('emailChoices.title'), style: Theme.of(context).textTheme.titleMedium),
      Text(strings.text('emailChoices.hint')),
      for (final row in rows)
        SwitchListTile(
          key: Key('email-${row['category']}'),
          contentPadding: EdgeInsets.zero,
          value: row['email'] == true,
          onChanged: row['locked'] == true ? null : (on) => _change(row['category'] as String, on),
          title: Text(strings.text('emailChoices.${row['category']}')),
          subtitle: row['locked'] == true ? Text(strings.text('emailChoices.locked')) : null,
        ),
      if (_error != null)
        Text(strings.error(_error!), style: TextStyle(color: Theme.of(context).colorScheme.error)),
    ]);
  }
}
