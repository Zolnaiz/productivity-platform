import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../providers/auth_provider.dart';
import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';
import 'email_choices.dart';
import 'certificates_section.dart';
import 'cv_file_section.dart';
import 'extra_positions_section.dart';
import 'history_section.dart';
import 'leave_section.dart';

/// A person's own details: name, phone, language, password and other devices. Reached from
/// the account menu rather than a tab of its own.
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key, required this.api});

  final ApiService api;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final _first = TextEditingController();
  final _last = TextEditingController();
  final _phone = TextEditingController();
  final _current = TextEditingController();
  final _next = TextEditingController();
  String _language = 'mn';
  String? _detailsError;
  String? _passwordError;
  String? _othersError;
  bool _endingOthers = false;
  bool _loaded = false;

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void dispose() {
    for (final c in [_first, _last, _phone, _current, _next]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _read() async {
    try {
      final me = await widget.api.getCurrentUser();
      final data = me['data'] is Map ? me['data'] as Map : me;
      if (!mounted) return;
      setState(() {
        _first.text = (data['firstName'] as String?) ?? '';
        _last.text = (data['lastName'] as String?) ?? '';
        // /auth/me names it phoneNumber (AuthService.toAuthUser), while the
        // profile update takes `phone`. Read as `phone`, the field came up
        // empty, and saving any other change then erased the number.
        _phone.text =
            (data['phoneNumber'] as String?) ?? (data['phone'] as String?) ?? '';
        _language = (data['language'] as String?) == 'en' ? 'en' : 'mn';
        _loaded = true;
      });
    } catch (_) {
      if (mounted) setState(() => _loaded = true);
    }
  }

  Future<void> _saveDetails() async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final messenger = ScaffoldMessenger.of(context);
    // Nullable: the screen is also shown on its own in tests, with no sign-in state above it.
    final auth = Provider.of<AuthProvider?>(context, listen: false);
    setState(() => _detailsError = null);
    try {
      await widget.api.updateProfile(
          firstName: _first.text.trim(),
          lastName: _last.text.trim(),
          phone: _phone.text.trim(),
          language: _language);
      // The app switches to the saved language straight away, as the web does.
      await auth?.useLanguage(_language);
      messenger.showSnackBar(SnackBar(content: Text(strings.text('profileSaved'))));
    } catch (e) {
      if (mounted) setState(() => _detailsError = strings.error(e));
    }
  }

  Future<void> _savePassword() async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final messenger = ScaffoldMessenger.of(context);
    final push = Provider.of<AuthProvider?>(context, listen: false)?.push;
    if (_next.text.length < 8) {
      setState(() => _passwordError = strings.text('profilePasswordShort'));
      return;
    }
    setState(() => _passwordError = null);
    try {
      await widget.api.changePassword(_current.text, _next.text);
      // The server has stopped notices to every phone of theirs; this one is still in their hands.
      await push?.signedIn();
      _current.clear();
      _next.clear();
      messenger.showSnackBar(SnackBar(content: Text(strings.text('profilePasswordChanged'))));
    } catch (e) {
      if (mounted) setState(() => _passwordError = strings.error(e));
    }
  }

  Future<void> _logoutOthers() async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final messenger = ScaffoldMessenger.of(context);
    final push = Provider.of<AuthProvider?>(context, listen: false)?.push;
    setState(() {
      _othersError = null;
      _endingOthers = true;
    });
    try {
      await widget.api.logoutOthers();
      await push?.signedIn();
      messenger.showSnackBar(SnackBar(content: Text(strings.text('profileOthersDone'))));
    } catch (e) {
      if (mounted) setState(() => _othersError = strings.error(e));
    } finally {
      if (mounted) setState(() => _endingOthers = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    return Scaffold(
      appBar: AppBar(title: Text(strings.text('profile'))),
      body: !_loaded
          ? const Center(child: CircularProgressIndicator())
          : ListView(padding: const EdgeInsets.all(16), children: [
              TextField(
                  key: const Key('profile-last'),
                  controller: _last,
                  decoration: InputDecoration(labelText: strings.text('profileLastName'))),
              const SizedBox(height: 12),
              TextField(
                  key: const Key('profile-first'),
                  controller: _first,
                  decoration: InputDecoration(labelText: strings.text('profileFirstName'))),
              const SizedBox(height: 12),
              TextField(
                  key: const Key('profile-phone'),
                  controller: _phone,
                  keyboardType: TextInputType.phone,
                  decoration: InputDecoration(labelText: strings.text('profilePhone'))),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                key: const Key('profile-language'),
                initialValue: _language,
                decoration: InputDecoration(labelText: strings.text('profileLanguage')),
                items: const [
                  DropdownMenuItem(value: 'mn', child: Text('Монгол')),
                  DropdownMenuItem(value: 'en', child: Text('English')),
                ],
                onChanged: (value) => setState(() => _language = value ?? 'mn'),
              ),
              if (_detailsError != null)
                Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text(_detailsError!, style: TextStyle(color: Theme.of(context).colorScheme.error))),
              const SizedBox(height: 12),
              FilledButton(
                  key: const Key('profile-save'),
                  onPressed: _saveDetails,
                  child: Text(strings.text('profileSave'))),
              const Divider(height: 40),
              Text(strings.text('profilePassword'), style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 12),
              TextField(
                  key: const Key('profile-current-password'),
                  controller: _current,
                  obscureText: true,
                  decoration: InputDecoration(labelText: strings.text('profileCurrentPassword'))),
              const SizedBox(height: 12),
              TextField(
                  key: const Key('profile-new-password'),
                  controller: _next,
                  obscureText: true,
                  decoration: InputDecoration(labelText: strings.text('profileNewPassword'))),
              if (_passwordError != null)
                Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text(_passwordError!, style: TextStyle(color: Theme.of(context).colorScheme.error))),
              const SizedBox(height: 12),
              FilledButton.tonal(
                  key: const Key('profile-change-password'),
                  onPressed: _savePassword,
                  child: Text(strings.text('profilePassword'))),
              const Divider(height: 40),
              Text(strings.text('profileOthers'), style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 8),
              Text(strings.text('profileOthersExplain')),
              if (_othersError != null)
                Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text(_othersError!, style: TextStyle(color: Theme.of(context).colorScheme.error))),
              const SizedBox(height: 12),
              FilledButton.tonal(
                  key: const Key('profile-logout-others'),
                  onPressed: _endingOthers ? null : _logoutOthers,
                  child: Text(strings.text('profileOthersEnd'))),
              const Divider(height: 40),
              // My days away (M12): they lower my hours for the week and pass my approvals on.
              LeaveSection(api: widget.api),
              const Divider(height: 40),
              // Which notifications also come by e-mail (§2).
              EmailChoices(api: widget.api),
              const Divider(height: 40),
              // Where I have worked (M1, M13): read only.
              HistorySection(api: widget.api),
              // What I hold besides my main position (M1): read only, shown when there is one.
              ExtraPositionsSection(api: widget.api),
              const SizedBox(height: 16),
              // My certificates and whether each still holds (M4): read only.
              CertificatesSection(api: widget.api),
              const SizedBox(height: 16),
              // My CV as a PDF or Word file (M4): kept private, one at a time.
              CvFileSection(api: widget.api),
            ]),
    );
  }
}
