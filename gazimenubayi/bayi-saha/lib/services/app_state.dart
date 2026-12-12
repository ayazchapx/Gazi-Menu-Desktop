import 'package:flutter/foundation.dart';

import '../models/session.dart';
import 'saha_api.dart';
import 'storage.dart';

class AppState extends ChangeNotifier {
  AppState({StorageService? storage, SahaApi? api})
      : _storage = storage ?? StorageService(),
        api = api ?? SahaApi();

  final StorageService _storage;
  final SahaApi api;

  SahaSession? session;
  bool ready = false;

  Future<void> boot() async {
    session = await _storage.load();
    ready = true;
    notifyListeners();
  }

  Future<void> setSession(SahaSession s) async {
    session = s;
    await _storage.save(s);
    notifyListeners();
  }

  Future<void> logout() async {
    session = null;
    await _storage.clear();
    notifyListeners();
  }

  String get token => session?.token ?? '';
}
