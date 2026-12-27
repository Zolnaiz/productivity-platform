import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../models/five_s_model.dart';
import '../models/work_log_model.dart' show localDay;
import '../providers/auth_provider.dart';
import '../providers/five_s_provider.dart';
import '../utils/phase_one_strings.dart';
import 'scan_label_screen.dart';
import 'gemba_screen.dart';
import '../services/outbox.dart';
import 'five_s_walk_screen.dart';
import '../widgets/may_write.dart';

export 'five_s_walk_screen.dart';

/// Reads a label and says which area it names, or null.
typedef LabelScanner = Future<({String planId, String zoneId})?> Function(
    BuildContext context);

Future<({String planId, String zoneId})?> scanWithCamera(
        BuildContext context) =>
    Navigator.of(context).push<({String planId, String zoneId})>(
        MaterialPageRoute(builder: (_) => const ScanLabelScreen()));

/// The areas on the organization's floor plans, each with how it scored last.
/// Tapping one walks its checklist; scanning its label opens it too.
class FiveSScreen extends StatefulWidget {
  const FiveSScreen(
      {super.key,
      this.scanLabel = scanWithCamera,
      this.scanRequests,
      this.zoneRequests});

  final LabelScanner scanLabel;

  /// Bumped from elsewhere (the Today tab's big button) to start a scan here.
  final ValueListenable<int>? scanRequests;

  /// An area to open, named by a label's link that opened the app.
  final ValueListenable<({String planId, String zoneId})?>? zoneRequests;
  @override
  State<FiveSScreen> createState() => _FiveSScreenState();
}

class _FiveSScreenState extends State<FiveSScreen> {
  @override
  void initState() {
    super.initState();
    widget.scanRequests?.addListener(_scan);
    widget.zoneRequests?.addListener(_openRequested);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _load();
      _openRequested();
    });
  }

  @override
  void dispose() {
    widget.scanRequests?.removeListener(_scan);
    widget.zoneRequests?.removeListener(_openRequested);
    super.dispose();
  }

  Future<void> _load() async {
    final fiveS = context.read<FiveSProvider>();
    await fiveS.load();
    if (mounted && fiveS.sessionExpired) {
      await context.read<AuthProvider>().expireSession();
    }
  }

  /// Opens the area a scanned label names. A label for an area this phone
  /// has not heard of yet - drawn on the plan since it loaded - is looked for
  /// again once before it is called unknown.
  Future<void> _scan() async {
    final label = await widget.scanLabel(context);
    if (label == null || !mounted) return;
    await _open(label);
  }

  void _openRequested() {
    final label = widget.zoneRequests?.value;
    if (label != null && mounted) _open(label);
  }

  /// Opens the area a label names, whether scanned here or followed as a link.
  Future<void> _open(({String planId, String zoneId}) label) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final fiveS = context.read<FiveSProvider>();
    final navigator = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);

    (FiveSPlan, FiveSZone)? find() {
      for (final plan in fiveS.plans) {
        if (plan.id != label.planId) continue;
        for (final zone in plan.zones) {
          if (zone.id == label.zoneId) return (plan, zone);
        }
      }
      return null;
    }

    var found = find();
    if (found == null) {
      await fiveS.load();
      found = find();
    }
    if (found == null) {
      messenger
          .showSnackBar(SnackBar(content: Text(strings.text('labelUnknown'))));
      return;
    }
    final (plan, zone) = found;
    navigator.push(MaterialPageRoute(
        builder: (_) => FiveSZoneScreen(plan: plan, zone: zone)));
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    return Scaffold(
      appBar: AppBar(title: Text(strings.text('fiveS')), actions: [
        // A walk on the floor, for those whose standard work it is.
        if (gembaRoles.contains(context.watch<AuthProvider>().user?.role))
          IconButton(
            key: const Key('open-gemba'),
            tooltip: strings.text('gembaWalk'),
            icon: const Icon(Icons.directions_walk),
            onPressed: () {
              final fiveS = context.read<FiveSProvider>();
              Outbox? outbox;
              try {
                outbox = context.read<Outbox>();
              } catch (_) {
                outbox = null;
              }
              Navigator.of(context).push(MaterialPageRoute(
                  builder: (_) => GembaWalkScreen(
                      api: fiveS.api,
                      outbox: outbox,
                      zones: [for (final plan in fiveS.plans) ...plan.zones])));
            },
          ),
      ]),
      // Where the thumb is: the person is standing at the label.
      floatingActionButton: FloatingActionButton.extended(
        key: const Key('scan-label'),
        // Each tab keeps its own button alive; a shared default tag breaks
        // the page transition when an area is opened.
        heroTag: 'scan-label',
        onPressed: _scan,
        icon: const Icon(Icons.qr_code_scanner),
        label: Text(strings.text('scanLabel')),
      ),
      body: Consumer<FiveSProvider>(builder: (context, fiveS, _) {
        if (fiveS.loading && fiveS.plans.isEmpty) {
          return const Center(child: CircularProgressIndicator());
        }
        if (fiveS.error != null && fiveS.plans.isEmpty) {
          return Center(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(strings.error(fiveS.error!)),
            const SizedBox(height: 12),
            FilledButton(onPressed: _load, child: Text(strings.text('retry'))),
          ]));
        }
        final withAreas = fiveS.plans.where((plan) => plan.zones.isNotEmpty);
        return RefreshIndicator(
          onRefresh: _load,
          child: ListView(children: [
            if (withAreas.isEmpty)
              Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(strings.text('fiveSEmpty'))),
            for (final plan in withAreas) ...[
              if (fiveS.plans.length > 1)
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
                  child: Text(plan.heading,
                      style: Theme.of(context).textTheme.titleSmall),
                ),
              for (final zone in plan.zones)
                ListTile(
                  key: Key('zone-${zone.id}'),
                  leading: _ScoreBadge(score: zone.lastAuditScore),
                  title: Text(zone.location),
                  subtitle: Text(zone.lastAuditAt == null
                      ? strings.text('neverChecked')
                      : strings.lastChecked(zone.lastAuditAt!)),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(
                      builder: (_) => FiveSZoneScreen(plan: plan, zone: zone))),
                ),
            ],
          ]),
        );
      }),
    );
  }
}

