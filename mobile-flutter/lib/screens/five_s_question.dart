import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../models/five_s_model.dart';
import '../utils/phase_one_strings.dart';

/// One question of a check, filling the screen (five_s_walk_screen.dart holds
/// the answers): how the area should look, the mark, a photograph and what is
/// missing. The way on stays at the bottom, under the thumb.
class FiveSQuestionView extends StatelessWidget {
  const FiveSQuestionView({
    super.key,
    required this.zone,
    required this.question,
    required this.number,
    required this.total,
    required this.answer,
    required this.note,
    required this.photoCount,
    required this.kept,
    required this.standard,
    required this.setup,
    required this.onAnswer,
    required this.onNote,
    required this.onPhoto,
    required this.onPrevious,
    required this.onNext,
  });

  final FiveSZone zone;
  final AuditQuestion question;
  final int number;
  final int total;
  final String? answer;
  final String? note;
  final int photoCount;

  /// Something has been answered, and stands on the phone (WalkDraft).
  final bool kept;
  final Future<Uint8List?> standard;

  /// What is chosen before the first question; empty after it.
  final List<Widget> setup;
  final ValueChanged<String> onAnswer;
  final ValueChanged<String> onNote;
  final VoidCallback onPhoto;
  final VoidCallback? onPrevious;
  final VoidCallback onNext;

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    final words = question.type == 'text';
    return Scaffold(
      appBar: AppBar(
        title: Text(zone.location),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(4),
          child: LinearProgressIndicator(
              value: number / total,
              semanticsLabel: strings.questionOf(number, total)),
        ),
      ),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        ...setup,
        Wrap(
            alignment: WrapAlignment.spaceBetween,
            spacing: 12,
            children: [
              Text(strings.questionOf(number, total),
                  style: theme.textTheme.titleSmall),
              if (kept)
                Row(mainAxisSize: MainAxisSize.min, children: [
                  Icon(Icons.check, size: 16, color: theme.colorScheme.primary),
                  const SizedBox(width: 4),
                  Text(strings.text('answerSaved')),
                ]),
            ]),
        const SizedBox(height: 8),
        Semantics(
            header: true,
            child: Text(question.text, style: theme.textTheme.titleLarge)),
        const SizedBox(height: 12),
        _StandardPhoto(photo: standard, strings: strings),
        if (words)
          TextFormField(
            key: Key('answer-${question.id}'),
            initialValue: answer,
            decoration: InputDecoration(labelText: strings.text('auditNote')),
            maxLines: null,
            onChanged: onAnswer,
          )
        else ...[
          _Marks(
              question: question,
              answer: answer,
              strings: strings,
              onAnswer: onAnswer),
          const SizedBox(height: 16),
          TextFormField(
            key: Key('note-${question.id}'),
            initialValue: note,
            decoration:
                InputDecoration(labelText: strings.text('whatIsMissing')),
            maxLength: 200,
            maxLines: null,
            onChanged: onNote,
          ),
        ],
        const SizedBox(height: 8),
        Wrap(spacing: 12, runSpacing: 8, children: [
          OutlinedButton.icon(
            key: Key('photo-${question.id}'),
            icon: const Icon(Icons.photo_camera_outlined),
            label: Text(photoCount > 0
                ? strings.photosTaken(photoCount)
                : strings.text('takePhoto')),
            onPressed: onPhoto,
          ),
          if (!words)
            ChoiceChip(
              key: Key('answer-${question.id}-na'),
              label: Text(strings.text('notApplicable')),
              selected: answer == notApplicable,
              onSelected: (_) => onAnswer(notApplicable),
            ),
        ]),
      ]),
      bottomNavigationBar: SafeArea(
        minimum: const EdgeInsets.fromLTRB(16, 8, 16, 16),
        child: Row(children: [
          if (onPrevious != null) ...[
            Expanded(
              child: OutlinedButton(
                  key: const Key('question-previous'),
                  onPressed: onPrevious,
                  child: Text(strings.text('previous'))),
            ),
            const SizedBox(width: 12),
          ],
          Expanded(
            child: FilledButton(
                key: const Key('question-next'),
                onPressed: onNext,
                child:
                    Text(strings.text(number == total ? 'seeResult' : 'next'))),
          ),
        ]),
      ),
    );
  }
}

/// The marks a question can be given: nought to its best, or yes and no.
class _Marks extends StatelessWidget {
  const _Marks(
      {required this.question,
      required this.answer,
      required this.strings,
      required this.onAnswer});
  final AuditQuestion question;
  final String? answer;
  final PhaseOneStrings strings;
  final ValueChanged<String> onAnswer;

  Widget _mark(String value, String label) => ChoiceChip(
        key: Key('answer-${question.id}-$value'),
        label: Text(label),
        // No tick: it widens the chip and shoves the row along under the
        // thumb that is choosing. Narrow, so 0-5 stays on one row on a small
        // phone (360 dp); the tap target keeps its 48 dp
        // (accessibility_test.dart).
        showCheckmark: false,
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        labelPadding: const EdgeInsets.symmetric(horizontal: 2),
        selected: answer == value,
        onSelected: (_) => onAnswer(value),
      );

  @override
  Widget build(BuildContext context) {
    if (question.type == 'yes_no') {
      return Wrap(spacing: 8, children: [
        for (final value in const ['yes', 'no']) _mark(value, strings.text(value))
      ]);
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(strings.text('scoreAsk'),
          style: Theme.of(context).textTheme.titleMedium),
      const SizedBox(height: 8),
      Wrap(spacing: 2, runSpacing: 4, children: [
        for (var value = 0; value <= question.outOf; value++)
          _mark('$value', '$value')
      ]),
      const SizedBox(height: 4),
      Text(
          '${strings.text('scoreNone')} · ${question.outOf} ${strings.text('scoreFull')}'),
    ]);
  }
}

/// What the area should look like, beside each question it is judged by
/// (Fabrico shows it there for this reason). Nothing without one.
class _StandardPhoto extends StatelessWidget {
  const _StandardPhoto({required this.photo, required this.strings});
  final Future<Uint8List?> photo;
  final PhaseOneStrings strings;

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Uint8List?>(
      future: photo,
      builder: (context, snapshot) {
        final bytes = snapshot.data;
        if (bytes == null || bytes.isEmpty) return const SizedBox.shrink();
        return Padding(
          key: const Key('standard-photo'),
          padding: const EdgeInsets.only(bottom: 16),
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: Image.memory(bytes,
                  height: 180,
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
    );
  }
}
