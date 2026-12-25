part of 'api_service.dart';

/// The 5S floor plans and what is done in an area: audits, red tags,
/// photographs, cleaning, gemba walks and the idea box.
///
/// An extension in the same library as [ApiService], so it shares the
/// client, the token handling and the private helpers; callers use
/// `ApiService().method()` exactly as before.
extension ApiFiveS on ApiService {
  /// The organization's floor plans, each with its areas and audit layers.
  Future<List<Map<String, dynamic>>> getFiveSPlans() async {
    final response = await _dio.get('/five-s-layouts');
    return (response.data as List)
        .cast<Map>()
        .map((plan) => plan.cast<String, dynamic>())
        .toList();
  }

  /// The checklists an area can be walked against.
  Future<List<Map<String, dynamic>>> getAuditTemplates() async {
    final response = await _dio.get('/audit-templates');
    return (response.data as List)
        .cast<Map>()
        .map((item) => item.cast<String, dynamic>())
        .toList();
  }

  /// Tags something in an area as not belonging there. Its own route, so the
  /// person who finds the clutter can say so without editing the plan.
  Future<Map<String, dynamic>> addRedTag(
      String planId, String zoneId, Map<String, dynamic> redTag,
      {String? idempotencyKey}) async {
    final response = await _dio.post(
        '/five-s-layouts/$planId/zones/$zoneId/red-tags',
        data: redTag,
        options: ApiService._once(idempotencyKey));
    return (response.data as Map).cast<String, dynamic>();
  }

  /// The files attached to a record, such as a red tag's photographs.
  Future<List<Map<String, dynamic>>> getAttachments(
      String ownerType, String ownerId) async {
    final response = await _dio.get('/attachments',
        queryParameters: {'ownerType': ownerType, 'ownerId': ownerId});
    return (response.data as List)
        .cast<Map>()
        .map((item) => item.cast<String, dynamic>())
        .toList();
  }

  /// Attaches a photograph to a record. The server decides what the bytes
  /// are from the bytes, not from the name.
  Future<Map<String, dynamic>> uploadAttachment({
    required String ownerType,
    required String ownerId,
    required List<int> bytes,
    required String fileName,
    String kind = 'evidence',
    String? part,
    String? idempotencyKey,
  }) async {
    final form = FormData.fromMap({
      'file': MultipartFile.fromBytes(bytes, filename: fileName),
      'ownerType': ownerType,
      'ownerId': ownerId,
      'kind': kind,
      if (part != null) 'part': part,
    });
    final response = await _dio.post('/attachments',
        data: form, options: ApiService._once(idempotencyKey));
    return (response.data as Map).cast<String, dynamic>();
  }

  /// Records that an area was cleaned today; the server dates it.
  Future<Map<String, dynamic>> markZoneCleaned(String planId, String zoneId,
      {String? idempotencyKey}) async {
    final response = await _dio.post(
        '/five-s-layouts/$planId/zones/$zoneId/cleaned',
        options: ApiService._once(idempotencyKey));
    return (response.data as Map).cast<String, dynamic>();
  }

  /// A file's bytes - a photograph to show on the phone.
  Future<Uint8List> getAttachmentBytes(String id) async {
    final response = await _dio.get<List<int>>('/attachments/$id/file',
        options: Options(responseType: ResponseType.bytes));
    return Uint8List.fromList(response.data ?? const []);
  }

  /// Records a gemba walk; its follow-ups become tasks on the server.
  Future<Map<String, dynamic>> recordGembaWalk(Map<String, dynamic> walk,
      {String? idempotencyKey}) async {
    final response = await _dio.post('/gemba',
        data: walk, options: ApiService._once(idempotencyKey));
    return (response.data as Map).cast<String, dynamic>();
  }

  /// The organization's idea box, newest first.
  Future<List<Map<String, dynamic>>> getIdeas() async {
    final response = await _dio.get('/ideas');
    return (response.data as List)
        .cast<Map>()
        .map((item) => item.cast<String, dynamic>())
        .toList();
  }

  /// Puts an idea in the box.
  Future<Map<String, dynamic>> createIdea(Map<String, dynamic> idea,
      {String? idempotencyKey}) async {
    final response = await _dio.post('/ideas',
        data: idea, options: ApiService._once(idempotencyKey));
    return (response.data as Map).cast<String, dynamic>();
  }

  /// Whether an area is already being put right: `open`, and then by whom
  /// (`assignee`) and by when (`dueDate`).
  Future<Map<String, dynamic>> getOpenFix(String zoneId) async {
    final response =
        await _dio.get('/five-s-areas/${Uri.encodeComponent(zoneId)}/open-fix');
    return (response.data as Map).cast<String, dynamic>();
  }

  /// Records a walked checklist. The server moves the area's score and raises
  /// the follow-up work a failing walk calls for.
  Future<Map<String, dynamic>> createAuditRun(Map<String, dynamic> run,
      {String? idempotencyKey}) async {
    final response = await _dio.post('/audit-runs',
        data: run, options: ApiService._once(idempotencyKey));
    return (response.data as Map).cast<String, dynamic>();
  }
}