class _ScoreBadge extends StatelessWidget {
  const _ScoreBadge({this.score});
  final num? score;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    // A plate, like the label on the area itself: red below the standard.
    final (ground, ink) = score == null
        ? (colors.surfaceContainerHighest, colors.onSurfaceVariant)
        : score! >= passingScore
            ? (colors.primaryContainer, colors.onPrimaryContainer)
            : (colors.errorContainer, colors.onErrorContainer);
    return Container(
      constraints: const BoxConstraints(minWidth: 46, minHeight: 40),
      padding: const EdgeInsets.symmetric(horizontal: 6),
      decoration: BoxDecoration(
          color: ground, borderRadius: BorderRadius.circular(8)),
      child: Center(
        widthFactor: 1,
        heightFactor: 1,
        child: Text(score == null ? '–' : '${score!.round()}',
            style: Theme.of(context)
                .textTheme
                .titleMedium
                ?.copyWith(color: ink, fontWeight: FontWeight.w600)),
      ),
    );
  }
}

/// One area, as somebody standing in it needs it: how it last scored, what
/// is tagged there, and the three things they can do about it - tag
/// something, say it was cleaned, walk the checklist.
/// A photograph taken for the app: its bytes and a name. Null when the person
/// backed out of the camera.
typedef PhotoPicker = Future<({List<int> bytes, String name})?> Function();

/// The phone's camera, at a size that is enough to see a pallet by and small
/// enough to send from the floor.
Future<({List<int> bytes, String name})?> takePhoto() async {
  final photo = await ImagePicker()
      .pickImage(source: ImageSource.camera, maxWidth: 1600, imageQuality: 80);
  if (photo == null) return null;
  // The camera's own name reads "scaled_543dcb74-...jpg" in every list the
  // photograph appears in; the moment it was taken says something.
  final now = DateTime.now();
  String two(int value) => value.toString().padLeft(2, '0');
  final name = 'photo-${localDay(now)}-${two(now.hour)}${two(now.minute)}'
      '${two(now.second)}.jpg';
  return (bytes: await photo.readAsBytes(), name: name);
}

class FiveSZoneScreen extends StatefulWidget {
  const FiveSZoneScreen(
      {super.key, required this.plan, required this.zone, this.pickPhoto});
  final FiveSPlan plan;
  final FiveSZone zone;

  /// Where photographs come from; the camera unless a test says otherwise.
  final PhotoPicker? pickPhoto;

  @override
  State<FiveSZoneScreen> createState() => _FiveSZoneScreenState();
}

