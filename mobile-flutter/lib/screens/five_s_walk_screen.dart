/// Checking an area on the phone: one question a screen (FiveSWalkScreen,
/// five_s_question.dart) and then the result, where what fell short is
/// confirmed onto the work that puts it right (five_s_result.dart).
///
/// Split out of five_s_screen.dart, which opens it from an area and exports
/// it, so code that imports that file still finds it here.
library;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/five_s_model.dart';
import '../providers/auth_provider.dart';
import '../providers/five_s_provider.dart';
import '../services/walk_draft.dart';
import '../utils/phase_one_strings.dart';
import 'five_s_question.dart';
import 'five_s_result.dart';
import 'five_s_screen.dart' show PhotoPicker, takePhoto;

/// One area's checklist, answered where the area is. The answers, notes and
/// photographs are held here while the question and result views draw them;
/// nothing is sent until the result is confirmed.
class FiveSWalkScreen extends StatefulWidget {
  const FiveSWalkScreen(
      {super.key, required this.plan, required this.zone, this.pickPhoto});
  final FiveSPlan plan;
  final FiveSZone zone;
  final PhotoPicker? pickPhoto;

  @override
  State<FiveSWalkScreen> createState() => _FiveSWalkScreenState();
}

class _FiveSWalkScreenState extends State<FiveSWalkScreen> {
  final AuditAnswers _answers = {};
  final Map<String, String> _notes = {};
  final Map<String, List<({List<int> bytes, String name})>> _photos = {};
  late final Future<Uint8List?> _standard;
  late final WalkDraft _draft;
  List<AuditTier> _layers = [];
  AuditTier? _tier;
  String? _templateId;

  /// The question on screen; past the last one is the result.
  int _index = 0;

  /// Goes up when kept answers are put back, so the text fields are built
  /// again with them.
  int _restored = 0;

  @override
  void initState() {
    super.initState();
    final user = context.read<AuthProvider>().user;
    final fiveS = context.read<FiveSProvider>();
    _standard = fiveS.standardPhoto(widget.zone);
    _draft = WalkDraft(userId: user?.id, zoneId: widget.zone.id);
    _layers = tiersForRole(widget.plan.auditTiers, user?.role);
    _tier = tierForRole(widget.plan.auditTiers, user?.role);
    _templateId =
        _templateFor(_tier, fiveS.templates) ?? fiveS.templates.firstOrNull?.id;
    _restore();
  }

  /// The checklist a layer names, when the plan names one that is in use.
  String? _templateFor(AuditTier? tier, List<AuditTemplate> templates) {
    final wanted = tier?.templateId;
    return templates.any((template) => template.id == wanted) ? wanted : null;
  }

  /// Puts back what was answered of this checklist earlier today, at the
  /// first question still open.
  Future<void> _restore() async {
    final templateId = _templateId;
    if (templateId == null) return;
    final kept = await _draft.read(templateId);
    // Not over what has been answered while it was read.
    if (kept == null || !mounted || templateId != _templateId) return;
    if (_answers.isNotEmpty) return;
    final template = context
        .read<FiveSProvider>()
        .templates
        .firstWhere((item) => item.id == templateId);
    setState(() {
      _answers.addAll(kept.answers);
      _notes.addAll(kept.notes);
      final open = unansweredOf(template, _answers).firstOrNull;
      _index = open == null ? 0 : template.questions.indexOf(open);
      _restored++;
    });
  }

  void _useTemplate(String? templateId) {
    if (templateId == null || templateId == _templateId) return;
    _templateId = templateId;
    _answers.clear();
    _notes.clear();
    _photos.clear();
    _index = 0;
    _restore();
  }

  void _keep() => _draft.keep(_templateId!, _answers, _notes);

  Future<void> _photograph(AuditQuestion question) async {
    final photo = await (widget.pickPhoto ?? takePhoto)();
    if (photo == null || !mounted) return;
    setState(() => (_photos[question.id] ??= []).add(photo));
  }

