// Monitoring and evaluation on the phone, for whoever runs others' work (reports:close on the server): the
// composite index, each pillar's indicators with where they stand (latest value, status, the forecast at the
// target month), and this month's output per department with a field to type it in - the one figure the
// productivity accounts (backend operations/productivity-accounts.ts) cannot count by themselves. An indicator
// nobody counts automatically (source manual) is typed here for this month too.
// Setting the framework up (pillars, indicators, targets) stays on the web.
//
// Data from GET /monitoring and GET /monitoring/productivity (backend operations/me.controller.ts). Needs a connection.

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../theme.dart';
import '../utils/phase_one_strings.dart';

/// A number as people read it: no decimals from 1000 up, one under 1000, two under 10; a dash when missing.
String meValue(Object? value, [String unit = '']) {
  if (value is! num || !value.isFinite) return '-';
  final digits = value.abs() >= 1000 ? 0 : value.abs() >= 10 ? 1 : 2;
  var text = value.toStringAsFixed(digits);
  if (text.contains('.')) text = text.replaceFirst(RegExp(r'\.?0+$'), '');
  // Thousands separated so a sum in tögrög reads at a glance.
  final parts = text.split('.');
  parts[0] = parts[0].replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');
  text = parts.join('.');
  return unit.isEmpty ? text : '$text $unit';
}

/// The colour a status reads in: green achieved or on track, amber at risk, red off track, grey otherwise.
Color statusColour(ColorScheme colors, String status) => switch (status) {
      'achieved' || 'on_track' => colors.good,
      'at_risk' => colors.watch,
      'off_track' => colors.bad,
      _ => colors.neutral,
    };

/// The latest month of a composite index that has a value, or null.
Map<String, dynamic>? latestPoint(List<dynamic>? points) {
  for (final point in (points ?? const []).reversed) {
    if (point is Map && point['value'] is num) return point.cast<String, dynamic>();
  }
  return null;
}

class MonitoringScreen extends StatefulWidget {
  const MonitoringScreen({super.key, required this.api});
  final ApiService api;

  @override
  State<MonitoringScreen> createState() => _MonitoringScreenState();
}

