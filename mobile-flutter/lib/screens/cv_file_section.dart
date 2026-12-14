// My CV as a file on the phone's profile screen (PLAN_V2 M4): its name, size and day, and adding, replacing or
// removing it. A CV is a document, so only PDF and Word files are offered (backend operations/cv-file.ts CV_MIME_TYPES);
// one file is kept, a new one replaces the old. The server keeps it private (cv-file.service.ts). Left out without a
// connection, like the other profile sections. Opening downloads it and hands one private copy to the phone's own app.

import 'dart:io';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';

import '../models/work_log_model.dart' show localDay;
import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';

/// A file chosen to send: its name and bytes, or null when nothing was chosen.
typedef CvPick = Future<({String name, List<int> bytes})?> Function();

/// The device's own file chooser, limited to the kinds of file a CV may be.
Future<({String name, List<int> bytes})?> pickCvFromDevice() async {
  final file = await FilePicker.pickFile(type: FileType.custom, allowedExtensions: const ['pdf', 'docx']);
  if (file == null) return null;
  return (name: file.name, bytes: await file.readAsBytes());
}

/// Shows a downloaded file in the phone's own app; true when one opened it.
typedef CvOpen = Future<bool> Function(String fileName, String mimeType, Uint8List bytes);

/// Writes the file into the app's own temporary folder - emptied first, so only the latest copy of this personal
/// file stays on the phone - and asks the phone to open it.
Future<bool> openCvOnDevice(String fileName, String mimeType, Uint8List bytes) async {
  final folder = Directory('${(await getTemporaryDirectory()).path}/cv');
  if (await folder.exists()) await folder.delete(recursive: true);
  await folder.create(recursive: true);
  // Only the name's last part, so a name cannot point outside the folder.
  final safeName = fileName.split(RegExp(r'[/\\]')).last;
  final file = File('${folder.path}/${safeName.isEmpty ? 'cv' : safeName}');
  await file.writeAsBytes(bytes, flush: true);
  final result = await OpenFilex.open(file.path, type: mimeType);
  return result.type == ResultType.done;
}

/// A size in bytes as people read it: KB under a megabyte, MB above.
String cvSize(num bytes) =>
    bytes < 1024 * 1024 ? '${(bytes / 1024).ceil()} KB' : '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';

class CvFileSection extends StatefulWidget {
  /// [pick] and [open] are the device's chooser and viewer; a test passes its own.
  const CvFileSection({super.key, required this.api, this.pick = pickCvFromDevice, this.open = openCvOnDevice});
  final ApiService api;
  final CvPick pick;
  final CvOpen open;

  @override
  State<CvFileSection> createState() => _CvFileSectionState();
}

class _CvFileSectionState extends State<CvFileSection> {
  /// The server's answer (`{file, canChange}`); null until read, and when it cannot be read.
  Map<String, dynamic>? _state;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final state = await widget.api.getMyCvFile();
      if (mounted) setState(() => _state = state);
    } catch (_) {
      // Left out when it cannot be read; the rest of the profile stands.
    }
  }

  /// Runs one change and shows what the server answers, or why it refused.
  Future<void> _change(Future<Map<String, dynamic>> Function() call) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      final state = await call();
      if (mounted) setState(() => _state = state);
    } catch (error) {
      messenger.showSnackBar(SnackBar(content: Text(strings.error(error))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _add() async {
    final picked = await widget.pick();
    if (picked == null || !mounted) return;
    await _change(() => widget.api.uploadCvFile(picked.bytes, picked.name));
  }

  /// Downloads the file and opens it; says so when the phone has no app for it or it cannot be read.
  Future<void> _open(Map<String, dynamic> file) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      final bytes = await widget.api.downloadMyCvFile('${file['id']}');
      final opened = await widget.open('${file['fileName']}', '${file['mimeType']}', bytes);
      if (!opened) messenger.showSnackBar(SnackBar(content: Text(strings.text('cv.noApp'))));
    } catch (error) {
      messenger.showSnackBar(SnackBar(content: Text(strings.error(error))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Removing cannot be undone, so it is asked first.
  Future<void> _remove(Map<String, dynamic> file) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final sure = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(strings.text('cv.removeAsk')),
        content: Text('${file['fileName']}'),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text(strings.text('cancel'))),
          FilledButton(
            key: const Key('cv-remove-confirm'),
            onPressed: () => Navigator.of(dialog).pop(true),
            child: Text(strings.text('cv.remove')),
          ),
        ],
      ),
    );
    if (sure != true || !mounted) return;
    await _change(() => widget.api.removeCvFile('${file['id']}'));
  }

  @override
  Widget build(BuildContext context) {
    final state = _state;
    if (state == null) return const SizedBox.shrink();
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    final file = state['file'] is Map ? (state['file'] as Map).cast<String, dynamic>() : null;
    final canChange = state['canChange'] == true;
    // The upload's day on the phone's calendar: the server stamps it in UTC,
    // which is still yesterday in Ulaanbaatar until 08:00.
    final createdAt = '${file?['createdAt'] ?? ''}';
    final uploaded = DateTime.tryParse(createdAt);
    final day = uploaded == null ? createdAt : localDay(uploaded);
    return Column(key: const Key('cv-file-section'), crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(strings.text('cv.title'), style: theme.textTheme.titleMedium),
      const SizedBox(height: 4),
      if (file == null)
        Text(strings.text('cv.none'), style: theme.textTheme.bodySmall)
      else
        Row(children: [
          const Icon(Icons.description_outlined, size: 20),
          const SizedBox(width: 8),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${file['fileName']}'),
              Text(
                '${cvSize(file['sizeBytes'] as num? ?? 0)} · $day',
                style: theme.textTheme.bodySmall,
              ),
            ]),
          ),
          IconButton(
            key: const Key('cv-open'),
            tooltip: strings.text('cv.open'),
            onPressed: _busy ? null : () => _open(file),
            icon: const Icon(Icons.open_in_new),
          ),
          if (canChange)
            IconButton(
              key: const Key('cv-remove'),
              tooltip: strings.text('cv.remove'),
              onPressed: _busy ? null : () => _remove(file),
              icon: const Icon(Icons.delete_outline),
            ),
        ]),
      if (canChange) ...[
        const SizedBox(height: 8),
        OutlinedButton.icon(
          key: const Key('cv-add'),
          onPressed: _busy ? null : _add,
          icon: const Icon(Icons.upload_file),
          label: Text(strings.text(file == null ? 'cv.add' : 'cv.replace')),
        ),
        Text(strings.text('cv.hint'), style: theme.textTheme.bodySmall),
      ],
    ]);
  }
}
