// The user's tasks: loads them (falling back to the read cache offline) and keeps status changes in the outbox
// when there is no network.

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../models/task_model.dart';
import '../services/api_service.dart';
import '../services/outbox.dart';
import '../services/read_cache.dart';

class TaskProvider extends ChangeNotifier {
  TaskProvider(this._api, {this.outbox, this.cache});
  final ApiService _api;
  final Outbox? outbox;

  /// Where the list is kept for when the phone is offline.
  final ReadCache? cache;

  /// When the list on screen was read, while the phone cannot reach the
  /// server and shows the copy it kept; null when it is fresh.
  DateTime? offlineSince;

  /// The connection this screen's work goes through, for the account actions beside it.
  ApiService get api => _api;
  List<Task> tasks = [];
  bool loading = false;
  Object? error;
  bool get sessionExpired {
    try {
      final dynamic failure = error;
      return failure.response?.statusCode == 401;
    } catch (_) {
      return false;
    }
  }

  /// The review state of one task's documents, after a step taken on its sheet,
  /// so the card shows it without reloading the list.
  void setReviewStatus(String taskId, String? reviewStatus) {
    tasks = [
      for (final task in tasks)
        task.id == taskId
            ? task.copyWith(reviewStatus: reviewStatus ?? 'none')
            : task
    ];
    notifyListeners();
  }

  /// Whose list was last read, so a clash can read it again.
  String? _assigneeId;

  Future<void> load({required String? assigneeId}) async {
    _assigneeId = assigneeId;
    loading = true;
    error = null;
    notifyListeners();
    try {
      // The API scopes this endpoint to an organization, so keep other people's
      // work out of an operator's list - and out of what the phone keeps -
      // on a phone they may share on shift.
      final (mine, savedAt) = await readThrough(cache, 'tasks', () async {
        if (assigneeId == null) return [];
        return (await _api.getTasks())
            .where((task) => task['assigneeId'] == assigneeId)
            .toList();
      });
      tasks = [
        for (final task in mine)
          Task.fromJson(Map<String, dynamic>.from(task as Map))
      ];
      offlineSince = savedAt;
    } catch (e) {
      error = e;
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  /// A task changed from its card (new_task_sheet showEditTaskSheet), as the server saved it. Given to somebody
  /// else, it leaves this list, which holds the person's own work only.
  void replaceTask(Map<String, dynamic> saved) {
    final task = Task.fromJson(saved);
    tasks = [
      for (final item in tasks)
        if (item.id != task.id) item else if (task.assigneeId == _assigneeId) task
    ];
    notifyListeners();
  }

  Future<void> changeStatus(Task task, String status) async {
    final before = tasks;
    tasks = [
      for (final item in tasks)
        item.id == task.id ? item.copyWith(status: status) : item
    ];
    notifyListeners();
    try {
      // The status this screen showed: if somebody moved the task meanwhile, the server says so (EDIT_CONFLICT)
      // instead of this change quietly undoing theirs.
      final updated = await _api.updateTask(task.id, {'status': status},
          expected: {'status': task.status});
      tasks = [
        for (final item in tasks)
          item.id == task.id ? Task.fromJson(updated) : item
      ];
      error = null;
    } catch (e) {
      if (outbox != null && unanswered(e)) {
        // Moved on screen and kept: it goes to the server with the network.
        // It sets a status rather than adding a record, so a copy arriving
        // after one the server already saved changes nothing.
        await outbox!.keep(
            method: 'PATCH',
            path: '/tasks/${task.id}',
            kind: 'task',
            data: {'status': status},
            expected: {'status': task.status});
        error = null;
      } else {
        // Refused - a clash included: the old status comes back, and a clash reads the list again so the person
        // sees what stands now.
        tasks = before;
        error = e;
        if (e is DioException &&
            errorCodeOf(e) == 'EDIT_CONFLICT' &&
            _assigneeId != null) {
          await load(assigneeId: _assigneeId);
          error = e;
        }
      }
    }
    notifyListeners();
  }
}
