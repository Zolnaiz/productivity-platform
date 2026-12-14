/// Walking an area's checklist on the phone (FiveSWalkScreen), one question
/// card at a time, and then photographing where the walk fell short
/// (FiveSShortfallScreen).
///
/// Split out of five_s_screen.dart, which opens these from an area and
/// exports them, so code that imports that file still finds them here.
library;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/five_s_model.dart';
import '../providers/auth_provider.dart';
import '../providers/five_s_provider.dart';
import '../utils/phase_one_strings.dart';
import 'five_s_screen.dart' show PhotoPicker, takePhoto;

/// The questions a recorded walk fell short on, each with a camera: of twelve
/// answers, the one a picture has to explain.
class FiveSShortfallScreen extends StatelessWidget {
  const FiveSShortfallScreen(
      {super.key,
      required this.runId,
      required this.zone,
      required this.shortfalls,
      this.pickPhoto});
  final String runId;
  final FiveSZone zone;
  final List<AuditQuestion> shortfalls;
  final PhotoPicker? pickPhoto;

  Future<void> _photograph(BuildContext context, AuditQuestion question) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final fiveS = context.read<FiveSProvider>();
    final messenger = ScaffoldMessenger.of(context);
    final photo = await (pickPhoto ?? takePhoto)();
    if (photo == null) return;
    final saved = await fiveS.addShortfallPhoto(runId, question,
        bytes: photo.bytes, fileName: photo.name);
    messenger.showSnackBar(SnackBar(
        content: Text(saved
            ? strings.text(fiveS.photoKept ? 'keptNow' : 'photoSaved')
            : strings.error(fiveS.error ?? 'error.unknown'))));
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final fiveS = context.watch<FiveSProvider>();
    return Scaffold(
      appBar: AppBar(title: Text(zone.location)),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Text(strings.text('shortfallPrompt')),
        const SizedBox(height: 8),
        for (final question in shortfalls)
          ListTile(
            key: Key('shortfall-${question.id}'),
            contentPadding: EdgeInsets.zero,
            title: Text(question.text),
            trailing: IconButton(
              key: Key('shortfall-photo-${question.id}'),
              tooltip: strings.text('takePhoto'),
              onPressed:
                  fiveS.saving ? null : () => _photograph(context, question),
              icon: Badge(
                isLabelVisible:
                    (fiveS.shortfallPhotoCounts[question.id] ?? 0) > 0,
                label: Text('${fiveS.shortfallPhotoCounts[question.id] ?? 0}'),
                child: const Icon(Icons.photo_camera_outlined),
              ),
            ),
          ),
        const SizedBox(height: 16),
        FilledButton(
          key: const Key('shortfall-done'),
          onPressed: () => Navigator.of(context).pop(),
          child: Text(strings.text('walkDone')),
        ),
      ]),
    );
  }
}

