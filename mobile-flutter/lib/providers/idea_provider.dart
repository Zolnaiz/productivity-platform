import 'package:flutter/foundation.dart';

import '../services/api_service.dart';
import '../services/outbox.dart';
import '../services/read_cache.dart';

/// One idea in the organization's idea box.
class Idea {
  const Idea({
    required this.id,
    required this.title,
    this.description = '',
    this.area = '',
    this.benefit = '',
    this.status = 'submitted',
    this.reviewNote = '',
    this.authorId,
    this.createdAt,
  });

  final String id;
  final String title;
  final String description;
  final String area;
  final String benefit;

  /// submitted, approved, done or declined.
  final String status;
  final String reviewNote;
  final String? authorId;
  final String? createdAt;

  factory Idea.fromJson(Map<String, dynamic> json) => Idea(
        id: json['id'] as String? ?? '',
        title: json['title'] as String? ?? '',
        description: json['description'] as String? ?? '',
        area: json['area'] as String? ?? '',
        benefit: json['benefit'] as String? ?? '',
        status: json['status'] as String? ?? 'submitted',
        reviewNote: json['reviewNote'] as String? ?? '',
        authorId: json['authorId'] as String?,
        createdAt: json['createdAt'] as String?,
      );
}

/// The idea box, from the phone.
///
/// The person with the idea is on the floor, looking at the thing that could
/// be better. Putting it in has to take less time than forgetting it: a line,
/// where, and a photograph of how it is now.
class IdeaProvider extends ChangeNotifier {
  IdeaProvider(this._api, {this.outbox, this.cache});

  final ApiService _api;
  final Outbox? outbox;

  /// Where the list is kept for when the phone is offline.
  final ReadCache? cache;

  /// When the list on screen was read, while showing the kept copy.
  DateTime? offlineSince;

  List<Idea> ideas = [];

  /// Whether the list shows an idea kept on the phone (no id yet). Once the
  /// outbox has sent it, the list is read again (home_screen.dart _refresh)
  /// so the server's copy replaces it; until then it stays labelled as kept.
  bool get holdsKept => ideas.any((idea) => idea.id.isEmpty);
  bool loading = false;
  bool saving = false;
  bool lastKept = false;
  Object? error;

  Future<void> load() async {
    loading = true;
    error = null;
    notifyListeners();
    try {
      final (read, savedAt) = await readThrough(cache, 'ideas', _api.getIdeas);
      ideas = [for (final idea in read) Idea.fromJson(Map<String, dynamic>.from(idea as Map))];
      offlineSince = savedAt;
    } catch (e) {
      error = e;
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  /// Puts an idea in. Returns it, or null when it was not saved; an idea
  /// kept on the phone comes back without an id, so no photograph yet.
  Future<Idea?> submit(
      {required String title,
      String description = '',
      String area = '',
      String benefit = ''}) async {
    saving = true;
    error = null;
    lastKept = false;
    notifyListeners();
    final body = {
      'title': title,
      if (description.isNotEmpty) 'description': description,
      if (area.isNotEmpty) 'area': area,
      if (benefit.isNotEmpty) 'benefit': benefit,
    };
    // One key from the first try on, so a copy sent after a lost answer is
    // the same idea to the server, not a second one.
    final key = newIdempotencyKey();
    try {
      final idea = Idea.fromJson(await _api.createIdea(body, idempotencyKey: key));
      ideas = [idea, ...ideas];
      return idea;
    } catch (e) {
      if (outbox != null && unanswered(e)) {
        await outbox!
            .keep(method: 'POST', path: '/ideas', kind: 'idea', data: body, key: key);
        lastKept = true;
        final kept = Idea(
            id: '', title: title, description: description, area: area, benefit: benefit);
        ideas = [kept, ...ideas];
        return kept;
      }
      error = e;
      return null;
    } finally {
      saving = false;
      notifyListeners();
    }
  }

  /// Whether the last photograph saved was kept on the phone for later (outbox.dart sendOrKeepPhoto).
  bool photoKept = false;

  /// The photograph of how it is now: sent, or kept for later when there is no network.
  Future<bool> addBeforePhoto(Idea idea,
      {required List<int> bytes, required String fileName}) async {
    if (idea.id.isEmpty) return false;
    try {
      photoKept = !await sendOrKeepPhoto(_api, outbox,
          ownerType: 'idea', ownerId: idea.id, bytes: bytes, fileName: fileName, kind: 'before');
      return true;
    } catch (e) {
      error = e;
      notifyListeners();
      return false;
    }
  }
}
