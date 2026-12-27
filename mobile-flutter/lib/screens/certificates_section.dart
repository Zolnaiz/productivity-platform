// My certificates on the phone's profile screen (PLAN_V2 M4): each with whether it still holds - ended, ending
// within 30 days, valid, or without an end - worked out by the server (backend operations/credentials.ts) and read
// from my card (GET /people/cards). Read only: a manager records them on the web. Left out without a connection or
// when there are none.

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../theme.dart';
import '../utils/phase_one_strings.dart';

/// The colour a certificate's state is shown in.
Color certificateColour(ColorScheme colors, String status) {
  switch (status) {
    case 'expired':
      return colors.bad;
    case 'expiring':
      return colors.watch;
    case 'valid':
      return colors.good;
    default:
      return colors.neutral;
  }
}

class CertificatesSection extends StatefulWidget {
  const CertificatesSection({super.key, required this.api});
  final ApiService api;

  @override
  State<CertificatesSection> createState() => _CertificatesSectionState();
}

class _CertificatesSectionState extends State<CertificatesSection> {
  List<Map<String, dynamic>> _certificates = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final certificates = await widget.api.getMyCertificates();
      if (mounted) setState(() => _certificates = certificates);
    } catch (_) {
      // Left out when it cannot be read; the rest of the profile stands.
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_certificates.isEmpty) return const SizedBox.shrink();
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    return Column(key: const Key('certificates-section'), crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(strings.text('certificates.title'), style: theme.textTheme.titleMedium),
      for (final certificate in _certificates)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(children: [
            Expanded(child: Text('${certificate['name']}')),
            Text(
              strings.text('certificates.${certificate['status']}').replaceAll('{date}', '${certificate['expiresOn'] ?? ''}'),
              style: theme.textTheme.bodySmall?.copyWith(color: certificateColour(theme.colorScheme, '${certificate['status']}')),
            ),
          ]),
        ),
    ]);
  }
}