/// One area's checklist, answered where the area is.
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
  late final Future<Uint8List?> _standard;
  List<AuditTier> _layers = [];
  AuditTier? _tier;
  String? _templateId;

  @override
  void initState() {
    super.initState();
    final role = context.read<AuthProvider>().user?.role;
    _standard = context.read<FiveSProvider>().standardPhoto(widget.zone);
    _layers = tiersForRole(widget.plan.auditTiers, role);
    _tier = tierForRole(widget.plan.auditTiers, role);
    final templates = context.read<FiveSProvider>().templates;
    _templateId = _templateFor(_tier, templates) ??
        (templates.isEmpty ? null : templates.first.id);
  }

  /// The checklist a layer names, when the plan names one that is in use.
  String? _templateFor(AuditTier? tier, List<AuditTemplate> templates) {
    final wanted = tier?.templateId;
    return templates.any((template) => template.id == wanted) ? wanted : null;
  }

  Future<void> _save(AuditTemplate template) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final fiveS = context.read<FiveSProvider>();
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    final recorded = await fiveS.submit(
        zone: widget.zone, template: template, answers: _answers, tier: _tier);
    if (recorded != null) {
      messenger.showSnackBar(SnackBar(
          content: Text(fiveS.lastKept
              ? strings.text('keptNow')
              : strings.auditSaved(recorded.score))));
      final shortfalls = shortfallsOf(template, _answers);
      if (shortfalls.isEmpty || recorded.runId.isEmpty) {
        navigator.pop();
      } else {
        // Where it fell short, while the person is still standing there.
        fiveS.shortfallPhotoCounts.clear();
        navigator.pushReplacement(MaterialPageRoute(
            builder: (_) => FiveSShortfallScreen(
                runId: recorded.runId,
                zone: widget.zone,
                shortfalls: shortfalls,
                pickPhoto: widget.pickPhoto)));
      }
    } else if (fiveS.error != null) {
      messenger
          .showSnackBar(SnackBar(content: Text(strings.error(fiveS.error!))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final fiveS = context.watch<FiveSProvider>();
    final templates = fiveS.templates;
    final template = templates.where((t) => t.id == _templateId).firstOrNull;

    return Scaffold(
      appBar: AppBar(title: Text(widget.zone.location)),
      body: template == null
          ? Padding(
              padding: const EdgeInsets.all(24),
              child: Text(strings.text('noChecklist')))
          : ListView(padding: const EdgeInsets.all(16), children: [
              // What the area should look like, at the top of the checklist
              // it is judged by (Fabrico shows it there for this reason).
              FutureBuilder<Uint8List?>(
                future: _standard,
                builder: (context, snapshot) {
                  final bytes = snapshot.data;
                  if (bytes == null || bytes.isEmpty)
                    return const SizedBox.shrink();
                  return Padding(
                    key: const Key('standard-photo'),
                    padding: const EdgeInsets.only(bottom: 16),
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(12),
                            child: Image.memory(bytes,
                                height: 200,
                                width: double.infinity,
                                fit: BoxFit.cover,
                                semanticLabel: strings.text('standardPhoto')),
                          ),
                          const SizedBox(height: 4),
                          Text(strings.text('standardPhotoCaption'),
                              style: Theme.of(context).textTheme.bodySmall),
                        ]),
                  );
                },
              ),
              if (_layers.length > 1) ...[
                DropdownButtonFormField<int>(
                  key: const Key('audit-layer'),
                  initialValue: _tier?.tier,
                  decoration: InputDecoration(labelText: strings.text('layer')),
                  items: [
                    for (final layer in _layers)
                      DropdownMenuItem(
                          value: layer.tier, child: Text(layer.name))
                  ],
                  onChanged: (value) => setState(() {
                    _tier = _layers.firstWhere((layer) => layer.tier == value);
                    final named = _templateFor(_tier, templates);
                    if (named != null && named != _templateId) {
                      _templateId = named;
                      _answers.clear();
                    }
                  }),
                ),
                const SizedBox(height: 12),
              ],
              if (templates.length > 1) ...[
                DropdownButtonFormField<String>(
                  key: const Key('audit-template'),
                  initialValue: _templateId,
                  isExpanded: true,
                  decoration:
                      InputDecoration(labelText: strings.text('checklist')),
                  items: [
                    for (final item in templates)
                      DropdownMenuItem(value: item.id, child: Text(item.title))
                  ],
                  onChanged: (value) => setState(() {
                    _templateId = value;
                    _answers.clear();
                  }),
                ),
                const SizedBox(height: 12),
              ],
              for (final question in template.questions)
                _QuestionCard(
                  key: Key('question-${template.id}-${question.id}'),
                  question: question,
                  answer: _answers[question.id],
                  strings: strings,
                  onAnswer: (value) =>
                      setState(() => _answers[question.id] = value),
                ),
              const SizedBox(height: 8),
              Text(strings.scoreSoFar(scoreAnswers(template, _answers)),
                  key: const Key('audit-score'),
                  style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 12),
              FilledButton(
                key: const Key('audit-save'),
                onPressed: fiveS.saving ? null : () => _save(template),
                child: Text(strings.text('saveAudit')),
              ),
            ]),
    );
  }
}

class _QuestionCard extends StatelessWidget {
  const _QuestionCard(
      {super.key,
      required this.question,
      required this.answer,
      required this.strings,
      required this.onAnswer});

  final AuditQuestion question;
  final String? answer;
  final PhaseOneStrings strings;
  final ValueChanged<String> onAnswer;

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(question.text, style: Theme.of(context).textTheme.bodyLarge),
          const SizedBox(height: 8),
          switch (question.type) {
            'score' => Wrap(spacing: 2, runSpacing: 4, children: [
                for (var value = 0; value <= question.outOf; value++)
                  ChoiceChip(
                    key: Key('answer-${question.id}-$value'),
                    label: Text('$value'),
                    // No tick: it widens the chip and shoves the row along
                    // under the thumb that is choosing.
                    showCheckmark: false,
                    // Narrow chips so a 0-5 scale stays on one row on a small
                    // phone (360 dp). The tap target keeps its 48 dp (checked
                    // in accessibility_test.dart), so the gap between chips
                    // is mostly that padding.
                    padding: const EdgeInsets.symmetric(horizontal: 10),
                    labelPadding: const EdgeInsets.symmetric(horizontal: 2),
                    selected: answer == '$value',
                    onSelected: (_) => onAnswer('$value'),
                  ),
              ]),
            'yes_no' => Wrap(spacing: 8, children: [
                for (final value in const ['yes', 'no'])
                  ChoiceChip(
                    key: Key('answer-${question.id}-$value'),
                    label: Text(strings.text(value)),
                    selected: answer == value,
                    onSelected: (_) => onAnswer(value),
                  ),
              ]),
            _ => TextFormField(
                key: Key('answer-${question.id}'),
                initialValue: answer,
                decoration:
                    InputDecoration(hintText: strings.text('auditNote')),
                maxLines: null,
                onChanged: onAnswer,
              ),
          },
        ]),
      ),
    );
  }
}
