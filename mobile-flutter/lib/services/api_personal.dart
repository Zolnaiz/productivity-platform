part of 'api_service.dart';

/// The signed-in person's own things: task documents, e-mail and push
/// choices, notes, daily goals, checklists, the weekly check-in, the SUS
/// questionnaire, monitoring figures and account deletion.
///
/// An extension in the same library as [ApiService], so it shares the
/// client, the token handling and the private helpers; callers use
/// `ApiService().method()` exactly as before.
extension ApiPersonal on ApiService {
  /// A task's work documents and their review (backend operations/deliverables.ts):
  /// `{review: {status, note, ...}, files: [... newest version first]}`.
  Future<Map<String, dynamic>> getDeliverables(String taskId) async {
    final response = await _dio.get('/tasks/$taskId/deliverables');
    return (response.data as Map).cast<String, dynamic>();
  }

  /// Adds a document or photo to the person's own task. Refused while the
  /// documents are under review or approved (DELIVERABLE_LOCKED).
  Future<Map<String, dynamic>> uploadDeliverable(
      String taskId, List<int> bytes, String fileName) async {
    final form = FormData.fromMap(
        {'file': MultipartFile.fromBytes(bytes, filename: fileName)});
    final response = await _dio.post('/tasks/$taskId/deliverables', data: form);
    return (response.data as Map).cast<String, dynamic>();
  }

  /// Which notifications also come by e-mail: [{category, email, locked}] (backend notification-prefs.ts).
  Future<List<Map<String, dynamic>>> getEmailChoices() async {
    final response = await _dio.get('/notifications/preferences');
    return _lines(response.data);
  }

  Future<List<Map<String, dynamic>>> setEmailChoices(
      Map<String, bool> choices) async {
    final response =
        await _dio.put('/notifications/preferences', data: choices);
    return _lines(response.data);
  }

  /// Whether the server sends pushes (GET /notifications/push-status); false
  /// when it cannot say, so the phone never asks for permission in vain.
  Future<bool> pushEnabled() async {
    final response = await _dio.get('/notifications/push-status');
    final body = response.data;
    final data =
        body is Map && body['data'] is Map ? body['data'] as Map : body;
    return data is Map && data['enabled'] == true;
  }

  /// Tells the server this phone's push token for the signed-in person.
  Future<void> registerPushDevice(String token, String platform) async {
    await _dio.post('/notifications/push-devices',
        data: {'token': token, 'platform': platform});
  }

  /// Asks the server to forget this phone's push token (on signing out).
  Future<void> forgetPushDevice(String token) async {
    await _dio
        .post('/notifications/push-devices/forget', data: {'token': token});
  }

  /// Monitoring and evaluation (backend operations/me.controller.ts, reports:close): pillars, indicators with their
  /// series and readings `{latest, change, expected, atTarget, status}`, and the composite index.
  Future<Map<String, dynamic>> getMonitoring() async {
    final response = await _dio.get('/monitoring');
    return (response.data as Map).cast<String, dynamic>();
  }

  /// Productivity by department: `{months, departments, rows: [{departmentId, period, output, perHour, ...}], benchmark}`.
  Future<Map<String, dynamic>> getProductivity() async {
    final response = await _dio.get('/monitoring/productivity');
    return (response.data as Map).cast<String, dynamic>();
  }

  /// One department's output for a month (YYYY-MM), in tögrög; typing it again replaces it.
  Future<void> saveDepartmentOutput(
      String departmentId, String period, double output) async {
    await _dio.put('/monitoring/outputs/$departmentId/$period',
        data: {'output': output});
  }

  /// A typed indicator's value for a month (YYYY-MM); typing it again replaces it. Only an indicator with source
  /// `manual` takes one - the others are counted from the records (backend operations/me.service.ts saveValue).
  Future<void> saveIndicatorValue(
      String indicatorId, String period, double value) async {
    await _dio.put('/monitoring/indicators/$indicatorId/values/$period',
        data: {'value': value});
  }

  /// My personal notes (backend operations/notes.controller.ts): [{id, title, content, tag, pinned, remindOn, taskId}].
  Future<List<Map<String, dynamic>>> getNotes() async {
    final response = await _dio.get('/notes');
    return _lines(response.data);
  }

