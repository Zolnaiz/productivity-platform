// All user-visible text of the mobile app (Mongolian and English) and the Mongolian Material/Cupertino
// localisation delegates.

import '../models/five_s_model.dart';
import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import '../models/work_log_model.dart' show localDay;

class MongolianMaterialDelegate
    extends LocalizationsDelegate<MaterialLocalizations> {
  const MongolianMaterialDelegate();
  @override
  bool isSupported(Locale locale) => locale.languageCode == 'mn';
  @override
  Future<MaterialLocalizations> load(Locale locale) =>
      GlobalMaterialLocalizations.delegate.load(const Locale('en'));
  @override
  bool shouldReload(MongolianMaterialDelegate old) => false;
}

class MongolianCupertinoDelegate
    extends LocalizationsDelegate<CupertinoLocalizations> {
  const MongolianCupertinoDelegate();
  @override
  bool isSupported(Locale locale) => locale.languageCode == 'mn';
  @override
  Future<CupertinoLocalizations> load(Locale locale) =>
      GlobalCupertinoLocalizations.delegate.load(const Locale('en'));
  @override
  bool shouldReload(MongolianCupertinoDelegate old) => false;
}

class PhaseOneStrings {
  const PhaseOneStrings(this.locale);
  final Locale locale;
  bool get mn => locale.languageCode == 'mn';

  String text(String key) => (mn ? _mn : _en)[key] ?? key;

  String error(Object error) {
    if (error is String && error.startsWith('error.')) {
      final translations = mn ? _mn : _en;
      return translations[error] ?? translations['error.unknown']!;
    }
    final code = _errorCode(error);
    final translations = mn ? _mn : _en;
    return translations['error.$code'] ?? translations['error.unknown']!;
  }

  String _errorCode(Object error) {
    try {
      final dynamic e = error;
      final data = e.response?.data;
      if (data is Map && data['errorCode'] is String)
        return data['errorCode'] as String;
      final status = e.response?.statusCode;
      if (status == 400 || status == 422) return 'VALIDATION_FAILED';
      if (status == 401) return 'AUTH_TOKEN_INVALID';
      if (status == 403) return 'ACCESS_DENIED';
      if (status == 404) return 'RESOURCE_NOT_FOUND';
      if (status == 500 || status == 502 || status == 503)
        return 'INTERNAL_ERROR';
      if (status == null) return 'offline';
    } catch (_) {
      return 'unknown';
    }
    return 'unknown';
  }

  String todayUnread(int count) =>
      mn ? 'Уншаагүй $count мэдэгдэл байна' : '$count unread messages';

  String todayAllTasks(int open) =>
      mn ? 'Бүх ажил ($open нээлттэй)' : 'All tasks ($open open)';

  /// After answering the questionnaire: what the ten answers come to.
  String susThanks(num score) {
    final shown =
        score == score.roundToDouble() ? score.toInt().toString() : '$score';
    return mn
        ? 'Баярлалаа. Таны хариулт 100-аас $shown оноо.'
        : 'Thank you. Your answers come to $shown out of 100.';
  }

  /// What a screen reader says for one of the five answers to a statement.
  String susChoice(int item, int value) =>
      mn ? 'S$item өгүүлбэрт $value' : '$value for statement S$item';

  String hoursValue(double hours) {
    final shown =
        hours == hours.roundToDouble() ? hours.toInt().toString() : '$hours';
    return mn ? '$shown цаг' : '$shown h';
  }

  String hoursToday(double hours) =>
      mn ? 'Өнөөдөр: ${hoursValue(hours)}' : 'Today: ${hoursValue(hours)}';

  /// When an area was last checked, as the day on the phone's calendar: a
  /// check at 07:00 in Ulaanbaatar is the day before in UTC.
  String lastChecked(String at) {
    final parsed = DateTime.tryParse(at);
    final day = parsed == null
        ? (at.length >= 10 ? at.substring(0, 10) : at)
        : at.length <= 10
            ? at
            : localDay(parsed.toLocal());
    return mn ? 'Сүүлд шалгасан: $day' : 'Last checked $day';
  }

  String lastCleaned(String day) {
    final shown = day.length >= 10 ? day.substring(0, 10) : day;
    return mn ? 'Сүүлд цэвэрлэсэн: $shown' : 'Last cleaned $shown';
  }

  String redTagsHeading(int count) =>
      mn ? 'Улаан шошго ($count)' : 'Red tags ($count)';

  String scoreSoFar(int score) => mn ? 'Оноо: $score%' : 'Score: $score%';

  String questionOf(int number, int total) =>
      mn ? 'Асуулт $number / $total' : 'Question $number of $total';

  String answeredOf(int answered, int total) =>
      mn ? '$answered / $total хариулсан' : '$answered of $total answered';

  /// A question left out is missing, not a nought: said until it is answered.
  String stillToAnswer(int count) => mn
      ? '$count асуулт дутуу. Хариулах'
      : '$count still to answer. Go to ${count == 1 ? 'it' : 'them'}';

  String standardMark(int score) =>
      mn ? 'Стандарт $score%' : 'Standard $score%';

  String scoreBefore(num score) =>
      mn ? 'Өмнөх нь ${score.round()}%' : 'Last time ${score.round()}%';

  String shortHeading(int count) =>
      mn ? 'Дутуу $count зүйл' : '$count fell short';

  String confirmFindings(int count) => mn
      ? 'Батлаад $count зүйлийг нэмэх'
      : 'Confirm and add $count finding${count == 1 ? '' : 's'}';

  String photosTaken(int count) =>
      mn ? 'Зураг авах ($count)' : 'Photograph it ($count)';

  String photosLost(int count) => mn
      ? 'Шалгалт бүртгэгдсэн, $count зураг хадгалагдсангүй.'
      : 'The check is recorded; $count photo${count == 1 ? ' was' : 's were'} not saved.';

  String gembaStep(int number) =>
      mn ? 'Дараагийн алхам $number' : 'Follow-up $number';

  String dueOn(String day) => mn ? 'Дуусах: $day' : 'Due $day';

  /// When something arrived, in the phone's own time: the hour today and
  /// yesterday, the date before that.
  String sentAt(DateTime at, DateTime now) {
    final local = at.toLocal();
    String two(int value) => value.toString().padLeft(2, '0');
    final day = DateTime(local.year, local.month, local.day);
    final today = DateTime(now.year, now.month, now.day);
    final time = '${two(local.hour)}:${two(local.minute)}';
    if (day == today) return mn ? 'Өнөөдөр $time' : 'Today $time';
    if (day == DateTime(now.year, now.month, now.day - 1)) {
      return mn ? 'Өчигдөр $time' : 'Yesterday $time';
    }
    return '${local.year}-${two(local.month)}-${two(local.day)}';
  }

  String weekOf(String monday) =>
      mn ? '$monday-нд эхэлсэн долоо хоног' : 'Week starting $monday';

  String auditSaved(int score) =>
      mn ? 'Шалгалт бүртгэгдлээ: $score%' : 'Check recorded: $score%';

  /// Said when a change could not leave the phone and was kept to send later.
  String keptOnPhone(int count) => mn
      ? 'Утсанд $count зүйл хадгалагдсан. Сүлжээ ормогц илгээнэ.'
      : '$count kept on this phone, sent when the network is back.';

  /// Said while a tab shows what it read earlier because the phone is offline.
  String readOffline(DateTime at, DateTime now) => mn
      ? 'Сүлжээгүй. ${sentAt(at, now)}-д уншсан мэдээллийг харуулж байна.'
      : 'Offline. Showing what was read ${sentAt(at, now).toLowerCase()}.';

  /// [conflicts] of the [count] were refused because somebody else changed the same thing first.
  /// The room an area stands in, its floor, and its open red tags per 100 m² (P3-26).
  String roomLine(ZoneRoom room, double? perHundred) {
    String number(num value) => value % 1 == 0 ? value.toInt().toString() : value.toStringAsFixed(1);
    final name = room.name.trim().isNotEmpty ? room.name.trim() : (mn ? 'Нэргүй өрөө' : 'Unnamed room');
    final area = '${number(room.areaSquareMetres)} ${mn ? 'м²' : 'm²'}';
    if (perHundred == null) return '$name · $area';
    return mn
        ? '$name · $area · 100 м² тутамд ${number(perHundred)} нээлттэй шошго'
        : '$name · $area · ${number(perHundred)} open red tags per 100 m²';
  }

  String keptRefused(int count, {int conflicts = 0}) {
    final base = mn
        ? 'Хадгалсан $count зүйлийг сервер хүлээж авсангүй.'
        : 'The server did not take $count kept change${count == 1 ? '' : 's'}.';
    if (conflicts == 0) return base;
    return mn
        ? '$base Үүнээс $conflicts нь энэ хооронд өөр хүн өөрчилсөн зүйл байсан - одоогийн байдлыг харна уу.'
        : '$base $conflicts of them had been changed by somebody else in the meantime - look at them as they are now.';
  }

  String taskTitle(
      {required String title,
      String? key,
      Map<String, dynamic> params = const {}}) {
    if (key == null) return title;
    final template = (mn ? _raisedMn : _raisedEn)[key];
    if (template == null) return title;
    return template.replaceAllMapped(RegExp(r'\{\{(\w+)\}\}'), (match) {
      final value = params[match[1]];
      return value == null ? match[0]! : value.toString();
    });
  }
}

