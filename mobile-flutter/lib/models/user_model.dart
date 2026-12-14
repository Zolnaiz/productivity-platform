// The signed-in user as the API returns it, with JSON (de)serialisation.

import 'dart:convert';

class User {
  final String id;
  final String email;
  final String username;
  final String fullName;
  final String role;
  final bool isActive;
  final DateTime? lastLoginAt;
  final String? phoneNumber;
  final String? avatarUrl;

  /// The language the app is shown in for this person: their own choice
  /// (profile), else their organization's, else null for the phone's own -
  /// the same rule as the web (admin-web AuthContext, applyWorkspaceLanguage).
  final String? language;
  final DateTime createdAt;
  final DateTime updatedAt;

  User({
    required this.id,
    required this.email,
    required this.username,
    required this.fullName,
    required this.role,
    required this.isActive,
    this.lastLoginAt,
    this.phoneNumber,
    this.avatarUrl,
    this.language,
    required this.createdAt,
    required this.updatedAt,
  });

  factory User.fromJson(Map<String, dynamic> json) {
    final email = json['email'] as String? ?? '';
    final createdAt = DateTime.tryParse(json['createdAt'] as String? ?? '');

    return User(
      id: json['id'] as String? ?? '',
      email: email,
      username: json['username'] as String? ??
          (email.contains('@') ? email.split('@').first : email),
      fullName: json['fullName'] as String? ??
          [json['firstName'], json['lastName']]
              .whereType<String>()
              .join(' ')
              .trim(),
      role: json['role'] as String? ?? 'user',
      isActive: json['isActive'] ?? true,
      lastLoginAt: json['lastLoginAt'] != null
          ? DateTime.tryParse(json['lastLoginAt'] as String)
          : null,
      phoneNumber: json['phoneNumber'] as String?,
      avatarUrl: json['avatarUrl'] as String?,
      language: _languageOf(json),
      createdAt: createdAt ?? DateTime.fromMillisecondsSinceEpoch(0),
      updatedAt: DateTime.tryParse(json['updatedAt'] as String? ?? '') ??
          createdAt ??
          DateTime.fromMillisecondsSinceEpoch(0),
    );
  }

  /// The person's own language, else the one in their organization's settings.
  static String? _languageOf(Map<String, dynamic> json) {
    final own = json['language'];
    if (own is String && own.isNotEmpty) return own;
    final organization = json['organization'];
    final settings = organization is Map ? organization['settings'] : null;
    final shared = settings is Map ? settings['language'] : null;
    return shared is String && shared.isNotEmpty ? shared : null;
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'email': email,
      'username': username,
      'fullName': fullName,
      'role': role,
      'isActive': isActive,
      'lastLoginAt': lastLoginAt?.toIso8601String(),
      'phoneNumber': phoneNumber,
      'avatarUrl': avatarUrl,
      'language': language,
      'createdAt': createdAt.toIso8601String(),
      'updatedAt': updatedAt.toIso8601String(),
    };
  }

  User copyWith({
    String? id,
    String? email,
    String? username,
    String? fullName,
    String? role,
    bool? isActive,
    DateTime? lastLoginAt,
    String? phoneNumber,
    String? avatarUrl,
    String? language,
    DateTime? createdAt,
    DateTime? updatedAt,
  }) {
    return User(
      id: id ?? this.id,
      email: email ?? this.email,
      username: username ?? this.username,
      fullName: fullName ?? this.fullName,
      role: role ?? this.role,
      isActive: isActive ?? this.isActive,
      lastLoginAt: lastLoginAt ?? this.lastLoginAt,
      phoneNumber: phoneNumber ?? this.phoneNumber,
      avatarUrl: avatarUrl ?? this.avatarUrl,
      language: language ?? this.language,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
    );
  }

  @override
  String toString() {
    return 'User(id: $id, email: $email, fullName: $fullName, role: $role)';
  }

  static List<User> fromList(List<dynamic> list) {
    return list.map((e) => User.fromJson(e)).toList();
  }

  String toJsonString() {
    return json.encode(toJson());
  }

  static User fromJsonString(String jsonString) {
    return User.fromJson(json.decode(jsonString));
  }

  bool get isSuperAdmin => role == 'super_admin';
  bool get isOrganizationAdmin => role == 'organization_admin';
  bool get isRegularUser => role == 'user';

  String get displayName => fullName.isNotEmpty ? fullName : username;
  String get firstName => fullName.trim().split(' ').first;
  String get lastName {
    final parts = fullName.trim().split(' ');
    return parts.length > 1 ? parts.sublist(1).join(' ') : '';
  }

  String? get phone => phoneNumber;
  String? get position => null;
  String? get department => null;
  String? get organization => null;
  String? get profileImageUrl => avatarUrl;
  DateTime? get lastLogin => lastLoginAt;

  /// Letters for the avatar. Drawn on every visit to the profile screen, so it
  /// must not throw: splitting on a space yields empty parts for a double or
  /// trailing space, and reading character zero of one used to crash the
  /// screen. An empty API response produces exactly such a user.
  String get initials {
    final words = fullName.split(' ').where((word) => word.isNotEmpty).toList();

    if (words.length > 1) {
      return '${words[0][0]}${words[1][0]}'.toUpperCase();
    }

    if (words.length == 1) {
      return words.first[0].toUpperCase();
    }

    final name = username.trim();
    return name.isEmpty ? '?' : name[0].toUpperCase();
  }
}
