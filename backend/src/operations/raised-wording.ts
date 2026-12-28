import { interpolate, MailLanguage } from '../shared/mail/wording';

/**
 * What the server raises, in each language, for the messages that leave the
 * product.
 *
 * The same words the web and the phone use for these keys; a test holds the
 * three copies together, so an email never says something the inbox does not.
 */
export const RAISED_WORDING: Record<MailLanguage, Record<string, string>> = {
  en: {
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
    'raised.teamDigest': 'Team today: {{late}} late, {{unassigned}} with nobody on it',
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
  },
  mn: {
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
    'raised.redTagDecision': 'Улаан шошготой зүйлд шийдвэр гаргах хугацаа болсон: {{item}}',
    'raised.auditFollowUp': '5S залруулах ажил: {{place}}',
    'raised.dailyDigest': 'Өнөөдөр: {{dueToday}} ажлын хугацаа дуусна, {{overdue}} хоцорсон',
    'raised.teamDigest': 'Багийн өнөөдөр: {{late}} хоцорсон, {{unassigned}} хариуцагчгүй',
    'raised.dueOn': '{{date}}-нд дуусна',
    'raised.dailyDigestBody': 'Хоцорсон:\n{{overdue}}\nӨнөөдөр дуусах:\n{{dueToday}}',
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
  },
};

/**
 * A raised text in the given language, or the stored sentence when there is
 * no language, no key, or a key this server does not know.
 */
export const wordRaised = (
  key: string | undefined | null,
  params: Record<string, unknown> | undefined,
  language: MailLanguage | undefined,
  fallback: string,
) => {
  const template = key && language ? RAISED_WORDING[language][key] : undefined;

  return template ? interpolate(template, params) : fallback;
};
