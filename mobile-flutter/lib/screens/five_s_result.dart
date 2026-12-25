import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/five_s_model.dart';
import '../providers/five_s_provider.dart';
import '../utils/phase_one_strings.dart';

/// The end of a check (five_s_walk_screen.dart): the score against the
/// standard and the last one, what fell short, and which work it goes onto.
/// Confirming records the check; the server decides from the score whether
/// there is work to raise, and puts it onto the fix already open for the area
/// when there is one (backend operations/audit-records.ts). The screen says
/// which it will be.
class FiveSResultView extends StatefulWidget {
  const FiveSResultView({
    super.key,
    required this.zone,
    required this.template,
    required this.answers,
    required this.notes,
    required this.photos,
    required this.onQuestion,
    required this.onConfirm,
  });

  final FiveSZone zone;
  final AuditTemplate template;
  final AuditAnswers answers;
  final Map<String, String> notes;
  final Map<String, List<({List<int> bytes, String name})>> photos;

  /// Back to one question, from its line or from what is still unanswered.
  final ValueChanged<AuditQuestion> onQuestion;
  final VoidCallback onConfirm;

  @override
  State<FiveSResultView> createState() => _FiveSResultViewState();
}

class _FiveSResultViewState extends State<FiveSResultView> {
  late final Future<({bool open, String? assignee, String? dueDate})?> _fix;

  @override
  void initState() {
    super.initState();
    _fix = context.read<FiveSProvider>().openFix(widget.zone);
  }

  String _markOf(AuditQuestion question, PhaseOneStrings strings) =>
      question.type == 'score'
          ? '${widget.answers[question.id]} / ${question.outOf}'
          : strings.text('no');

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    final saving = context.watch<FiveSProvider>().saving;
    final open = unansweredOf(widget.template, widget.answers);
    final asked = widget.template.questions
        .where((question) => question.type != 'text')
        .length;
    final short = shortfallsOf(widget.template, widget.answers)
        .where((question) => !open.contains(question))
        .toList();
    final score = scoreAnswers(widget.template, widget.answers);
    final below = score < passingScore;

    return FutureBuilder(
      future: _fix,
      builder: (context, snapshot) {
        final fix = snapshot.data;
        final raises = open.isEmpty && below && short.isNotEmpty;
        return Scaffold(
          appBar: AppBar(title: Text(widget.zone.location)),
          body: ListView(padding: const EdgeInsets.all(16), children: [
            Text(
                '${strings.text('checkResult')}, ${strings.answeredOf(asked - open.length, asked)}'),
            const SizedBox(height: 12),
            if (open.isNotEmpty)
              // No score yet: half a check is not a low one.
              FilledButton.tonal(
                key: const Key('still-to-answer'),
                onPressed: () => widget.onQuestion(open.first),
                child: Text(strings.stillToAnswer(open.length)),
              )
            else
              Wrap(
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 16,
                  children: [
                    Text('$score%',
                        key: const Key('audit-score'),
                        style: theme.textTheme.displayMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: below ? theme.colorScheme.error : null)),
                    Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(strings.standardMark(passingScore)),
                          if (widget.zone.lastAuditScore != null)
                            Text(strings
                                .scoreBefore(widget.zone.lastAuditScore!)),
                        ]),
                  ]),
            const SizedBox(height: 20),
            if (short.isEmpty && open.isEmpty)
              Text(strings.text('nothingShort'))
            else if (short.isNotEmpty)
              Text(strings.shortHeading(short.length),
                  style: theme.textTheme.titleMedium),
            for (final question in short)
              ListTile(
                key: Key('shortfall-${question.id}'),
                contentPadding: EdgeInsets.zero,
                title: Text(question.text),
                subtitle: _aboutOf(question, strings),
                trailing: Text(_markOf(question, strings),
                    style: theme.textTheme.titleSmall),
                onTap: () => widget.onQuestion(question),
              ),
            if (raises && snapshot.connectionState == ConnectionState.done) ...[
              const SizedBox(height: 16),
              Text(strings.text('whoFixes'),
                  style: theme.textTheme.titleMedium),
              ListTile(
                key: const Key('fix-target'),
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.build_outlined),
                // Not read, as without signal: the server looks when it arrives.
                title: Text(strings.text(
                    fix == null || fix.open ? 'ontoOpenFix' : 'newFix')),
                subtitle: Text(fix == null
                    ? strings.text('ontoOpenFixOffline')
                    : !fix.open
                        ? strings.text('newFixAbout')
                        : [
                            fix.assignee ?? '',
                            if (fix.dueDate != null)
                              strings.dueOn(fix.dueDate!.split('T').first)
                          ].where((part) => part.isNotEmpty).join(', ')),
              ),
            ],
          ]),
          bottomNavigationBar: SafeArea(
            minimum: const EdgeInsets.fromLTRB(16, 8, 16, 16),
            child: FilledButton(
              key: const Key('audit-save'),
              onPressed: saving || open.isNotEmpty
                  ? null
                  : widget.onConfirm,
              child: Text(raises
                  ? strings.confirmFindings(short.length)
                  : strings.text('saveAudit')),
            ),
          ),
        );
      },
    );
  }

  /// What was missing, and how many photographs show it.
  Widget? _aboutOf(AuditQuestion question, PhaseOneStrings strings) {
    final note = widget.notes[question.id]?.trim() ?? '';
    final photos = widget.photos[question.id]?.length ?? 0;
    if (note.isEmpty && photos == 0) return null;
    return Text.rich(TextSpan(children: [
      if (note.isNotEmpty) TextSpan(text: note),
      if (photos > 0) ...[
        if (note.isNotEmpty) const TextSpan(text: '  '),
        const WidgetSpan(child: Icon(Icons.photo_camera_outlined, size: 16)),
        TextSpan(text: ' $photos'),
      ],
    ]));
  }
}
