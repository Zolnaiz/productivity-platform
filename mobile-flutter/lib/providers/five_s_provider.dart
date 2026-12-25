import 'package:flutter/foundation.dart';

import '../models/five_s_model.dart';
import '../services/api_service.dart';
import '../services/outbox.dart';
import '../services/read_cache.dart';

/// The 5S walk on the phone: the areas to check and the checklists to check
/// them against.
///
/// The daily check is the operator's, and the operator is on the floor with a
/// phone, not at a desk. Until this, the check could be walked only in a
/// browser, so it was walked from memory afterwards or not at all.
class FiveSProvider extends ChangeNotifier {
  FiveSProvider(this._api, {this.outbox, this.cache});
  final ApiService _api;

  /// Where a change goes when the phone is offline. Without one, an
  /// offline change fails as any other would.
  final Outbox? outbox;

  /// Where the areas and checklists are kept, so an area can still be found
  /// and walked where there is no signal - which is where most of them are.
  final ReadCache? cache;

  /// When the areas on screen were read, while showing the kept copy.
  DateTime? offlineSince;

  /// The connection this screen's work goes through, for the screens it opens.
  ApiService get api => _api;

  /// Whether the last change was kept on the phone rather than sent.
  bool lastKept = false;

  List<FiveSPlan> plans = [];
  List<AuditTemplate> templates = [];
  bool loading = false;
  bool saving = false;
  Object? error;

  bool get sessionExpired {
    try {
      final dynamic failure = error;
      return failure.response?.statusCode == 401;
    } catch (_) {
      return false;
    }
  }

