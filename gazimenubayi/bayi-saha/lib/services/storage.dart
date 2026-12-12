import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../models/session.dart';

class StorageService {
  static const _key = 'saha_session';
  final FlutterSecureStorage _box = const FlutterSecureStorage();

  Future<void> save(SahaSession s) => _box.write(key: _key, value: jsonEncode(s.toJson()));

  Future<SahaSession?> load() async {
    final raw = await _box.read(key: _key);
    if (raw == null || raw.isEmpty) return null;
    try {
      return SahaSession.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {
      return null;
    }
  }

  Future<void> clear() => _box.delete(key: _key);
}