  Future<Map<String, dynamic>> createNote(Map<String, dynamic> note) async {
    final response = await _dio.post('/notes', data: note);
    return (response.data as Map).cast<String, dynamic>();
  }

  /// Pins or unpins a note, or sets or clears its reminder day.
  Future<Map<String, dynamic>> updateNote(
      String id, Map<String, dynamic> change) async {
    final response = await _dio.patch('/notes/$id', data: change);
    return (response.data as Map).cast<String, dynamic>();
  }

  /// Turns a note into a task of mine; the note keeps a link to it.
  Future<String?> noteToTask(String id) async {
    final response =
        await _dio.post('/notes/$id/task', data: const <String, dynamic>{});
    final data = response.data;
    return data is Map ? data['taskId'] as String? : null;
  }

  Future<void> deleteNote(String id) async {
    await _dio.delete('/notes/$id');
  }

  /// My goals for one day (yyyy-mm-dd) (backend operations.controller.ts daily-goals): [{id, title, date, completed}].
  Future<List<Map<String, dynamic>>> getDailyGoals(String date) async {
    final response =
        await _dio.get('/daily-goals', queryParameters: {'date': date});
    return _lines(response.data);
  }

  Future<Map<String, dynamic>> createDailyGoal(
      String title, String date) async {
    final response =
        await _dio.post('/daily-goals', data: {'title': title, 'date': date});
    return (response.data as Map).cast<String, dynamic>();
  }

  Future<void> setDailyGoalDone(String id, bool completed) async {
    await _dio.patch('/daily-goals/$id', data: {'completed': completed});
  }

  /// A task's checklist lines, in order (backend operations/project-plan.controller.ts).
  Future<List<Map<String, dynamic>>> getChecklist(String taskId) async {
    final response = await _dio.get('/tasks/$taskId/checklist');
    return _lines(response.data);
  }

  Future<List<Map<String, dynamic>>> addChecklistLine(
      String taskId, String text) async {
    final response =
        await _dio.post('/tasks/$taskId/checklist', data: {'text': text});
    return _lines(response.data);
  }

  /// Ticks or unticks a line; the server records who and when.
  Future<List<Map<String, dynamic>>> updateChecklistLine(
      String taskId, String lineId,
      {required bool done, Map<String, dynamic>? expected}) async {
    final response = await _dio.patch('/tasks/$taskId/checklist/$lineId',
        data: {'done': done}, options: ApiService._seen(expected));
    return _lines(response.data);
  }

  /// Sends the task's documents to be reviewed.
  Future<Map<String, dynamic>> submitDeliverables(String taskId) async {
    final response = await _dio.post('/tasks/$taskId/deliverables/submit');
    return (response.data as Map).cast<String, dynamic>();
  }

  /// My check-in for the week a day falls in, or null when none is written.
  Future<Map<String, dynamic>?> getMyCheckin(String week) async {
    final response =
        await _dio.get('/checkins/mine', queryParameters: {'week': week});
    final data = response.data;
    return data is Map ? data.cast<String, dynamic>() : null;
  }

  /// Writes or updates my week.
  Future<Map<String, dynamic>> saveMyCheckin(
      Map<String, dynamic> checkin) async {
    final response = await _dio.put('/checkins/mine', data: checkin);
    return (response.data as Map).cast<String, dynamic>();
  }

  /// The open usability questionnaire (SUS, measure K7), if any, and my
  /// answers to it: `{round: {id, title} | null, mine: {answers, score} | null}`.
  Future<Map<String, dynamic>> getCurrentSus() async {
    final response = await _dio.get('/sus/current');
    return (response.data as Map).cast<String, dynamic>();
  }

  /// My ten answers (1-5 each) to a round. Sent again, they replace the last,
  /// so a copy sent after a lost answer changes nothing.
  Future<Map<String, dynamic>> answerSus(
      String roundId, List<int> answers) async {
    final response = await _dio
        .put('/sus/rounds/$roundId/answers/mine', data: {'answers': answers});
    return (response.data as Map).cast<String, dynamic>();
  }

  /// Asks the organization's administrators to delete my account.
  Future<void> requestAccountDeletion() async {
    await _dio.post('/account/deletion-request');
  }
}