class _FiveSZoneScreenState extends State<FiveSZoneScreen> {
  final _title = TextEditingController();
  final _disposition = TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      context.read<FiveSProvider>().loadPhotoCounts(widget.zone.openRedTags);
    });
  }

  @override
  void dispose() {
    _title.dispose();
    _disposition.dispose();
    super.dispose();
  }

  /// A photograph of the tagged item as it was found - the "before" a 5S
  /// board shows beside the "after".
  Future<void> _photograph(FiveSRedTag redTag) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final fiveS = context.read<FiveSProvider>();
    final messenger = ScaffoldMessenger.of(context);
    final photo = await (widget.pickPhoto ?? takePhoto)();
    if (photo == null) return;
    final saved = await fiveS.addRedTagPhoto(redTag,
        bytes: photo.bytes, fileName: photo.name);
    messenger.showSnackBar(SnackBar(
        content: Text(saved
            ? strings.text(fiveS.photoKept ? 'keptNow' : 'photoSaved')
            : strings.error(fiveS.error ?? 'error.unknown'))));
  }

  Future<void> _tag(FiveSPlan plan, FiveSZone zone) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final title = _title.text.trim();
    if (title.isEmpty) return;
    final fiveS = context.read<FiveSProvider>();
    final messenger = ScaffoldMessenger.of(context);
    final saved = await fiveS.addRedTag(plan, zone,
        title: title, disposition: _disposition.text.trim());
    if (saved) {
      // The area may have been closed while the tag was on its way; its fields are gone then.
      if (mounted) {
        _title.clear();
        _disposition.clear();
      }
      messenger.showSnackBar(SnackBar(
          content:
              Text(strings.text(fiveS.lastKept ? 'keptNow' : 'redTagSaved'))));
    } else if (fiveS.error != null) {
      messenger
          .showSnackBar(SnackBar(content: Text(strings.error(fiveS.error!))));
    }
  }

  Future<void> _cleaned(FiveSPlan plan, FiveSZone zone) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final fiveS = context.read<FiveSProvider>();
    final messenger = ScaffoldMessenger.of(context);
    final done = await fiveS.markCleaned(plan, zone);
    if (done && fiveS.lastKept) {
      messenger.showSnackBar(SnackBar(content: Text(strings.text('keptNow'))));
    }
    if (!done && fiveS.error != null) {
      messenger
          .showSnackBar(SnackBar(content: Text(strings.error(fiveS.error!))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final fiveS = context.watch<FiveSProvider>();
    // The area as last read, so a tag or a clean shows as soon as it is saved.
    final (plan, zone) = fiveS.find(widget.plan.id, widget.zone.id) ??
        (widget.plan, widget.zone);
    // A viewer may look; everybody else on the floor may tag and clean.
    final canAct = mayWrite(context);
    final tags = zone.openRedTags;

    return Scaffold(
      appBar: AppBar(title: Text(zone.location)),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Row(children: [
          _ScoreBadge(score: zone.lastAuditScore),
          const SizedBox(width: 12),
          Expanded(
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(zone.lastAuditAt == null
                  ? strings.text('neverChecked')
                  : strings.lastChecked(zone.lastAuditAt!)),
              Text(zone.lastCleanedAt == null
                  ? strings.text('neverCleaned')
                  : strings.lastCleaned(zone.lastCleanedAt!)),
              // The room it is in, read per m² of its floor (P3-26); a zone in no room says nothing.
              if (zone.room != null)
                Text(
                    strings.roomLine(
                        zone.room!, plan.tagsPerHundred(zone.room!)),
                    key: const Key('zone-room')),
            ]),
          ),
        ]),
        const SizedBox(height: 16),
        if (canAct) ...[
          FilledButton.icon(
            key: const Key('zone-walk'),
            icon: const Icon(Icons.fact_check_outlined),
            label: Text(strings.text('walkChecklist')),
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(
                builder: (_) => FiveSWalkScreen(
                    plan: plan, zone: zone, pickPhoto: widget.pickPhoto))),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            key: const Key('zone-cleaned'),
            icon: const Icon(Icons.cleaning_services_outlined),
            label: Text(strings.text('cleanedToday')),
            onPressed: fiveS.saving ? null : () => _cleaned(plan, zone),
          ),
          const SizedBox(height: 16),
        ],
        Text(strings.redTagsHeading(tags.length),
            style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 4),
        if (tags.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Text(strings.text('noRedTags')),
          ),
        for (final redTag in tags)
          ListTile(
            key: Key('redtag-${redTag.id}'),
            contentPadding: EdgeInsets.zero,
            leading:
                Icon(Icons.label_important_outline, color: Theme.of(context).colorScheme.error),
            title: Text(redTag.title),
            subtitle:
                redTag.disposition.isEmpty ? null : Text(redTag.disposition),
            trailing: canAct
                ? IconButton(
                    key: Key('redtag-photo-${redTag.id}'),
                    tooltip: strings.text('takePhoto'),
                    onPressed: fiveS.saving ? null : () => _photograph(redTag),
                    icon: Badge(
                      isLabelVisible: (fiveS.photoCounts[redTag.id] ?? 0) > 0,
                      label: Text('${fiveS.photoCounts[redTag.id] ?? 0}'),
                      child: const Icon(Icons.photo_camera_outlined),
                    ),
                  )
                : null,
          ),
        if (canAct) ...[
          const SizedBox(height: 8),
          TextField(
            key: const Key('redtag-title'),
            controller: _title,
            decoration: InputDecoration(labelText: strings.text('redTagTitle')),
            textInputAction: TextInputAction.next,
          ),
          const SizedBox(height: 8),
          TextField(
            key: const Key('redtag-disposition'),
            controller: _disposition,
            decoration:
                InputDecoration(labelText: strings.text('redTagDisposition')),
          ),
          const SizedBox(height: 8),
          OutlinedButton(
            key: const Key('redtag-save'),
            onPressed: fiveS.saving ? null : () => _tag(plan, zone),
            child: Text(strings.text('addRedTag')),
          ),
        ],
      ]),
    );
  }
}