const _raisedMn = {
  'raised.deletionRequested': 'Бүртгэл устгах хүсэлт ирлээ: {{name}}',
  'raised.ideaApproved': 'Таны санааг хэрэгжүүлэхээр шийдлээ: {{title}}',
  'raised.handedIn': 'Шалгуулахаар өгсөн ажил: {{title}}',
  'raised.deliverableSubmitted': 'Хянах баримт ирлээ: {{title}}',
  'raised.deliverableApproved': 'Таны баримт батлагдлаа: {{title}}',
  'raised.deliverableReturned': 'Таны баримтыг буцаалаа: {{title}}',
  'raised.stepReady': 'Өмнөх алхам дууслаа, эхэлж болно: {{title}}',
  'raised.taskComment': 'Шинэ сэтгэгдэл: {{title}}',
  'raised.checkinReminder': 'Долоо хоногийн тайлангаа бичээрэй: {{week}}',
  'raised.directiveSent': 'Шинэ чиглэл ирлээ: {{title}}',
  'raised.directiveAccepted': 'Чиглэлийг хүлээн авлаа: {{title}}',
  'raised.directiveDone': 'Чиглэл биеллээ: {{title}}',
  'raised.requestReceived': 'Шийдвэрлэх хүсэлт ирлээ: {{title}}',
  'raised.requestApproved': 'Таны хүсэлтийг баталлаа: {{title}}',
  'raised.requestReturned': 'Таны хүсэлтийг буцаалаа: {{title}}',
  'raised.requestReminder': 'Таны шийдвэрийг хүлээж байна: {{title}}',
  'raised.requestEscalated': 'Хүсэлт танд шилжлээ: {{title}}',
  'raised.reviewToRate': 'Үнэлэх гүйцэтгэлийн үнэлгээ ирлээ: {{title}}',
  'raised.reviewApproved': 'Таны гүйцэтгэлийн үнэлгээ бэлэн боллоо: {{title}}',
  'raised.reviewDisputed': 'Гүйцэтгэлийн үнэлгээнд гомдол гаргалаа: {{title}}',
  'raised.pinDue': 'Сануулга: {{title}}',
  'raised.certificateExpiring': 'Гэрчилгээний хугацаа {{date}}-нд дуусна: {{title}} ({{name}})',
  'raised.monthReport': '{{month}}-ын тайлан: хугацаандаа {{onTime}}%, хоцорсон {{late}}, 5S {{audit}}, тайлан бичсэн {{checkins}}%',
  'raised.ideaDeclined': 'Таны санааг одоохондоо хэрэгжүүлэхгүй: {{title}}',
  'raised.ideaDone': 'Таны санаа хэрэгжлээ: {{title}}',
  'raised.tierAuditDue': '{{layer}}-ын 5S аудитын хугацаа болсон: {{place}}',
  'raised.redTagDecision':
      'Улаан шошготой зүйлд шийдвэр гаргах хугацаа болсон: {{item}}',
  'raised.auditFollowUp': '5S залруулах ажил: {{place}}',
  'raised.dailyDigest':
      'Өнөөдөр: {{dueToday}} ажлын хугацаа дуусна, {{overdue}} хоцорсон',
  'raised.teamDigest':
      'Багийн өнөөдөр: {{late}} хоцорсон, {{unassigned}} хариуцагчгүй',
  'raised.dueOn': '{{date}}-нд дуусна',
  'raised.dailyDigestBody':
      'Хоцорсон:\n{{overdue}}\nӨнөөдөр дуусах:\n{{dueToday}}',
  'raised.teamDigestBody': 'Хариуцагчгүй:\n{{unassigned}}\nХоцорсон:\n{{late}}',
  'raised.tierAuditDueBody.daily':
      'Түвшин: {{tier}} ({{layer}})\nДавтамж: өдөр бүр\nЭнэ түвшинд сүүлд шалгасан: {{lastChecked}}\nДуусах: {{due}}',
  'raised.tierAuditDueBody.weekly':
      'Түвшин: {{tier}} ({{layer}})\nДавтамж: долоо хоног бүр\nЭнэ түвшинд сүүлд шалгасан: {{lastChecked}}\nДуусах: {{due}}',
  'raised.tierAuditDueBody.monthly':
      'Түвшин: {{tier}} ({{layer}})\nДавтамж: сар бүр\nЭнэ түвшинд сүүлд шалгасан: {{lastChecked}}\nДуусах: {{due}}',
  'raised.redTagDecisionBody':
      'Талбай: {{place}}\nШошголсон: {{heldSince}}\nЗүйлийг хаях эсвэл талбайд нь буцаахыг шийднэ үү.',
  'raised.auditFollowUpBody':
      '{{date}}-ны аудитын оноо {{score}}%.\nЭнэ талбайн стандарт {{standard}}%.\nТалбайг стандартад нь эргүүлж оруулна уу; дараагийн аудит үүнийг шалгана.',
};
const _raisedEn = {
  'raised.deletionRequested': 'Account deletion requested: {{name}}',
  'raised.ideaApproved': 'Your idea was taken up: {{title}}',
  'raised.handedIn': 'Work to check: {{title}}',
  'raised.deliverableSubmitted': 'Documents to review: {{title}}',
  'raised.deliverableApproved': 'Your documents were approved: {{title}}',
  'raised.deliverableReturned': 'Your documents were returned: {{title}}',
  'raised.stepReady': 'You can start: {{title}}',
  'raised.taskComment': 'New comment: {{title}}',
  'raised.checkinReminder': 'Write your weekly check-in: {{week}}',
  'raised.directiveSent': 'New directive: {{title}}',
  'raised.directiveAccepted': 'Directive accepted: {{title}}',
  'raised.directiveDone': 'Directive done: {{title}}',
  'raised.requestReceived': 'Request to decide: {{title}}',
  'raised.requestApproved': 'Your request was approved: {{title}}',
  'raised.requestReturned': 'Your request was returned: {{title}}',
  'raised.requestReminder': 'Still waiting for your decision: {{title}}',
  'raised.requestEscalated': 'A request moved to you: {{title}}',
  'raised.reviewToRate': 'A performance review to rate: {{title}}',
  'raised.reviewApproved': 'Your performance review is ready: {{title}}',
  'raised.reviewDisputed': 'A performance review was objected to: {{title}}',
  'raised.pinDue': 'Reminder: {{title}}',
  'raised.certificateExpiring': 'Certificate ends {{date}}: {{title}} ({{name}})',
  'raised.monthReport': 'Report for {{month}}: on time {{onTime}}%, late {{late}}, 5S {{audit}}, check-ins {{checkins}}%',
  'raised.ideaDeclined': 'Your idea was not taken up: {{title}}',
  'raised.ideaDone': 'Your idea is in place: {{title}}',
  'raised.tierAuditDue': '{{layer}} 5S audit due: {{place}}',
  'raised.redTagDecision': 'Red-tag decision due: {{item}}',
  'raised.auditFollowUp': '5S follow-up: {{place}}',
  'raised.dailyDigest': 'Today: {{dueToday}} due, {{overdue}} late',
  'raised.teamDigest':
      'Team today: {{late}} late, {{unassigned}} with nobody on it',
  'raised.dueOn': 'Due {{date}}',
  'raised.dailyDigestBody': 'Late:\n{{overdue}}\nDue today:\n{{dueToday}}',
  'raised.teamDigestBody': 'Nobody on it:\n{{unassigned}}\nLate:\n{{late}}',
  'raised.tierAuditDueBody.daily':
      'Layer: tier {{tier}} ({{layer}})\nFrequency: daily\nLast checked at this layer: {{lastChecked}}\nDue: {{due}}',
  'raised.tierAuditDueBody.weekly':
      'Layer: tier {{tier}} ({{layer}})\nFrequency: weekly\nLast checked at this layer: {{lastChecked}}\nDue: {{due}}',
  'raised.tierAuditDueBody.monthly':
      'Layer: tier {{tier}} ({{layer}})\nFrequency: monthly\nLast checked at this layer: {{lastChecked}}\nDue: {{due}}',
  'raised.redTagDecisionBody':
      'Area: {{place}}\nHeld since: {{heldSince}}\nDecide whether the item is disposed of or returned to the area.',
  'raised.auditFollowUpBody':
      'The audit on {{date}} scored {{score}}%.\nThe standard for this area is {{standard}}%.\nBring the area back to its standard; the next audit verifies it.',
};