class _MonitoringScreenState extends State<MonitoringScreen> {
  Map<String, dynamic>? _framework;
  Map<String, dynamic>? _productivity;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  /// The framework is needed; the productivity accounts are not - without them the indicators still stand.
  Future<void> _load() async {
    try {
      final results = await Future.wait<Object?>([
        widget.api.getMonitoring(),
        widget.api.getProductivity().then<Object?>((data) => data).catchError((Object _) => null),
      ]);
      if (!mounted) return;
      setState(() {
        _framework = results[0] as Map<String, dynamic>;
        _productivity = results[1] as Map<String, dynamic>?;
        _error = null;
      });
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  /// Asks for one number, zero or more, under a title; null when cancelled. Used for an output and a typed value.
  Future<double?> _askNumber(String title, Object? current, String suffix) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final controller = TextEditingController(text: current is num ? '$current' : '');
    return showDialog<double>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(title),
        content: TextField(
          key: const Key('output-field'),
          controller: controller,
          autofocus: true,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(suffixText: suffix.isEmpty ? null : suffix),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialog).pop(), child: Text(strings.text('cancel'))),
          FilledButton(
            key: const Key('output-save'),
            onPressed: () {
              final parsed = double.tryParse(controller.text.replaceAll(',', '').trim());
              if (parsed != null && parsed >= 0) Navigator.of(dialog).pop(parsed);
            },
            child: Text(strings.text('me.save')),
          ),
        ],
      ),
    );
  }

  /// Saves, then reads everything again so the readings, forecasts and index follow; a refusal shows on top.
  Future<void> _saveThenReload(Future<void> Function() save) async {
    try {
      await save();
      await _load();
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  /// Asks for one department's output this month and saves it.
  Future<void> _typeOutput(Map<String, dynamic> department, String month, Object? current) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final title = strings.text('me.outputFor').replaceAll('{name}', '${department['name']}').replaceAll('{month}', month);
    final value = await _askNumber(title, current, '₮');
    if (value != null) await _saveThenReload(() => widget.api.saveDepartmentOutput('${department['id']}', month, value));
  }

  /// Asks for a typed indicator's value this month and saves it.
  Future<void> _typeValue(Map<String, dynamic> indicator, String month, Object? current) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final title = strings.text('me.outputFor').replaceAll('{name}', '${indicator['name']}').replaceAll('{month}', month);
    final value = await _askNumber(title, current, '${indicator['unit'] ?? ''}');
    if (value != null) await _saveThenReload(() => widget.api.saveIndicatorValue('${indicator['id']}', month, value));
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    final framework = _framework;
    final indicators = ((framework?['indicators'] as List?) ?? const []).whereType<Map>().map((row) => row.cast<String, dynamic>()).toList();
    final pillars = ((framework?['pillars'] as List?) ?? const []).whereType<Map>().map((row) => row.cast<String, dynamic>()).toList();
    final overall = latestPoint(framework?['composite'] as List?);

    return Scaffold(
      appBar: AppBar(title: Text(strings.text('me.title'))),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(strings.error(_error!), key: const Key('me-error'), style: TextStyle(color: theme.colorScheme.error)),
            ),
          if (framework == null && _error == null) const Center(child: CircularProgressIndicator()),
          if (framework != null) ...[
            Card(
              child: ListTile(
                key: const Key('me-composite'),
                title: Text(strings.text('me.composite')),
                subtitle: Text(strings.text('me.compositeHint')),
                trailing: Text(overall == null ? '-' : meValue(overall['value']), style: theme.textTheme.headlineSmall),
              ),
            ),
            if (indicators.isEmpty) Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: Text(strings.text('me.empty'))),
            for (final pillar in pillars) ...[
              _heading(pillar['name'] as String? ?? '', latestPoint(pillar['composite'] as List?), strings, theme),
              for (final indicator in indicators.where((row) => row['pillarId'] == pillar['id'])) _indicatorRow(indicator, strings, theme),
            ],
            if (indicators.any((row) => row['pillarId'] == null)) ...[
              _heading(strings.text('me.noPillar'), null, strings, theme),
              for (final indicator in indicators.where((row) => row['pillarId'] == null)) _indicatorRow(indicator, strings, theme),
            ],
          ],
          if (_productivity != null) ..._outputs(_productivity!, strings, theme),
        ]),
      ),
    );
  }

  Widget _heading(String name, Map<String, dynamic>? index, PhaseOneStrings strings, ThemeData theme) => Padding(
        padding: const EdgeInsets.only(top: 16, bottom: 4),
        child: Row(children: [
          Expanded(child: Text(name, style: theme.textTheme.titleMedium)),
          if (index != null) Text(strings.text('me.index').replaceAll('{value}', meValue(index['value']))),
        ]),
      );

  /// One indicator: its name, the latest value and when, the status, and the forecast at the target month. A typed
  /// one (source manual) opens a field for this month's value; a counted one only reads.
  Widget _indicatorRow(Map<String, dynamic> indicator, PhaseOneStrings strings, ThemeData theme) {
    final reading = (indicator['reading'] as Map?)?.cast<String, dynamic>() ?? const {};
    final status = '${reading['status'] ?? 'no_data'}';
    final unit = '${indicator['unit'] ?? ''}';
    final latest = (reading['latest'] as Map?)?.cast<String, dynamic>();
    final lines = [
      if (latest != null) strings.text('me.latest').replaceAll('{value}', meValue(latest['value'], unit)).replaceAll('{month}', '${latest['period']}'),
      if (indicator['targetPeriod'] != null)
        strings
            .text('me.target')
            .replaceAll('{value}', meValue(indicator['targetValue'], unit))
            .replaceAll('{month}', '${indicator['targetPeriod']}')
            .replaceAll('{forecast}', meValue(reading['atTarget'], unit)),
    ];
    final month = '${_framework?['month'] ?? ''}';
    final typed = indicator['source'] == 'manual' && month.isNotEmpty;
    final thisMonth = latest != null && latest['period'] == month ? latest['value'] : null;
    if (typed) lines.add(strings.text('me.tapToType').replaceAll('{month}', month));
    return Card(
      key: Key('me-indicator-${indicator['id']}'),
      child: ListTile(
        title: Text('${indicator['name']}'),
        subtitle: lines.isEmpty ? null : Text(lines.join('\n')),
        trailing: Text(strings.text('me.status.$status'), style: TextStyle(color: statusColour(Theme.of(context).colorScheme, status), fontWeight: FontWeight.w600)),
        onTap: typed ? () => _typeValue(indicator, month, thisMonth) : null,
      ),
    );
  }

  /// This month's output per department, each with a tap to type it.
  List<Widget> _outputs(Map<String, dynamic> productivity, PhaseOneStrings strings, ThemeData theme) {
    final months = ((productivity['months'] as List?) ?? const []).map((month) => '$month').toList();
    if (months.isEmpty) return const [];
    final month = months.last;
    final departments = ((productivity['departments'] as List?) ?? const []).whereType<Map>().map((row) => row.cast<String, dynamic>()).toList();
    final rows = {
      for (final row in ((productivity['rows'] as List?) ?? const []).whereType<Map>())
        if (row['period'] == month) '${row['departmentId']}': row.cast<String, dynamic>(),
    };
    return [
      Padding(
        padding: const EdgeInsets.only(top: 24, bottom: 4),
        child: Text(strings.text('me.outputs').replaceAll('{month}', month), style: theme.textTheme.titleMedium),
      ),
      // With no departments the hint would point at nothing to tap, so say
      // where they come from instead.
      if (departments.isEmpty)
        Padding(
          key: const Key('me-no-departments'),
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Text(strings.text('me.noDepartments')),
        )
      else
        Text(strings.text('me.outputsHint'), style: theme.textTheme.bodySmall),
      for (final department in departments)
        Card(
          key: Key('me-output-${department['id']}'),
          child: ListTile(
            title: Text('${department['name']}'),
            subtitle: Text(rows['${department['id']}']?['perHour'] is num
                ? strings.text('me.perHour').replaceAll('{value}', meValue(rows['${department['id']}']!['perHour'], '₮'))
                : strings.text('me.noOutput')),
            trailing: Text(meValue(rows['${department['id']}']?['output'], '₮')),
            onTap: () => _typeOutput(department, month, rows['${department['id']}']?['output']),
          ),
        ),
    ];
  }
}
