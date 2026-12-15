part of 'api_service.dart';

/// People and their work: requests to decide, the organisation map, leave,
/// the calendar, workload, assignment history, CV file, positions and
/// certificates.
///
/// An extension in the same library as [ApiService], so it shares the
/// client, the token handling and the private helpers; callers use
/// `ApiService().method()` exactly as before.
extension ApiPeople on ApiService {
  /// My requests and those for me to decide (backend operations/approvals.controller.ts).
  Future<Map<String, dynamic>> getRequests() async {
    final response = await _dio.get('/requests');
    return (response.data as Map).cast<String, dynamic>();
  }

  /// Approves or returns a request; a return carries its reason.
  Future<void> decideRequest(String id,
      {required bool approve, String? note}) async {
    await _dio.post('/requests/$id/${approve ? 'approve' : 'return'}',
        data: {'note': note});
  }

  /// Asks for a skill level on my own profile; my department's manager decides (backend approvals.ts `skill`).
  Future<Map<String, dynamic>> askSkill({required String name, required int level, String? reason}) async {
    final response = await _dio.post('/requests', data: {
      'type': 'skill',
      'name': name,
      'level': level,
      if (reason != null && reason.isNotEmpty) 'reason': reason,
    });
    return (response.data as Map).cast<String, dynamic>();
  }

  /// Takes back a request of mine that nobody has decided yet.
  Future<void> cancelRequest(String id) async {
    await _dio.post('/requests/$id/cancel');
  }

  /// A project's plan: its phases, the steps I may see (a worker only their own) and the progress
  /// (backend project-plan.service.ts `plan`): `{project, today, phases, steps, progress}`.
  Future<Map<String, dynamic>> getProjectPlan(String projectId) async {
    final response = await _dio.get('/projects/$projectId/plan');
    return (response.data as Map).cast<String, dynamic>();
  }

  /// The organisation as branches → departments → teams → people, with every member's card as the viewer may
  /// see it (backend operations/org.service.ts `map`): `{today, showAge, tree, cards}`.
  Future<Map<String, dynamic>> getOrgMap() async {
    final response = await _dio.get('/org/map');
    return (response.data as Map).cast<String, dynamic>();
  }

  /// Leave from today for about two months (backend operations/leave.controller.ts): mine, or one person's
  /// when `userId` is given (the server allows that to whoever plans work).
  Future<List<Map<String, dynamic>>> getLeave(
      {String? userId, String? from}) async {
    final response = await _dio.get('/leave', queryParameters: {
      if (userId != null) 'userId': userId,
      if (from != null) 'from': from,
    });
    return _lines((response.data as Map)['entries']);
  }

  /// Records my leave: `{startsOn, endsOn, kind, note}`. Overlapping leave is refused (LEAVE_OVERLAP).
  Future<Map<String, dynamic>> createLeave(Map<String, dynamic> leave) async {
    final response = await _dio.post('/leave', data: leave);
    return (response.data as Map).cast<String, dynamic>();
  }

  Future<void> removeLeave(String id) async {
    await _dio.delete('/leave/$id');
  }

  /// Everything dated that is mine - tasks, directives, development goals, pins and leave - from today for about
  /// a month (backend operations/my-calendar.ts): [{id, kind, date, title, done, late, until?}], by day.
  Future<List<Map<String, dynamic>>> getMyCalendar() async {
    final response = await _dio.get('/calendar/mine');
    final data = response.data;
    return _lines(data is Map ? data['items'] : data);
  }

  /// Each person's load this week, for whoever gives out work (backend operations/workload.controller.ts):
  /// `{today, people: [{userId, open, inProgress, overdue, hours, percent, level, capacity}], policy}`.
  Future<Map<String, dynamic>> getWorkload() async {
    final response = await _dio.get('/workload');
    return (response.data as Map).cast<String, dynamic>();
  }

  /// Unstarted work that could move from somebody over capacity to somebody with room:
  /// [{taskId, title, fromUserId, toUserId, hours, fromPercent, toPercent}]. Moving one is [updateTask].
  Future<List<Map<String, dynamic>>> getWorkloadSuggestions() async {
    final response = await _dio.get('/workload/suggestions');
    return _lines((response.data as Map)['moves']);
  }

  /// Where a person has worked (backend operations/assignment-history.ts): `{periods: {position, department, team}}`,
  /// each a list of `{label, from, to, reason}`, newest first. One's own, or anybody's for people:update.
  Future<Map<String, dynamic>> getAssignmentHistory(String userId) async {
    final response = await _dio.get('/people/$userId/history');
    return (response.data as Map).cast<String, dynamic>();
  }

  /// My CV file (M4, backend operations/cv-file.service.ts): `{file: {id, fileName, mimeType, sizeBytes, createdAt}
  /// | null, canChange}`. Personal data: only I and those who manage people may see it.
  Future<Map<String, dynamic>> getMyCvFile() async {
    final me = await getCurrentUser();
    final id = '${(me['data'] is Map ? me['data'] as Map : me)['id']}';
    final response = await _dio.get('/people/$id/cv-file');
    return (response.data as Map).cast<String, dynamic>();
  }

  /// Adds my CV file (PDF or Word), replacing the one before; answers as [getMyCvFile]. The server decides what the
  /// bytes are from the bytes and refuses anything else (UNSUPPORTED_FILE_TYPE).
  Future<Map<String, dynamic>> uploadCvFile(
      List<int> bytes, String fileName) async {
    final form = FormData.fromMap(
        {'file': MultipartFile.fromBytes(bytes, filename: fileName)});
    final response = await _dio.post('/people/cv-file', data: form);
    return (response.data as Map).cast<String, dynamic>();
  }

  /// My extra positions, open first and then ended (GET /positions/extras?userId=me; backend positions.controller.ts).
  Future<List<Map<String, dynamic>>> getMyExtraPositions() async {
    final me = await getCurrentUser();
    final userId = '${(me['data'] is Map ? me['data'] as Map : me)['id']}';
    final response = await _dio
        .get('/positions/extras', queryParameters: {'userId': userId});
    return _lines(response.data);
  }

  /// My CV file's bytes, to open on the phone (GET /people/:me/cv-file/:id).
  Future<Uint8List> downloadMyCvFile(String id) async {
    final me = await getCurrentUser();
    final userId = '${(me['data'] is Map ? me['data'] as Map : me)['id']}';
    final response = await _dio.get<List<int>>('/people/$userId/cv-file/$id',
        options: Options(responseType: ResponseType.bytes));
    return Uint8List.fromList(response.data ?? const []);
  }

  /// Removes my CV file; answers as [getMyCvFile].
  Future<Map<String, dynamic>> removeCvFile(String id) async {
    final response = await _dio.delete('/people/cv-file/$id');
    return (response.data as Map).cast<String, dynamic>();
  }

  /// My certificates (M4), each `{name, issuer, expiresOn, status}` with status valid, expiring, expired or
  /// permanent: read from my own card among the people's cards (backend operations/people.service.ts).
  Future<List<Map<String, dynamic>>> getMyCertificates() async {
    final me = await getCurrentUser();
    final id = '${(me['data'] is Map ? me['data'] as Map : me)['id']}';
    final response = await _dio.get('/people/cards');
    final cards = (response.data as List)
        .whereType<Map>()
        .map((card) => card.cast<String, dynamic>());
    final mine = cards.where((card) => card['userId'] == id).toList();
    if (mine.isEmpty) return const [];
    return ((mine.first['certificates'] as List?) ?? const [])
        .whereType<Map>()
        .map((row) => row.cast<String, dynamic>())
        .toList();
  }
}
