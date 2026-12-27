// Whether the signed-in person may write records at all. A viewer reads (backend/src/shared/roles.ts: the `viewer`
// list holds no tasks:update, worklogs:*, goals:*, requests:use, ideas:create or audits:create), so the screens
// leave out for them the buttons and tabs the server would only refuse. Used by the home, today, tasks, ideas,
// 5S, inbox, notes and profile screens.
import 'package:flutter/widgets.dart';
import 'package:provider/provider.dart';

import '../providers/auth_provider.dart';

/// False for a viewer only. Read optionally, so a screen tested without sign-in state still draws whole.
bool mayWrite(BuildContext context) {
  try {
    return context.read<AuthProvider>().user?.role != 'viewer';
  } catch (_) {
    return true;
  }
}
