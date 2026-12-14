import 'package:flutter/foundation.dart';

import '../services/api_service.dart';
import '../services/read_cache.dart';

/// Something the person was told: work given to them, or the morning's
/// reminder of what is due and late.
class InboxItem {
  const InboxItem({
    required this.id,
    required this.title,
    this.titleKey,
    this.titleParams = const {},
    this.body = '',
    this.bodyKey,
    this.bodyParams = const {},
    this.read = false,
    this.createdAt,
    this.link,
    this.sourceType,
  });

  final String id;
  final String title;
  final String? titleKey;
  final Map<String, dynamic> titleParams;
  final String body;

  /// The body as a key and its parts; [body] is the English, kept for email.
  final String? bodyKey;
  final Map<String, dynamic> bodyParams;
  final bool read;
  final DateTime? createdAt;

  /// Where on the web it points, `/tasks` or `/ideas`; the phone opens the
  /// tab that holds the same thing.
  final String? link;

  /// What raised it: `work_task` for a task given to them, `daily_digest`
  /// for the morning's list. Decides where opening it goes (home_screen.dart).
  final String? sourceType;

  factory InboxItem.fromJson(Map<String, dynamic> json) => InboxItem(
        id: json['id'] as String,
        title: json['title'] as String? ?? '',
        titleKey: json['titleKey'] as String?,
        titleParams:
            (json['titleParams'] as Map?)?.cast<String, dynamic>() ?? const {},
        body: json['body'] as String? ?? '',
        bodyKey: json['bodyKey'] as String?,
        bodyParams:
            (json['bodyParams'] as Map?)?.cast<String, dynamic>() ?? const {},
        read: json['readAt'] != null,
        createdAt: DateTime.tryParse(json['createdAt'] as String? ?? ''),
        link: json['link'] as String?,
        sourceType: json['sourceType'] as String?,
      );

  InboxItem markedRead() => InboxItem(
        id: id,
        title: title,
        titleKey: titleKey,
        titleParams: titleParams,
        body: body,
        bodyKey: bodyKey,
        bodyParams: bodyParams,
        read: true,
        createdAt: createdAt,
        link: link,
        sourceType: sourceType,
      );
}

/// The person's inbox on the phone.
///
/// The server already told people — the morning reminder, a task given to
/// them — but only a browser could read it, and the people most in need of
/// being told are the ones on the floor without one.
class InboxProvider extends ChangeNotifier {
  InboxProvider(this._api, {this.cache});
  final ApiService _api;

  /// Where the messages are kept for when the phone is offline.
  final ReadCache? cache;

  /// When the messages on screen were read, while showing the kept copy.
  DateTime? offlineSince;

  List<InboxItem> items = [];
  bool loading = false;
  Object? error;

  int get unread => items.where((item) => !item.read).length;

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
      final (read, savedAt) =
          await readThrough(cache, 'notifications', _api.getNotifications);
      items = read
          .cast<Map>()
          .map((item) => InboxItem.fromJson(item.cast<String, dynamic>()))
          .toList();
      offlineSince = savedAt;
    } catch (e) {
      error = e;
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  /// Marks one read on screen at once, and puts it back if the server says no:
  /// an item that looks read and is not would never be seen again.
  Future<void> markRead(InboxItem item) async {
    if (item.read) return;
    final before = items;
    items = [for (final each in items) each.id == item.id ? each.markedRead() : each];
    notifyListeners();
    try {
      await _api.markNotificationAsRead(item.id);
    } catch (e) {
      items = before;
      error = e;
      notifyListeners();
    }
  }

  /// Everything read in one go, put back the same way if the server says no.
  Future<void> markAllRead() async {
    if (unread == 0) return;
    final before = items;
    items = [for (final each in items) each.read ? each : each.markedRead()];
    notifyListeners();
    try {
      await _api.markAllNotificationsRead();
    } catch (e) {
      items = before;
      error = e;
      notifyListeners();
    }
  }
}