const _en = {
  'tasks': 'My tasks',
  'today': 'Today',
  'inbox': 'Inbox',
  'markAllRead': 'Mark all read',
  'fiveS': '5S',
  'fiveSEmpty': 'No areas on the floor plan yet. They are drawn on the web.',
  'neverChecked': 'Not checked yet',
  'noChecklist': 'No 5S checklist is set up yet. Ask an admin to add one.',
  'layer': 'Audit layer',
  'checklist': 'Checklist',
  'yes': 'Yes',
  'no': 'No',
  'auditNote': 'What you found',
  'saveAudit': 'Record the check',
  'neverCleaned': 'No cleaning recorded yet',
  'walkChecklist': 'Walk the checklist',
  'cleanedToday': 'Cleaned today',
  'noRedTags': 'Nothing is tagged here.',
  'redTagTitle': 'What does not belong here',
  'redTagDisposition': 'What should happen to it (optional)',
  'addRedTag': 'Add a red tag',
  'redTagSaved': 'Red tag added.',
  'takePhoto': 'Photograph it',
  'photoSaved': 'Photograph added.',
  'scoreAsk': 'How well is this met?',
  'scoreNone': '0 not at all',
  'scoreFull': 'fully',
  'notApplicable': 'Does not apply',
  'whatIsMissing': 'What is missing?',
  'previous': 'Back',
  'next': 'Next',
  'seeResult': 'See the result',
  'answerSaved': 'Saved',
  'checkResult': 'Result of the check',
  'whoFixes': 'Who puts it right?',
  'ontoOpenFix': 'Added to the open fix',
  'ontoOpenFixOffline': 'If the area has one; otherwise a new task',
  'newFix': 'A new task is raised',
  'newFixAbout': 'To the area’s owner, due in 7 days',
  'nothingShort': 'Nothing fell short.',
  'inboxEmpty':
      'Nothing here yet. Work given to you and the morning reminder arrive here.',
  'whatDidYouDo': 'What did you do?',
  'summaryRequired': 'Say what you did.',
  'hours': 'Hours',
  'hoursInvalid': 'Enter the hours it took, up to 24.',
  'forTask': 'For which task',
  'forProject': 'For which project (optional)',
  'noProject': 'Not for a particular project',
  'taskProject': 'Task’s project',
  'workLinksUnavailable':
      'Some project or task choices could not be refreshed. Try again or record work without a link.',
  'noTask': 'Not for a particular task',
  'blockers': 'Anything in the way',
  'saveLog': 'Save',
  'logSaved': 'Saved.',
  'nothingLogged': 'Nothing written up for today yet.',
  'noTasks': 'No tasks assigned to you.',
  'retry': 'Try again',
  'sendNow': 'Send now',
  'markDone': 'Mark done',
  'reopen': 'Open again',
  'docs': 'Documents',
  'docs.title': 'Work documents',
  'docs.empty': 'No documents yet. Take a photo of the finished work.',
  'docs.photo': 'Take a photo',
  'docs.submit': 'Send for review',
  'docs.waiting':
      'Sent for review. The files cannot change until it is decided.',
  'docs.locked': 'Approved. The documents are locked.',
  'docs.returned': 'Returned for changes:',
  'docs.status.none': 'Not sent',
  'docs.status.submitted': 'Under review',
  'docs.status.approved': 'Approved',
  'docs.status.returned': 'Returned',
  'docs.keptOffline':
      '{{count}} photo(s) taken offline: sent when the phone is back online.',
  'docs.tooManyKept':
      'No connection, and the phone already holds 5 photos to send. Send those first.',
  'feeling.label': 'How did this week feel? (optional)',
  'feeling.1': 'Very hard',
  'feeling.2': 'Hard',
  'feeling.3': 'All right',
  'feeling.4': 'Good',
  'feeling.5': 'Very good',
  'feeling.share': 'Let my department manager see it',
  'feeling.hint':
      'Only you see it otherwise. It is never used to judge your work.',
  'requests.title': 'Requests to me',
  'requests.none': 'Nothing waiting for your decision.',
  'requests.stepRecommend': 'Step {step} of {of}: your recommendation passes it on',
  'requests.stepLast': 'Step {step} of {of}: the final decision',
  'requests.committee': 'Committee: {approve} of {needed} approvals needed ({of} members); your vote counts once',
  'requests.approve': 'Approve',
  'requests.return': 'Return',
  'requests.reason': 'Why? (at least 3 letters)',
  'requests.type.cross_unit_task': 'Work for your department',
  'requests.type.skill': 'Skill',
  'requests.type.over_limit': 'Work past the limit',
  'requests.type.job_grade': 'Job grade',
  'requests.type.promotion': 'Promotion',
  'workload.title': 'Team workload',
  'workload.hint':
      "Hours of open work this week against each person's own capacity; leave lowers it.",
  'workload.none': 'Nobody has work assigned yet.',
  'workload.level.free': 'Has room',
  'workload.level.busy': 'Busy',
  'workload.level.over': 'Over capacity',
  'workload.hours': '{hours} of {capacity} h ({percent}%)',
  'workload.open': '{count} open',
  'workload.late': '{count} late',
  'workload.moves': 'Suggested moves',
  'workload.moveLine':
      '{hours} h from {from} ({fromPercent}% after) to {to} ({toPercent}% after)',
  'workload.move': 'Give it to {name}',
  'workload.moveAsk': 'Give this task to {name}?',
  'certificates.title': 'Certificates',
  'certificates.valid': 'valid to {date}',
  'certificates.expiring': 'ends {date}',
  'certificates.expired': 'ended {date}',
  'certificates.permanent': 'no end date',
  'cv.title': 'My CV file',
  'cv.none': 'No CV file yet.',
  'cv.add': 'Add a CV file',
  'cv.replace': 'Replace the CV file',
  'cv.hint': 'PDF or Word. Only you and those who manage people can open it.',
  'cv.remove': 'Remove',
  'cv.open': 'Open',
  'cv.noApp': 'No app on this phone opens this file.',
  'cv.removeAsk': 'Remove your CV file? This cannot be undone.',
  'history.title': 'Where I have worked',
  'extras.title': 'Extra positions I hold',
  'push.open': 'Open',
  'history.none': 'No moves recorded yet.',
  'history.since': 'since {from}',
  'history.until': 'until {to}',
  'history.field.position': 'Position',
  'history.field.department': 'Department',
  'history.field.team': 'Team',
  'me.title': 'Monitoring and evaluation',
  'me.composite': 'Composite index',
  'me.compositeHint': 'Every indicator against its baseline (= 100), weighted.',
  'me.empty': 'No indicators yet. They are set up on the web.',
  'me.noPillar': 'Not in a pillar',
  'me.index': 'Index {value}',
  'me.latest': '{value} in {month}',
  'me.target': 'Target {value} by {month} · forecast {forecast}',
  'me.status.achieved': 'Achieved',
  'me.status.on_track': 'On track',
  'me.status.at_risk': 'At risk',
  'me.status.off_track': 'Off track',
  'me.status.no_target': 'No target',
  'me.status.no_data': 'No data',
  'me.outputs': 'Output in {month}',
  'me.outputsHint': 'Tap a department to type what it produced this month.',
  'me.noDepartments': 'No departments yet. They are added on the web.',
  'me.outputFor': '{name}, {month}',
  'me.perHour': '{value} per hour',
  'me.noOutput': 'Not typed yet',
  'me.tapToType': 'Tap to type {month}',
  'me.save': 'Save',
  'calendar.title': 'My calendar',
  'calendar.none': 'Nothing dated in the coming month.',
  'calendar.late': 'Late',
  'calendar.done': 'Done',
  'calendar.until': 'until {day}',
  'calendar.kind.task': 'Task',
  'calendar.kind.directive': 'Directive',
  'calendar.kind.goal': 'Development goal',
  'calendar.kind.pin': 'Pinned note',
  'calendar.kind.leave': 'Leave',
  'notes.title': 'My notes',
  'notes.new': 'New note',
  'notes.none': 'No notes yet. Only you can see them.',
  'notes.titleLabel': 'Title',
  'notes.content': 'Note',
  'notes.save': 'Save',
  'notes.pin': 'Pin',
  'notes.unpin': 'Unpin',
  'notes.remind': 'Remind me on a day',
  'notes.remindOn': 'Reminder on {day}',
  'notes.toTask': 'Make it a task',
  'notes.madeTask': 'The note is now a task of yours.',
  'notes.isTask': 'Made into a task',
  'notes.delete': 'Delete',
  'notes.deleteAsk': 'Delete this note?',
  'editTask.edit': 'Edit',
  'editTask.title': 'Edit task',
  'editTask.save': 'Save changes',
  'newTask.title': 'New task',
  'newTask.what': 'What needs doing',
  'newTask.details': 'Details (optional)',
  'newTask.pickDue': 'Set a deadline',
  'newTask.for': 'For',
  'newTask.me': 'me',
  'newTask.save': 'Create task',
  'newTask.titleNeeded': 'Write what needs doing.',
  'projects.title': 'Projects',
  'projects.none': 'You are not in any project yet.',
  'projects.noPhase': 'No phase',
  'projects.progress': '{done} of {total} steps done',
  'projects.overdue': '{count} overdue',
  'projects.noSteps': 'No steps of yours in this project.',
  'projects.waiting': 'waiting for an earlier step',
  'huddle.title': 'Morning huddle',
  'huddle.yesterday': 'Finished yesterday',
  'huddle.today': 'Due today',
  'huddle.late': 'Late',
  'huddle.atRisk': 'Not started, due within 2 days',
  'huddle.nobody': 'Nobody on it',
  'huddle.ideas': 'Ideas waiting for a decision',
  'huddle.more': 'and {count} more',
  'myRequests.title': 'My requests',
  'myRequests.none': 'You have not asked for anything yet.',
  'myRequests.askSkill': 'Ask for a skill',
  'myRequests.skillName': 'Skill',
  'myRequests.level': 'Level',
  'myRequests.reason': 'Why (optional)',
  'myRequests.send': 'Send',
  'myRequests.cancel': 'Take back',
  'myRequests.status.submitted': 'Waiting',
  'myRequests.status.approved': 'Approved',
  'myRequests.status.returned': 'Returned',
  'myRequests.status.cancelled': 'Taken back',
  'theme.title': 'Appearance',
  'theme.light': 'Light',
  'theme.dark': 'Dark',
  'theme.system': 'As the phone is set',
  'shortcuts.title': 'Go to',
  'calendar.add': 'Add a task on this day',
  'calendar.dayEmpty': 'Nothing on this day.',
  'goals.title': "Today's goals",
  'goals.add': 'Add a goal for today',
  'goals.none': 'No goals for today yet.',
  'goals.progress': '{done} of {all} done',
  'org.title': 'Organisation',
  'org.search': 'Search people, positions, skills',
  'org.noneFound': 'Nobody matches that.',
  'org.status.calm': 'Calm',
  'org.status.busy': 'Busy',
  'org.status.strained': 'Strained',
  'org.people': '{count} people',
  'org.person': '{count} person',
  'org.over': '{count} over capacity',
  'org.late': '{count} with late work',
  'org.noDepartment': 'Not in a department',
  'org.projectTeams': 'Project teams',
  'org.empty': 'Nobody here yet.',
  'org.manager': 'Manager',
  'org.level': 'Level {level}',
  'org.age': '{age} years',
  'org.workload': 'This week',
  'org.hours': '{hours} of {capacity} hours',
  'org.skills': 'Skills',
  'org.projects': 'Projects',
  'leave.title': 'My leave',
  'leave.hint':
      'Days away lower your hours for the week, and your approvals go to a substitute.',
  'leave.none': 'No leave coming up.',
  'leave.from': 'From',
  'leave.to': 'To',
  'leave.kindLabel': 'Kind',
  'leave.note': 'Note (optional)',
  'leave.add': 'Record leave',
  'leave.remove': 'Remove',
  'leave.saved': 'Leave recorded.',
  'leave.kind.vacation': 'Vacation',
  'leave.kind.sick': 'Sick leave',
  'leave.kind.training': 'Training',
  'leave.kind.other': 'Other',
  'leave.kind.away': 'Away',
  'requests.type.credit_spend': 'Spending credits',
  'requests.type.org_change': 'Map draft',
  'emailChoices.title': 'E-mail notifications',
  'emailChoices.hint':
      'Everything always reaches your inbox in the app. Choose what also comes by e-mail.',
  'emailChoices.locked': 'Always: must reach you',
  'emailChoices.tasks': 'Work given to me',
  'emailChoices.reviews': 'My documents reviewed',
  'emailChoices.requests': 'Requests for my decision',
  'emailChoices.directives': 'Directives',
  'emailChoices.digests': 'Morning summary',
  'emailChoices.quality': '5S, audits and ideas',
  'emailChoices.other': 'Everything else',
  'checklist.title': 'Checklist',
  'checklist.empty': 'No lines yet.',
  'checklist.add': 'Add a line',
  'group.late': 'Late',
  'group.today': 'Due today',
  'group.week': 'This week',
  'group.later': 'Later',
  'group.noDate': 'No date',
  'group.done': 'Done',
  'gembaWalk': 'Gemba walk',
  'gembaWhere': 'Where',
  'gembaNoZone': 'Not a 5S area',
  'gembaSaw': 'What I saw',
  'gembaSaid': 'What people said',
  'gembaNext': 'Follow-ups - each becomes a task',
  'gembaAddStep': 'Add a follow-up',
  'gembaSave': 'Record the walk',
  'gembaSaved': 'Walk recorded. Its follow-ups are on the task board.',
  'gembaEmpty': 'Write what you saw, or at least one follow-up.',
  'account': 'Account',
  'cancel': 'Cancel',
  'deleteAccount': 'Request account deletion',
  'deleteAccountExplain':
      'Your organization’s administrators will be asked to delete your account. Your work records belong to the organization and may be kept as its records say.',
  'deleteAccountSend': 'Send the request',
  'deleteAccountSent': 'Your request was sent to the administrators.',
  'myWeek': 'My week',
  'weekProgress': 'Done this week',
  'weekPlans': 'Next week',
  'weekProblems': 'In the way',
  'weekSave': 'Save my week',
  'weekSaved': 'Your week is saved.',
  'standardPhoto': 'The area as it should look',
  'standardPhotoCaption': 'As it should look - compare the area with this.',
  'ideas': 'Ideas',
  'ideaNew': 'New idea',
  'ideaTitle': 'The idea',
  'ideaDescription': 'What is wrong now, and what would be better',
  'ideaArea': 'Where',
  'ideaBenefit': 'What it would bring',
  'ideaSend': 'Send the idea',
  'ideaSent': 'Thank you. Your idea is in.',
  'ideaAddPhoto': 'Add a photo',
  'ideaTooShort': 'Say the idea in a few words.',
  'ideaYours': 'Yours',
  'ideasEmpty': 'No ideas yet. Put the first one in.',
  'ideaStatus.submitted': 'New',
  'ideaStatus.approved': 'Taken up',
  'ideaStatus.done': 'In place',
  'ideaStatus.declined': 'Not taken up',
  'ideaStatus.kept': 'On this phone',
  'scanLabel': 'Scan a label',
  'scanHint': 'Point the camera at the QR code on an area’s 5S label.',
  'notALabel': 'That code is not a 5S area label.',
  'labelUnknown':
      'This label names an area that is not on your organization’s plans.',
  'cameraUnavailable':
      'The camera could not be opened. Allow it in the phone’s settings.',
  'keptNow': 'No network. Kept on this phone to send later.',
  'susTitle': 'Usability questionnaire',
  'susReminder':
      'The usability questionnaire is open: ten statements, about two minutes.',
  'susAnswer': 'Answer',
  'susScaleHint':
      'For each statement, choose from 1 (strongly disagree) to 5 (strongly agree).',
  'susDisagree': 'Strongly disagree',
  'susAgree': 'Strongly agree',
  'susAnswerAll': 'Answer all ten statements to send.',
  'susSend': 'Send answers',
  'sus.s1': 'I think that I would like to use this system frequently.',
  'sus.s2': 'I found the system unnecessarily complex.',
  'sus.s3': 'I thought the system was easy to use.',
  'sus.s4':
      'I think that I would need the support of a technical person to be able to use this system.',
  'sus.s5':
      'I found the various functions in this system were well integrated.',
  'sus.s6': 'I thought there was too much inconsistency in this system.',
  'sus.s7':
      'I would imagine that most people would learn to use this system very quickly.',
  'sus.s8': 'I found the system very cumbersome to use.',
  'sus.s9': 'I felt very confident using the system.',
  'sus.s10':
      'I needed to learn a lot of things before I could get going with this system.',
  'signIn': 'Sign in',
  'appName': 'Бүтээмж',
  'signInHint': 'Sign in with your organization account',
  'server': 'Server',
  'serverChange': 'Change',
  'serverAddress': 'Your organization’s server',
  'serverAddressHint':
      'The address your organization gave you, e.g. work.example.com',
  'serverUse': 'Use',
  'serverUnreachable':
      'No Productivity Platform server answered at this address. Check it and the network, and try again.',
  'logout': 'Sign out',
  'todayTitle': 'Today',
  'todayScan': 'Check an area by QR',
  'todayLogged': 'Today’s work is logged',
  'todayNotLogged': 'Today’s work is not logged yet',
  'todayReminderHint': 'Write it before the end of your shift.',
  'todayWrite': 'Write',
  'todayAllRead': 'No unread messages',
  'todayDue': 'Due today and late',
  'todayNothingDue': 'Nothing due today.',
  'workLogTab': 'Log',
  'workLogTitle': 'Work log',
  'profile': 'My profile',
  'profileFirstName': 'First name',
  'profileLastName': 'Last name',
  'profilePhone': 'Phone',
  'profileLanguage': 'Language',
  'profileSave': 'Save',
  'profileSaved': 'Saved',
  'profilePassword': 'Change password',
  'appUpdateTitle': 'Update the app',
  'appUpdateRequired': 'This version no longer works with your server. Your records and anything waiting to be sent are kept.',
  'appUpdateAskAdmin': 'This version no longer works with your server. Ask your administrator for the new one. Your records and anything waiting to be sent are kept.',
  'appUpdateOffered': 'A new version of the app is ready.',
  'appUpdateButton': 'Update',
  'appUpdateLater': 'Later',
  'profileCurrentPassword': 'Current password',
  'profileNewPassword': 'New password',
  'profilePasswordChanged': 'Password changed',
  'profilePasswordShort': 'At least 8 characters',
  'profileOthers': 'Other devices',
  'profileOthersExplain':
      'If you lost a phone or stayed signed in on another computer, this signs you out everywhere else. You stay signed in here.',
  'profileOthersEnd': 'Sign out my other devices',
  'profileOthersDone': 'Signed out on all other devices',
  'email': 'Email',
  'password': 'Password',
  'forgot': 'Forgot password?',
  'remember': 'Remember me',
  'newAccount': "Don't have an account?",
  'signUp': 'Sign up',
  'loading': 'Loading…',
  'status': 'Status',
  'backlog': 'Backlog',
  'todo': 'To do',
  'in_progress': 'In progress',
  'review': 'In review',
  'done': 'Done',
  'error.AUTH_INVALID_CREDENTIALS': 'Email or password is incorrect.',
  'error.DELIVERABLE_LOCKED':
      'These documents are under review or approved and cannot be changed.',
  'error.DELIVERABLE_STATE':
      'That step does not apply to the documents now. Reload and try again.',
  'error.DELIVERABLE_NO_FILES':
      'Add at least one document before sending it for review.',
  'error.SELF_REVIEW': 'Nobody approves or returns their own work.',
  'error.REQUEST_STATE': 'This request has already been decided or taken back.',
  'error.NO_APPROVER':
      'Nobody in the organisation can decide this request right now.',
  'error.NOT_ENOUGH_CREDITS': 'There are not enough credits for this.',
  'error.LEAVE_OVERLAP':
      'This person is already on leave on some of these days.',
  'error.EDIT_CONFLICT':
      'Somebody else changed this in the meantime. Look at it as it is now and try again.',
  'error.ASSIGNMENT_OVER_LIMIT':
      'This person is past the organisation’s limit for open work.',
  'error.APPROVAL_REQUIRED':
      'In this project a step is finished by approving its documents. Send them for review.',
  'error.AUTH_ORGANIZATION_SUSPENDED':
      'Your organization’s access is suspended. Nothing has been deleted. Contact whoever runs the platform.',
  'error.AUTH_ACCOUNT_INACTIVE':
      'This account has been deactivated. Contact your workspace admin.',
  'error.AUTH_EMAIL_TAKEN':
      'This email is already registered. Sign in instead.',
  'error.AUTH_USER_NOT_FOUND': 'This account no longer exists.',
  'error.AUTH_SESSION_EXPIRED': 'Your session expired. Sign in again.',
  'error.AUTH_TOKEN_INVALID': 'Your session is no longer valid. Sign in again.',
  'error.AUTH_TOKEN_MISSING': 'Sign in to continue.',
  'error.ACCESS_DENIED': 'You do not have access to this.',
  'error.AUTH_ORGANIZATION_REQUIRED':
      'Your account is not linked to an organization. Contact your admin.',
  'error.AUTH_ORGANIZATION_TAKEN':
      'An organization with this name already exists. Choose another.',
  'error.INVITATION_INVALID':
      'This invitation link is not valid. Ask for a new one.',
  'error.INVITATION_EXPIRED': 'This invitation has expired. Ask for a new one.',
  'error.INVITATION_USED':
      'This invitation has already been used. Sign in instead.',
  'error.PASSWORD_RESET_INVALID':
      'This reset link is not valid or has expired. Request a new one.',
  'error.AUTH_CURRENT_PASSWORD_WRONG': 'The current password is incorrect.',
  'error.RESOURCE_NOT_FOUND': 'That record was not found.',
  'error.VALIDATION_FAILED': 'Check your details and try again.',
  'error.UNSUPPORTED_FILE_TYPE':
      'Only photographs and PDF files can be attached.',
  'error.FILE_TOO_LARGE': 'That file is too large. Attach one under 12 MB.',
  'error.METRICS_DISABLED': 'The metrics endpoint is switched off.',
  'error.INTERNAL_ERROR': 'Something went wrong on the server. Try again.',
  'error.offline':
      'Could not reach the server. Check your connection and try again.',
  'error.unknown': 'Something went wrong. Try again.',
  // UX review (task 7): empty screens that say what belongs on them and how it gets there.
  'empty.goals': 'No goals for today yet. Write your 1–3 main goals above and tick each one off when it is done.',
  'empty.myRequests': 'You have not asked for anything yet. To have a new skill confirmed, tap «Ask for a skill»; '
      'time off is asked for under My profile.',
  'empty.requests': 'Nothing waiting for your decision. When somebody sends you something to approve, '
      'such as time off or a skill, it arrives here.',
  'empty.projects': 'You are not in any project yet. A project shows here once a manager adds you to it.',
  'empty.calendar': 'Nothing dated in the coming month. Tasks with a deadline, time off and notes with a '
      'reminder show here.',
  'week.linkHint': 'Write up your week: what was done, what is next, what is in the way.',
};
const _mn = {
  'tasks': 'Миний ажлууд',
  'today': 'Өнөөдөр',
  'inbox': 'Мэдэгдэл',
  'markAllRead': 'Бүгдийг уншсан',
  'fiveS': '5S',
  'fiveSEmpty': 'Зураг төсөлд талбай алга байна. Талбайг вэб дээр зурна.',
  'neverChecked': 'Одоогоор шалгаагүй',
  'noChecklist': '5S шалгах хуудас тохируулаагүй байна. Админд хандана уу.',
  'layer': 'Аудитын түвшин',
  'checklist': 'Шалгах хуудас',
  'yes': 'Тийм',
  'no': 'Үгүй',
  'auditNote': 'Юу ажигласан бэ',
  'saveAudit': 'Шалгалтыг бүртгэх',
  'neverCleaned': 'Цэвэрлэгээ бүртгэгдээгүй',
  'walkChecklist': 'Шалгах хуудсаар шалгах',
  'cleanedToday': 'Өнөөдөр цэвэрлэсэн',
  'noRedTags': 'Энд улаан шошготой зүйл алга.',
  'redTagTitle': 'Энд байх ёсгүй зүйл',
  'redTagDisposition': 'Юу хийх вэ (заавал биш)',
  'addRedTag': 'Улаан шошго нэмэх',
  'redTagSaved': 'Улаан шошго нэмэгдлээ.',
  'takePhoto': 'Зураг авах',
  'photoSaved': 'Зураг нэмэгдлээ.',
  'scoreAsk': 'Хэр хангаж байна?',
  'scoreNone': '0 огт үгүй',
  'scoreFull': 'бүрэн',
  'notApplicable': 'Хамаарахгүй',
  'whatIsMissing': 'Юу дутуу байна?',
  'previous': 'Өмнөх',
  'next': 'Дараах',
  'seeResult': 'Дүнг харах',
  'answerSaved': 'Хадгалсан',
  'checkResult': 'Шалгалтын дүн',
  'whoFixes': 'Хэн, хэзээ засах вэ?',
  'ontoOpenFix': 'Нээлттэй засварт нэмэгдэнэ',
  'ontoOpenFixOffline': 'Талбайд нээлттэй засвар байвал. Байхгүй бол шинэ ажил үүснэ',
  'newFix': 'Шинэ ажил үүснэ',
  'newFixAbout': 'Талбайн эзэнд, 7 хоногийн хугацаатай',
  'nothingShort': 'Дутуу зүйл алга.',
  'inboxEmpty': 'Одоогоор алга. Танд оноосон ажил, өглөөний сануулга энд ирнэ.',
  'whatDidYouDo': 'Юу хийсэн бэ?',
  'summaryRequired': 'Юу хийснээ бичнэ үү.',
  'hours': 'Цаг',
  'hoursInvalid': 'Зарцуулсан цагаа 24 хүртэл оруулна уу.',
  'forTask': 'Аль ажилд',
  'forProject': 'Аль төсөлд (заавал биш)',
  'noProject': 'Тодорхой төсөлд хамаарахгүй',
  'taskProject': 'Ажлын төсөл',
  'workLinksUnavailable':
      'Төсөл эсвэл ажлын жагсаалтыг шинэчилж чадсангүй. Дахин оролдох эсвэл холбоосгүй бүртгэж болно.',
  'noTask': 'Тодорхой ажилд хамаарахгүй',
  'blockers': 'Саад болж буй зүйл',
  'saveLog': 'Хадгалах',
  'logSaved': 'Хадгаллаа.',
  'nothingLogged': 'Өнөөдрийн бүртгэл одоогоор алга.',
  'noTasks': 'Танд оноосон ажил алга.',
  'retry': 'Дахин оролдох',
  'sendNow': 'Одоо илгээх',
  'markDone': 'Дууссан болгох',
  'reopen': 'Дахин нээх',
  'docs': 'Баримт',
  'docs.title': 'Ажлын баримт',
  'docs.empty': 'Баримт алга. Хийсэн ажлынхаа зургийг авна уу.',
  'docs.photo': 'Зураг авах',
  'docs.submit': 'Хянуулахаар илгээх',
  'docs.waiting':
      'Хянуулахаар илгээсэн. Шийдэх хүртэл файлыг өөрчлөх боломжгүй.',
  'docs.locked': 'Батлагдсан. Баримт түгжигдсэн.',
  'docs.returned': 'Засуулахаар буцаасан:',
  'docs.status.none': 'Илгээгээгүй',
  'docs.status.submitted': 'Хянагдаж байна',
  'docs.status.approved': 'Батлагдсан',
  'docs.status.returned': 'Буцаагдсан',
  'docs.keptOffline':
      'Сүлжээгүй үед {{count}} зураг авсан: сүлжээ орж ирэхэд илгээгдэнэ.',
  'docs.tooManyKept':
      'Сүлжээ алга, утсанд илгээх 5 зураг хүлээж байна. Эхлээд тэднийг илгээнэ үү.',
  'feeling.label': 'Энэ долоо хоног ямар санагдав? (заавал биш)',
  'feeling.1': 'Маш хэцүү',
  'feeling.2': 'Хэцүү',
  'feeling.3': 'Дажгүй',
  'feeling.4': 'Сайн',
  'feeling.5': 'Маш сайн',
  'feeling.share': 'Хэлтсийн даргадаа харуулах',
  'feeling.hint':
      'Эс бөгөөс зөвхөн та харна. Ажлыг тань дүгнэхэд хэзээ ч ашиглахгүй.',
  'requests.title': 'Надад ирсэн хүсэлт',
  'requests.none': 'Таны шийдвэр хүлээж буй хүсэлт алга.',
  'requests.stepRecommend': '{of} шатны {step}-р шат: таны санал дараагийн шат руу дамжина',
  'requests.stepLast': '{of} шатны {step}-р шат: эцсийн шийдвэр',
  'requests.committee': 'Комисс: {needed} батлалт хэрэгтэйгээс {approve} ({of} гишүүн); таны санал нэг удаа тоологдоно',
  'requests.approve': 'Батлах',
  'requests.return': 'Буцаах',
  'requests.reason': 'Яагаад? (3-аас доошгүй үсэг)',
  'requests.type.cross_unit_task': 'Танай хэлтсийн ажил',
  'requests.type.skill': 'Ур чадвар',
  'requests.type.over_limit': 'Хязгаараас хэтэрсэн ажил',
  'requests.type.job_grade': 'Ажлын байрны зэрэглэл',
  'requests.type.promotion': 'Дэвших',
  'workload.title': 'Багийн ачаалал',
  'workload.hint':
      'Энэ долоо хоногийн нээлттэй ажлын цагийг хүн бүрийн өөрийн хүчин чадалтай харьцуулна; чөлөө үүнийг бууруулна.',
  'workload.none': 'Одоогоор хэнд ч ажил оноогоогүй байна.',
  'workload.level.free': 'Сул',
  'workload.level.busy': 'Ачаалалтай',
  'workload.level.over': 'Хэтэрсэн',
  'workload.hours': '{capacity} цагаас {hours} ({percent}%)',
  'workload.open': '{count} нээлттэй',
  'workload.late': '{count} хоцорсон',
  'workload.moves': 'Шилжүүлэх санал',
  'workload.moveLine':
      '{hours} цаг: {from} ({fromPercent}% болно) → {to} ({toPercent}% болно)',
  'workload.move': 'Өгөх: {name}',
  'workload.moveAsk': 'Энэ ажлыг шилжүүлэх үү? Авах хүн: {name}',
  'certificates.title': 'Гэрчилгээ',
  'certificates.valid': '{date} хүртэл хүчинтэй',
  'certificates.expiring': '{date}-нд дуусна',
  'certificates.expired': '{date}-нд дууссан',
  'certificates.permanent': 'хугацаагүй',
  'cv.title': 'Миний намтрын файл',
  'cv.none': 'Намтрын файл алга.',
  'cv.add': 'Намтрын файл нэмэх',
  'cv.replace': 'Намтрын файлыг солих',
  'cv.hint': 'PDF эсвэл Ворд. Зөвхөн та болон хүний нөөц хариуцсан хүн нээнэ.',
  'cv.remove': 'Устгах',
  'cv.open': 'Нээх',
  'cv.noApp': 'Энэ файлыг нээх програм утсанд алга.',
  'cv.removeAsk': 'Намтрын файлаа устгах уу? Буцаах боломжгүй.',
  'history.title': 'Ажилласан түүх',
  'extras.title': 'Миний нэмэлт албан тушаал',
  'push.open': 'Нээх',
  'history.none': 'Шилжилт бүртгэгдээгүй.',
  'history.since': '{from}-аас',
  'history.until': '{to} хүртэл',
  'history.field.position': 'Албан тушаал',
  'history.field.department': 'Хэлтэс',
  'history.field.team': 'Баг',
  'me.title': 'Хяналт-үнэлгээ',
  'me.composite': 'Нийлмэл индекс',
  'me.compositeHint': 'Шалгуур бүрийг суурь түвшинтэй нь (= 100) харьцуулж жинлэсэн.',
  'me.empty': 'Шалгуур үзүүлэлт алга. Вэбээс тохируулна.',
  'me.noPillar': 'Тулгуургүй',
  'me.index': 'Индекс {value}',
  'me.latest': '{month}: {value}',
  'me.target': 'Зорилт {month}: {value} · таамаг {forecast}',
  'me.status.achieved': 'Хүрсэн',
  'me.status.on_track': 'Хэвийн',
  'me.status.at_risk': 'Эрсдэлтэй',
  'me.status.off_track': 'Хоцорсон',
  'me.status.no_target': 'Зорилтгүй',
  'me.status.no_data': 'Мэдээлэлгүй',
  'me.outputs': '{month}-ийн бүтээгдэхүүн',
  'me.outputsHint': 'Хэлтэс дээр дарж энэ сард үйлдвэрлэснийг оруулна.',
  'me.noDepartments': 'Хэлтэс алга. Вэбээс нэмнэ.',
  'me.outputFor': '{name}, {month}',
  'me.perHour': 'Цагт {value}',
  'me.noOutput': 'Оруулаагүй',
  'me.tapToType': '{month}-ийн утгыг оруулахын тулд дарна уу',
  'me.save': 'Хадгалах',
  'calendar.title': 'Миний хуанли',
  'calendar.none': 'Ирэх сард огноотой зүйл алга.',
  'calendar.late': 'Хоцорсон',
  'calendar.done': 'Дууссан',
  'calendar.until': '{day} хүртэл',
  'calendar.kind.task': 'Ажил',
  'calendar.kind.directive': 'Чиглэл',
  'calendar.kind.goal': 'Хөгжлийн зорилт',
  'calendar.kind.pin': 'Пин',
  'calendar.kind.leave': 'Чөлөө',
  'notes.title': 'Миний тэмдэглэл',
  'notes.new': 'Шинэ тэмдэглэл',
  'notes.none': 'Тэмдэглэл алга. Зөвхөн та харна.',
  'notes.titleLabel': 'Гарчиг',
  'notes.content': 'Тэмдэглэл',
  'notes.save': 'Хадгалах',
  'notes.pin': 'Пин хийх',
  'notes.unpin': 'Пинийг авах',
  'notes.remind': 'Тодорхой өдөр сануулах',
  'notes.remindOn': 'Сануулах өдөр: {day}',
  'notes.toTask': 'Ажил болгох',
  'notes.madeTask': 'Тэмдэглэл таны ажил боллоо.',
  'notes.isTask': 'Ажил болгосон',
  'notes.delete': 'Устгах',
  'notes.deleteAsk': 'Энэ тэмдэглэлийг устгах уу?',
  'editTask.edit': 'Засах',
  'editTask.title': 'Ажил засах',
  'editTask.save': 'Хадгалах',
  'newTask.title': 'Шинэ ажил',
  'newTask.what': 'Юу хийх вэ',
  'newTask.details': 'Дэлгэрэнгүй (заавал биш)',
  'newTask.pickDue': 'Дуусах хугацаа сонгох',
  'newTask.for': 'Хэнд',
  'newTask.me': 'би',
  'newTask.save': 'Ажил үүсгэх',
  'newTask.titleNeeded': 'Юу хийхийг бичнэ үү.',
  'projects.title': 'Төслүүд',
  'projects.none': 'Та одоогоор ямар ч төсөлд ороогүй байна.',
  'projects.noPhase': 'Үе шатгүй',
  'projects.progress': '{total} алхмаас {done} нь дууссан',
  'projects.overdue': '{count} хоцорсон',
  'projects.noSteps': 'Энэ төсөлд танд оноосон алхам алга.',
  'projects.waiting': 'өмнөх алхмыг хүлээж байна',
  'huddle.title': 'Өглөөний хурал',
  'huddle.yesterday': 'Өчигдөр дууссан',
  'huddle.today': 'Өнөөдөр дуусах',
  'huddle.late': 'Хоцорсон',
  'huddle.atRisk': 'Эхлээгүй, 2 хоногт дуусах',
  'huddle.nobody': 'Хариуцагчгүй',
  'huddle.ideas': 'Шийдвэр хүлээж буй санаа',
  'huddle.more': 'бас {count}',
  'myRequests.title': 'Миний хүсэлт',
  'myRequests.none': 'Та одоогоор хүсэлт гаргаагүй байна.',
  'myRequests.askSkill': 'Ур чадвар хүсэх',
  'myRequests.skillName': 'Ур чадвар',
  'myRequests.level': 'Түвшин',
  'myRequests.reason': 'Шалтгаан (заавал биш)',
  'myRequests.send': 'Илгээх',
  'myRequests.cancel': 'Буцааж авах',
  'myRequests.status.submitted': 'Хүлээгдэж буй',
  'myRequests.status.approved': 'Батлагдсан',
  'myRequests.status.returned': 'Буцаагдсан',
  'myRequests.status.cancelled': 'Буцааж авсан',
  'theme.title': 'Харагдах байдал',
  'theme.light': 'Өдрийн горим',
  'theme.dark': 'Шөнийн горим',
  'theme.system': 'Утасны тохиргоогоор',
  'shortcuts.title': 'Шууд очих',
  'calendar.add': 'Энэ өдөрт ажил нэмэх',
  'calendar.dayEmpty': 'Энэ өдөр юу ч алга.',
  'goals.title': 'Өнөөдрийн зорилт',
  'goals.add': 'Өнөөдрийн зорилт нэмэх',
  'goals.none': 'Өнөөдөр зорилт алга.',
  'goals.progress': 'Дууссан: {done}/{all}',
  'org.title': 'Байгууллагын бүтэц',
  'org.search': 'Хүн, албан тушаал, ур чадвараар хайх',
  'org.noneFound': 'Тохирох хүн олдсонгүй.',
  'org.status.calm': 'Тайван',
  'org.status.busy': 'Ачаалалтай',
  'org.status.strained': 'Хэт ачаалалтай',
  'org.people': '{count} хүн',
  'org.person': '{count} хүн',
  'org.over': '{count} нь хүчин чадлаасаа хэтэрсэн',
  'org.late': '{count} нь хоцорсон ажилтай',
  'org.noDepartment': 'Хэлтэсгүй',
  'org.projectTeams': 'Төслийн багууд',
  'org.empty': 'Энд одоогоор хүн алга.',
  'org.manager': 'Удирдлага',
  'org.level': 'Түвшин {level}',
  'org.age': '{age} настай',
  'org.workload': 'Энэ долоо хоног',
  'org.hours': '{capacity} цагаас {hours}',
  'org.skills': 'Ур чадвар',
  'org.projects': 'Төслүүд',
  'leave.title': 'Миний чөлөө',
  'leave.hint':
      'Чөлөөтэй өдрүүд долоо хоногийн цагийг тань бууруулж, таны шийдвэрлэх хүсэлтүүд орлогчид шилжинэ.',
  'leave.none': 'Ойрын чөлөө алга.',
  'leave.from': 'Эхлэх',
  'leave.to': 'Дуусах',
  'leave.kindLabel': 'Төрөл',
  'leave.note': 'Тэмдэглэл (заавал биш)',
  'leave.add': 'Чөлөө бүртгэх',
  'leave.remove': 'Устгах',
  'leave.saved': 'Чөлөө бүртгэгдлээ.',
  'leave.kind.vacation': 'Ээлжийн амралт',
  'leave.kind.sick': 'Өвчний чөлөө',
  'leave.kind.training': 'Сургалт',
  'leave.kind.other': 'Бусад',
  'leave.kind.away': 'Эзгүй',
  'requests.type.credit_spend': 'Оноо зарцуулах',
  'requests.type.org_change': 'Бүтцийн ноорог',
  'emailChoices.title': 'И-мэйл мэдэгдэл',
  'emailChoices.hint':
      'Бүх мэдэгдэл апп доторх хайрцагт заавал ирнэ. Алийг нь и-мэйлээр ч авахаа сонгоно уу.',
  'emailChoices.locked': 'Заавал: танд хүрэх ёстой',
  'emailChoices.tasks': 'Надад өгсөн ажил',
  'emailChoices.reviews': 'Миний баримтын хяналт',
  'emailChoices.requests': 'Миний шийдвэр хүлээж буй хүсэлт',
  'emailChoices.directives': 'Удирдлагын чиглэл',
  'emailChoices.digests': 'Өглөөний тойм',
  'emailChoices.quality': '5S, аудит, санаа',
  'emailChoices.other': 'Бусад',
  'checklist.title': 'Шалгах жагсаалт',
  'checklist.empty': 'Мөр алга.',
  'checklist.add': 'Мөр нэмэх',
  'group.late': 'Хоцорсон',
  'group.today': 'Өнөөдөр дуусах',
  'group.week': 'Энэ долоо хоногт',
  'group.later': 'Дараа нь',
  'group.noDate': 'Хугацаагүй',
  'group.done': 'Дууссан',
  'gembaWalk': 'Gemba явалт',
  'gembaWhere': 'Хаана',
  'gembaNoZone': '5S талбай биш',
  'gembaSaw': 'Юу харсан',
  'gembaSaid': 'Хүмүүс юу хэлсэн',
  'gembaNext': 'Дараагийн алхам - тус бүр ажил болно',
  'gembaAddStep': 'Алхам нэмэх',
  'gembaSave': 'Явалтыг бүртгэх',
  'gembaSaved': 'Явалт бүртгэгдлээ. Дараагийн алхмууд ажлын самбарт орлоо.',
  'gembaEmpty': 'Юу харсанаа эсвэл дор хаяж нэг алхам бичнэ үү.',
  'account': 'Миний бүртгэл',
  'cancel': 'Болих',
  'deleteAccount': 'Бүртгэл устгах хүсэлт',
  'deleteAccountExplain':
      'Таны байгууллагын админуудаас таны бүртгэлийг устгахыг хүснэ. Ажлын бүртгэлүүд тань байгууллагын өмч тул байгууллагын журмын дагуу хадгалагдаж магадгүй.',
  'deleteAccountSend': 'Хүсэлт илгээх',
  'deleteAccountSent': 'Таны хүсэлт админуудад илгээгдлээ.',
  'myWeek': 'Миний долоо хоног',
  'weekProgress': 'Энэ долоо хоногт хийсэн',
  'weekPlans': 'Дараа долоо хоногт',
  'weekProblems': 'Саад болж буй',
  'weekSave': 'Долоо хоногоо хадгалах',
  'weekSaved': 'Таны долоо хоног хадгалагдлаа.',
  'standardPhoto': 'Талбай байх ёстой байдал',
  'standardPhotoCaption': 'Байх ёстой байдал - талбайг үүнтэй харьцуулна уу.',
  'ideas': 'Санаа',
  'ideaNew': 'Шинэ санаа',
  'ideaTitle': 'Санаа',
  'ideaDescription': 'Одоо юу буруу байна, юу илүү сайн болох вэ',
  'ideaArea': 'Хаана',
  'ideaBenefit': 'Ямар үр дүн гарах вэ',
  'ideaSend': 'Санаа илгээх',
  'ideaSent': 'Баярлалаа. Таны санаа ирлээ.',
  'ideaAddPhoto': 'Зураг нэмэх',
  'ideaTooShort': 'Санаагаа хэдэн үгээр бичнэ үү.',
  'ideaYours': 'Таных',
  'ideasEmpty': 'Одоогоор санаа алга. Эхнийхийг нь илгээгээрэй.',
  'ideaStatus.submitted': 'Шинэ',
  'ideaStatus.approved': 'Хэрэгжүүлж буй',
  'ideaStatus.done': 'Хэрэгжсэн',
  'ideaStatus.declined': 'Хэрэгжүүлэхгүй',
  'ideaStatus.kept': 'Утсанд',
  'scanLabel': 'Шошго уншуулах',
  'scanHint': 'Камераа талбайн 5S шошгон дээрх QR код руу чиглүүлнэ үү.',
  'notALabel': 'Энэ код 5S талбайн шошго биш байна.',
  'labelUnknown': 'Энэ шошгоны талбай танай байгууллагын зураг дээр алга.',
  'cameraUnavailable': 'Камер нээгдсэнгүй. Утасны тохиргооноос зөвшөөрнө үү.',
  'keptNow': 'Сүлжээ алга. Утсанд хадгаллаа, дараа нь илгээнэ.',
  'susTitle': 'Хэрэглэхэд хялбар байдлын асуулга',
  'susReminder':
      'Хэрэглэхэд хялбар байдлын асуулга нээлттэй байна: арван өгүүлбэр, 2 минут орчим.',
  'susAnswer': 'Хариулах',
  'susScaleHint':
      'Өгүүлбэр бүрт 1 (огт санал нийлэхгүй)-ээс 5 (бүрэн санал нийлнэ) хүртэл сонгоно уу.',
  'susDisagree': 'Огт санал нийлэхгүй',
  'susAgree': 'Бүрэн санал нийлнэ',
  'susAnswerAll': 'Илгээхийн тулд арван өгүүлбэрт бүгдэд нь хариулна уу.',
  'susSend': 'Хариулт илгээх',
  'sus.s1': 'Би энэ системийг байнга ашиглах хүсэлтэй байна гэж бодож байна.',
  'sus.s2': 'Систем шаардлагагүй төвөгтэй санагдсан.',
  'sus.s3': 'Системийг ашиглахад хялбар гэж бодсон.',
  'sus.s4':
      'Энэ системийг ашиглахын тулд техникийн хүний тусламж хэрэгтэй болно гэж бодож байна.',
  'sus.s5': 'Системийн янз бүрийн боломжууд хоорондоо сайн уялдсан санагдсан.',
  'sus.s6': 'Системд нэг мөр бус, зөрүүтэй зүйл хэт олон байна гэж бодсон.',
  'sus.s7': 'Ихэнх хүн энэ системийг маш хурдан сурна гэж бодож байна.',
  'sus.s8': 'Системийг ашиглахад их төвөгтэй, болхи санагдсан.',
  'sus.s9': 'Системийг ашиглахдаа өөртөө итгэлтэй байсан.',
  'sus.s10':
      'Энэ системийг ашиглаж эхлэхээс өмнө их зүйл сурах шаардлагатай байсан.',
  'signIn': 'Нэвтрэх',
  'appName': 'Бүтээмж',
  'signInHint': 'Байгууллагынхаа бүртгэлээр нэвтэрнэ үү',
  'server': 'Сервер',
  'serverChange': 'Солих',
  'serverAddress': 'Байгууллагын сервер',
  'serverAddressHint': 'Байгууллагаас өгсөн хаяг, жишээ нь work.example.com',
  'serverUse': 'Ашиглах',
  'serverUnreachable':
      'Энэ хаяг дээр платформын сервер хариу өгсөнгүй. Хаяг болон сүлжээгээ шалгаад дахин оролдоно уу.',
  'logout': 'Гарах',
  'todayTitle': 'Өнөөдөр',
  'todayScan': 'QR-аар 5S аудит хийх',
  'todayLogged': 'Өнөөдрийн ажил бүртгэгдсэн',
  'todayNotLogged': 'Өнөөдрийн ажлаа бүртгээгүй байна',
  'todayReminderHint': 'Ээлж дуусахаас өмнө бичээрэй.',
  'todayWrite': 'Бичих',
  'todayAllRead': 'Уншаагүй мэдэгдэл алга',
  'todayDue': 'Өнөөдөр болон хоцорсон ажил',
  'todayNothingDue': 'Өнөөдөр дуусгах ажил алга.',
  'workLogTab': 'Бүртгэл',
  'workLogTitle': 'Ажлын бүртгэл',
  'profile': 'Миний профайл',
  'profileFirstName': 'Нэр',
  'profileLastName': 'Овог',
  'profilePhone': 'Утас',
  'profileLanguage': 'Хэл',
  'profileSave': 'Хадгалах',
  'profileSaved': 'Хадгаллаа',
  'profilePassword': 'Нууц үг солих',
  'appUpdateTitle': 'Аппаа шинэчилнэ үү',
  'appUpdateRequired': 'Энэ хувилбар танай сервертэй ажиллахаа больсон. Таны бүртгэл болон илгээгдээгүй байгаа зүйл хадгалагдана.',
  'appUpdateAskAdmin': 'Энэ хувилбар танай сервертэй ажиллахаа больсон. Шинэ хувилбарыг админаасаа аваарай. Таны бүртгэл болон илгээгдээгүй байгаа зүйл хадгалагдана.',
  'appUpdateOffered': 'Аппын шинэ хувилбар гарсан байна.',
  'appUpdateButton': 'Шинэчлэх',
  'appUpdateLater': 'Дараа',
  'profileCurrentPassword': 'Одоогийн нууц үг',
  'profileNewPassword': 'Шинэ нууц үг',
  'profilePasswordChanged': 'Нууц үг солигдлоо',
  'profilePasswordShort': 'Дор хаяж 8 тэмдэгт',
  'profileOthers': 'Бусад төхөөрөмж',
  'profileOthersExplain':
      'Утсаа алдсан, эсвэл өөр компьютер дээр нэвтэрсэн хэвээр үлдээсэн бол бусад бүх төхөөрөмжөөс гаргана. Энэ утсан дээр нэвтэрсэн хэвээр үлдэнэ.',
  'profileOthersEnd': 'Бусад төхөөрөмжөөс гарах',
  'profileOthersDone': 'Бусад бүх төхөөрөмжөөс гарлаа',
  'email': 'И-мэйл',
  'password': 'Нууц үг',
  'forgot': 'Нууц үгээ мартсан уу?',
  'remember': 'Намайг сана',
  'newAccount': 'Бүртгэлгүй юу?',
  'signUp': 'Бүртгүүлэх',
  'loading': 'Уншиж байна…',
  'status': 'Төлөв',
  'backlog': 'Төлөвлөөгүй',
  'todo': 'Хийх',
  'in_progress': 'Хийгдэж байна',
  'review': 'Хянаж байна',
  'done': 'Дууссан',
  'error.AUTH_INVALID_CREDENTIALS': 'И-мэйл эсвэл нууц үг буруу байна.',
  'error.DELIVERABLE_LOCKED':
      'Баримт хянагдаж эсвэл батлагдсан тул өөрчлөх боломжгүй.',
  'error.DELIVERABLE_STATE':
      'Баримтын одоогийн төлөвт энэ алхам хамаарахгүй. Шинэчлээд дахин оролдоно уу.',
  'error.DELIVERABLE_NO_FILES':
      'Хянуулахаас өмнө дор хаяж нэг баримт нэмнэ үү.',
  'error.SELF_REVIEW': 'Өөрийн ажлыг өөрөө батлах, буцаах боломжгүй.',
  'error.REQUEST_STATE': 'Энэ хүсэлт аль хэдийн шийдэгдсэн эсвэл буцааж авсан.',
  'error.NO_APPROVER': 'Одоогоор энэ хүсэлтийг шийдэх хүн байгууллагад алга.',
  'error.NOT_ENOUGH_CREDITS': 'Үүнд хүрэлцэх оноо алга.',
  'error.LEAVE_OVERLAP':
      'Энэ хүн эдгээр өдрүүдийн заримд аль хэдийн чөлөөтэй байна.',
  'error.EDIT_CONFLICT':
      'Энэ хооронд өөр хүн үүнийг өөрчилсөн байна. Одоогийн байдлыг харж байгаад дахин оролдоно уу.',
  'error.ASSIGNMENT_OVER_LIMIT':
      'Энэ хүн байгууллагын тогтоосон ачааллын хязгаараас хэтэрсэн.',
  'error.APPROVAL_REQUIRED':
      'Энэ төсөлд алхам баримт нь батлагдсанаар дуусна. Баримтаа хянуулахаар илгээнэ үү.',
  'error.AUTH_ORGANIZATION_SUSPENDED':
      'Танай байгууллагын эрхийг түр хаасан байна. Өгөгдөл устаагүй. Платформын админтай холбогдоно уу.',
  'error.AUTH_ACCOUNT_INACTIVE':
      'Энэ бүртгэлийг идэвхгүй болгосон байна. Байгууллагынхаа админтай холбогдоно уу.',
  'error.AUTH_EMAIL_TAKEN':
      'Энэ и-мэйл бүртгэлтэй байна. Оронд нь нэвтэрнэ үү.',
  'error.AUTH_USER_NOT_FOUND': 'Энэ бүртгэл байхгүй болсон байна.',
  'error.AUTH_SESSION_EXPIRED':
      'Нэвтрэх хугацаа дууссан байна. Дахин нэвтэрнэ үү.',
  'error.AUTH_TOKEN_INVALID': 'Нэвтрэх эрх хүчингүй боллоо. Дахин нэвтэрнэ үү.',
  'error.AUTH_TOKEN_MISSING': 'Үргэлжлүүлэхийн тулд нэвтэрнэ үү.',
  'error.ACCESS_DENIED': 'Энэ үйлдлийг хийх эрхгүй байна.',
  'error.AUTH_ORGANIZATION_REQUIRED':
      'Таны бүртгэл байгууллагатай холбогдоогүй байна. Админтай холбогдоно уу.',
  'error.AUTH_ORGANIZATION_TAKEN':
      'Ийм нэртэй байгууллага бүртгэлтэй байна. Өөр нэр сонгоно уу.',
  'error.INVITATION_INVALID':
      'Энэ урилгын холбоос хүчингүй байна. Шинээр авна уу.',
  'error.INVITATION_EXPIRED':
      'Энэ урилгын хугацаа дууссан байна. Шинээр авна уу.',
  'error.INVITATION_USED':
      'Энэ урилгыг аль хэдийн ашигласан байна. Оронд нь нэвтэрнэ үү.',
  'error.PASSWORD_RESET_INVALID':
      'Сэргээх холбоос хүчингүй эсвэл хугацаа нь дууссан байна. Шинээр хүсэлт илгээнэ үү.',
  'error.AUTH_CURRENT_PASSWORD_WRONG': 'Одоогийн нууц үг буруу байна.',
  'error.RESOURCE_NOT_FOUND': 'Бичлэг олдсонгүй.',
  'error.VALIDATION_FAILED': 'Мэдээллээ шалгаад дахин оролдоно уу.',
  'error.UNSUPPORTED_FILE_TYPE':
      'Зөвхөн зураг болон PDF файл хавсаргах боломжтой.',
  'error.FILE_TOO_LARGE':
      'Файл хэт том байна. 12 MB-аас бага файл хавсаргана уу.',
  'error.METRICS_DISABLED': 'Хэмжүүрийн эндпойнт унтраалттай байна.',
  'error.INTERNAL_ERROR': 'Серверт алдаа гарлаа. Дахин оролдоно уу.',
  'error.offline': 'Сервертэй холбогдож чадсангүй. Сүлжээгээ шалгана уу.',
  'error.unknown': 'Алдаа гарлаа. Дахин оролдоно уу.',
  // UX review (task 7): empty screens that say what belongs on them and how it gets there.
  'empty.goals': 'Өнөөдөр зорилт алга. Өдрийн 1–3 гол зорилтоо дээр бичээд, биелсэн бүрийг тэмдэглээрэй.',
  'empty.myRequests': 'Та одоогоор хүсэлт гаргаагүй байна. Шинэ ур чадвараа батлуулах бол «Ур чадвар хүсэх»-ийг '
      'дарна уу; чөлөөг «Миний профайл»-аас хүснэ.',
  'empty.requests': 'Таны шийдвэр хүлээж буй хүсэлт алга. Хэн нэгэн танаас чөлөө, ур чадвар зэргийг '
      'батлуулахаар илгээхэд энд ирнэ.',
  'empty.projects': 'Та одоогоор ямар ч төсөлд ороогүй байна. Менежер таныг төсөлд нэмэхэд энд харагдана.',
  'empty.calendar': 'Ирэх сард огноотой зүйл алга. Хугацаатай ажил, чөлөө, сануулгатай тэмдэглэл энд '
      'харагдана.',
  'week.linkHint': 'Долоо хоногоо бичих: юу хийсэн, дараа юу хийх, юу саад болж байна.',
};