  Future<void> load() async {
    loading = true;
    error = null;
    notifyListeners();
    try {
      final results = await Future.wait([
        readThrough(cache, 'fiveSPlans', _api.getFiveSPlans),
        readThrough(cache, 'auditTemplates', _api.getAuditTemplates),
      ]);
      Map<String, dynamic> json(dynamic item) => Map<String, dynamic>.from(item as Map);
      plans = results[0].$1.map((item) => FiveSPlan.fromJson(json(item))).toList();
      // Only the 5S checklists that are in use: a retired checklist is kept
      // for the runs made against it, not for new ones.
      templates = results[1]
          .$1
          .map((item) => AuditTemplate.fromJson(json(item)))
          .where((template) => template.isActive && template.category == '5s')
          .toList();
      // The older of the two, if either is a kept copy.
      final saved = [results[0].$2, results[1].$2].whereType<DateTime>().toList()..sort();
      offlineSince = saved.isEmpty ? null : saved.first;
    } catch (e) {
      error = e;
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  /// The plan and area as last read, found again after a reload.
  (FiveSPlan, FiveSZone)? find(String planId, String zoneId) {
    for (final plan in plans) {
      if (plan.id != planId) continue;
      for (final zone in plan.zones) {
        if (zone.id == zoneId) return (plan, zone);
      }
    }
    return null;
  }

  /// How many photographs each red tag has, by the tag's id.
  final Map<String, int> photoCounts = {};

  /// Reads how many photographs these tags have. Quietly: the counts are a
  /// courtesy, and a tag without one still shows.
  Future<void> loadPhotoCounts(List<FiveSRedTag> redTags) async {
    for (final redTag in redTags) {
      try {
        final files = await _api.getAttachments('five_s_red_tag', redTag.id);
        photoCounts[redTag.id] = files.length;
      } catch (_) {
        // Left as it was.
      }
    }
    notifyListeners();
  }

  /// Whether the last photograph saved was kept on the phone, to be sent when
  /// the network is back, rather than sent (outbox.dart sendOrKeepPhoto).
  bool photoKept = false;

  /// Attaches a photograph of the tagged item, as it was found. Returns
  /// whether it was saved (sent, or kept for later).
  Future<bool> addRedTagPhoto(FiveSRedTag redTag,
      {required List<int> bytes, required String fileName}) async {
    saving = true;
    error = null;
    notifyListeners();
    try {
      photoKept = !await sendOrKeepPhoto(_api, outbox,
          ownerType: 'five_s_red_tag', ownerId: redTag.id, kind: 'before', bytes: bytes, fileName: fileName);
      photoCounts[redTag.id] = (photoCounts[redTag.id] ?? 0) + 1;
      return true;
    } catch (e) {
      error = e;
      return false;
    } finally {
      saving = false;
      notifyListeners();
    }
  }

  /// Tags something in an area. Returns whether it was saved.
  Future<bool> addRedTag(FiveSPlan plan, FiveSZone zone,
      {required String title, String disposition = ''}) async {
    final body = {
      'title': title,
      if (disposition.isNotEmpty) 'disposition': disposition,
    };
    return _write((key) => _api.addRedTag(plan.id, zone.id, body, idempotencyKey: key),
        kind: 'redTag',
        path: '/five-s-layouts/${plan.id}/zones/${zone.id}/red-tags',
        data: body);
  }

  /// Records that an area was cleaned today. Returns whether it was saved.
  Future<bool> markCleaned(FiveSPlan plan, FiveSZone zone) =>
      _write((key) => _api.markZoneCleaned(plan.id, zone.id, idempotencyKey: key),
          kind: 'cleaned',
          path: '/five-s-layouts/${plan.id}/zones/${zone.id}/cleaned');

  /// Sends one change, then reads the plans again rather than guess at what
  /// the server made of it. [send] is given the change's key, which it sends
  /// on the first try and the outbox keeps for every try after.
  Future<bool> _write(Future<Object?> Function(String key) send,
      {required String kind,
      required String path,
      Map<String, dynamic>? data}) async {
    saving = true;
    error = null;
    lastKept = false;
    notifyListeners();
    final key = newIdempotencyKey();
    try {
      await send(key);
      saving = false;
      await load();
      return true;
    } catch (e) {
      if (outbox != null && unanswered(e)) {
        await outbox!
            .keep(method: 'POST', path: path, kind: kind, data: data, key: key);
        lastKept = true;
        return true;
      }
      error = e;
      return false;
    } finally {
      saving = false;
      notifyListeners();
    }
  }

  /// Whether the area is already being put right, and by whom and by when;
  /// null when that could not be read, as where there is no signal.
  Future<({bool open, String? assignee, String? dueDate})?> openFix(
      FiveSZone zone) async {
    try {
      final fix = await _api.getOpenFix(zone.id);
      return (
        open: fix['open'] == true,
        assignee: fix['assignee'] as String?,
        dueDate: fix['dueDate'] as String?
      );
    } catch (_) {
      return null;
    }
  }

  /// Records the walk with its notes and photographs. [ontoOpenFix] puts what
  /// it found onto the fix already open for the area, if there is one, rather
  /// than raising a new one. Returns the score, and how many photographs could
  /// neither be sent nor kept; null when the walk was not saved, so the
  /// answers stay on screen to be sent again.
  Future<({int score, int photosLost})?> submit({
    required FiveSZone zone,
    required AuditTemplate template,
    required AuditAnswers answers,
    AuditTier? tier,
    Map<String, String> notes = const {},
    Map<String, List<({List<int> bytes, String name})>> photos = const {},
    bool ontoOpenFix = false,
  }) async {
    final score = scoreAnswers(template, answers);
    saving = true;
    error = null;
    lastKept = false;
    notifyListeners();
    // The phone names the run, so its photographs can wait behind it.
    final runId = newRecordId();
    final body = {
      'id': runId,
      'templateId': template.id,
      'zoneId': zone.id,
      if (tier != null) 'tier': tier.tier,
      'location': zone.location,
      'score': score,
      'status': 'submitted',
      'answers': answersForRun(template, answers, notes),
      if (ontoOpenFix) 'fix': 'open',
    };
    // A walk is recorded once however often it is sent: a second run would
    // move the area's score again and raise its follow-up work twice.
    final key = newIdempotencyKey();
    try {
      try {
        await _api.createAuditRun(body, idempotencyKey: key);
      } catch (e) {
        if (outbox == null || !unanswered(e)) rethrow;
        // Walked where there is no signal: kept, and sent once there is.
        await outbox!.keep(
            method: 'POST',
            path: '/audit-runs',
            kind: 'audit',
            data: body,
            key: key);
        lastKept = true;
      }
      final lost = await _sendPhotos(runId, photos);
      // The area's score has moved on the server; read it back rather than
      // guess at how the server rounds and stores it.
      saving = false;
      if (!lastKept) await load();
      return (score: score, photosLost: lost);
    } catch (e) {
      error = e;
      return null;
    } finally {
      saving = false;
      notifyListeners();
    }
  }

  /// Attaches the walk's photographs, each to the question it shows. The walk
  /// is recorded by now, so a photograph refused is counted, not thrown.
  Future<int> _sendPhotos(String runId,
      Map<String, List<({List<int> bytes, String name})>> photos) async {
    var lost = 0;
    for (final MapEntry(key: questionId, value: taken) in photos.entries) {
      for (final photo in taken) {
        try {
          await sendOrKeepPhoto(_api, outbox,
              ownerType: 'audit_run',
              ownerId: runId,
              part: questionId,
              bytes: photo.bytes,
              fileName: photo.name,
              keepOnly: lastKept);
        } catch (_) {
          lost++;
        }
      }
    }
    return lost;
  }

  /// The photograph of how an area should look, when one was taken: the
  /// newest, if there are several. Null when there is none, or it could not
  /// be fetched - the checklist stands without it.
  Future<Uint8List?> standardPhoto(FiveSZone zone) async {
    try {
      final standards = (await _api.getAttachments('five_s_zone', zone.id))
          .where((item) => item['kind'] == 'standard')
          .toList();
      if (standards.isEmpty) return null;
      return await _api.getAttachmentBytes(standards.last['id'] as String);
    } catch (_) {
      return null;
    }
  }
}