  Future<void> _save(AuditTemplate template, bool ontoOpenFix) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final fiveS = context.read<FiveSProvider>();
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    final recorded = await fiveS.submit(
        zone: widget.zone,
        template: template,
        answers: _answers,
        tier: _tier,
        notes: _notes,
        photos: _photos,
        ontoOpenFix: ontoOpenFix);
    if (recorded == null) {
      messenger.showSnackBar(SnackBar(
          content: Text(strings.error(fiveS.error ?? 'error.unknown'))));
      return;
    }
    await _draft.clear(template.id);
    messenger.showSnackBar(SnackBar(
        content: Text(recorded.photosLost > 0
            ? strings.photosLost(recorded.photosLost)
            : fiveS.lastKept
                ? strings.text('keptNow')
                : strings.auditSaved(recorded.score))));
    navigator.pop();
  }

  /// Which layer's check this is and against which checklist, when there is a
  /// choice. Asked with the first question only.
  List<Widget> _setup(PhaseOneStrings strings, List<AuditTemplate> templates) =>
      [
        if (_layers.length > 1) ...[
          DropdownButtonFormField<int>(
            key: const Key('audit-layer'),
            initialValue: _tier?.tier,
            decoration: InputDecoration(labelText: strings.text('layer')),
            items: [
              for (final layer in _layers)
                DropdownMenuItem(value: layer.tier, child: Text(layer.name))
            ],
            onChanged: (value) => setState(() {
              _tier = _layers.firstWhere((layer) => layer.tier == value);
              _useTemplate(_templateFor(_tier, templates));
            }),
          ),
          const SizedBox(height: 12),
        ],
        if (templates.length > 1) ...[
          DropdownButtonFormField<String>(
            // Drawn again when the layer picks another checklist.
            key: ValueKey('audit-template-$_templateId'),
            initialValue: _templateId,
            isExpanded: true,
            decoration: InputDecoration(labelText: strings.text('checklist')),
            items: [
              for (final item in templates)
                DropdownMenuItem(value: item.id, child: Text(item.title))
            ],
            onChanged: (value) => setState(() => _useTemplate(value)),
          ),
          const SizedBox(height: 12),
        ],
      ];

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final templates = context.watch<FiveSProvider>().templates;
    final template = templates.where((t) => t.id == _templateId).firstOrNull;
    if (template == null || template.questions.isEmpty) {
      return Scaffold(
        appBar: AppBar(title: Text(widget.zone.location)),
        body: Padding(
            padding: const EdgeInsets.all(24),
            child: Text(strings.text('noChecklist'))),
      );
    }

    final questions = template.questions;
    if (_index >= questions.length) {
      // Back from the result is back to the questions, not out of the check.
      return PopScope(
        canPop: false,
        onPopInvokedWithResult: (popped, _) {
          if (!popped) setState(() => _index = questions.length - 1);
        },
        child: FiveSResultView(
          zone: widget.zone,
          template: template,
          answers: _answers,
          notes: _notes,
          photos: _photos,
          onQuestion: (question) =>
              setState(() => _index = questions.indexOf(question)),
          onConfirm: (ontoOpenFix) => _save(template, ontoOpenFix),
        ),
      );
    }

    final question = questions[_index];
    return FiveSQuestionView(
      key: ValueKey('question-${template.id}-${question.id}-$_restored'),
      zone: widget.zone,
      question: question,
      number: _index + 1,
      total: questions.length,
      answer: _answers[question.id],
      note: _notes[question.id],
      photoCount: _photos[question.id]?.length ?? 0,
      kept: _answers.isNotEmpty,
      standard: _standard,
      setup: _index == 0 ? _setup(strings, templates) : const [],
      onAnswer: (value) {
        setState(() => _answers[question.id] = value);
        _keep();
      },
      onNote: (value) {
        _notes[question.id] = value;
        _keep();
      },
      onPhoto: () => _photograph(question),
      onPrevious: _index == 0 ? null : () => setState(() => _index--),
      onNext: () => setState(() => _index++),
    );
  }
}
