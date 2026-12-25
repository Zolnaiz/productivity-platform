import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../models/five_s_model.dart';
import '../models/work_log_model.dart' show localDay;

/// A check half way through, kept on the phone as it is answered
/// (five_s_walk_screen.dart): a call, a flat battery or a closed app does not
/// send anybody round the area again.
///
/// One per person, area and checklist, for the day it was walked: yesterday's
/// answers say nothing about the area today. Photographs are too large to keep
/// here and are taken again.
class WalkDraft {
  WalkDraft({required String? userId, required String zoneId})
      : _start = 'walkDraft:${userId ?? ''}:$zoneId:';

  final String _start;

  Future<({AuditAnswers answers, Map<String, String> notes})?> read(
      String templateId) async {
    final prefs = await SharedPreferences.getInstance();
    try {
      final kept = json.decode(prefs.getString('$_start$templateId') ?? 'null');
      if (kept is! Map || kept['day'] != localDay(DateTime.now())) return null;
      return (
        answers: (kept['answers'] as Map).cast<String, String>(),
        notes: (kept['notes'] as Map).cast<String, String>()
      );
    } catch (_) {
      return null;
    }
  }

  Future<void> keep(String templateId, AuditAnswers answers,
      Map<String, String> notes) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
        '$_start$templateId',
        json.encode(
            {'day': localDay(DateTime.now()), 'answers': answers, 'notes': notes}));
  }

  Future<void> clear(String templateId) async =>
      (await SharedPreferences.getInstance()).remove('$_start$templateId');
}
