import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;
import 'dart:math' as math;
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api_service.dart';
import 'socket_service.dart';

class ActiveLiveShare {
  final String sessionId;
  final String chatId;
  final String? messageId;
  final DateTime expiresAt;
  final String? caption;

  ActiveLiveShare({
    required this.sessionId,
    required this.chatId,
    this.messageId,
    required this.expiresAt,
    this.caption,
  });

  bool get isExpired => DateTime.now().isAfter(expiresAt);

  Duration get remaining =>
      isExpired ? Duration.zero : expiresAt.difference(DateTime.now());

  Map<String, dynamic> toJson() => {
        'sessionId': sessionId,
        'chatId': chatId,
        'messageId': messageId,
        'expiresAt': expiresAt.toIso8601String(),
        'caption': caption,
      };

  factory ActiveLiveShare.fromJson(Map<String, dynamic> json) => ActiveLiveShare(
        sessionId: json['sessionId']?.toString() ?? '',
        chatId: json['chatId']?.toString() ?? '',
        messageId: json['messageId']?.toString(),
        expiresAt:
            DateTime.tryParse(json['expiresAt']?.toString() ?? '') ?? DateTime.now(),
        caption: json['caption']?.toString(),
      );
}

class LiveLocationService extends ChangeNotifier {
  static final LiveLocationService instance = LiveLocationService._internal();
  LiveLocationService._internal();

  static const String _prefsKey = 'dolsyx_active_live_shares_v1';

  Map<String, dynamic> _decodeResponseJson(dynamic res, String fallbackError) {
    final statusCode = res.statusCode as int;
    final body = (res.body ?? '').toString().trim();
    if (body.isEmpty) {
      if (statusCode >= 200 && statusCode < 300) return {};
      throw Exception('$fallbackError (HTTP $statusCode)');
    }
    try {
      final parsed = jsonDecode(body);
      if (parsed is Map) {
        final map = Map<String, dynamic>.from(parsed);
        if (statusCode < 200 || statusCode >= 300) {
          throw Exception(map['message']?.toString() ?? '$fallbackError (HTTP $statusCode)');
        }
        return map;
      }
      if (statusCode < 200 || statusCode >= 300) {
        throw Exception('$fallbackError (HTTP $statusCode)');
      }
      return {};
    } catch (e) {
      if (e is FormatException) {
        throw Exception(
          statusCode == 404
              ? 'Backend endpoint not deployed yet (HTTP 404). Push updates to deploy.'
              : 'Server returned invalid JSON (HTTP $statusCode)',
        );
      }
      rethrow;
    }
  }

  final Map<String, ActiveLiveShare> _myActiveShares = {};
  // chatId -> Map<sessionId, serializedSession>
  final Map<String, Map<String, Map<String, dynamic>>> _chatSessions = {};

  StreamSubscription<Position>? _positionSub;
  StreamSubscription<ServiceStatus>? _serviceStatusSub;
  Timer? _expiryCheckTimer;
  Timer? _permissionGuardTimer;
  Position? _lastSentPosition;
  DateTime? _lastSentAt;
  bool _initialized = false;
  bool _socketBound = false;

  Map<String, ActiveLiveShare> get myActiveShares => Map.unmodifiable(_myActiveShares);

  List<Map<String, dynamic>> getSessionsForChat(String chatId) {
    final map = _chatSessions[chatId];
    if (map == null) return const [];
    final now = DateTime.now();
    return map.values.where((s) {
      final status = (s['status'] ?? 'ACTIVE').toString().toUpperCase();
      if (status != 'ACTIVE') return false;
      final exp = DateTime.tryParse((s['expiresAt'] ?? '').toString());
      if (exp != null && !now.isBefore(exp)) return false;
      return true;
    }).toList();
  }

  Map<String, dynamic>? getSessionById(String chatId, String sessionId) {
    return _chatSessions[chatId]?[sessionId];
  }

  Future<void> init() async {
    if (_initialized) return;
    _initialized = true;
    bindSocketEvents();
    await _restorePersistedShares();
  }

  void bindSocketEvents() {
    final socket = SocketService().socket;
    if (socket == null || _socketBound) return;
    _socketBound = true;

    socket.on('location:start', _onSocketLocationStart);
    socket.on('location:update', _onSocketLocationUpdate);
    socket.on('location:stop', _onSocketLocationStopped);
    socket.on('location:expired', _onSocketLocationStopped);
    socket.on('location:status', _onSocketLocationStatus);
  }

  void _onSocketLocationStart(dynamic data) {
    if (data is! Map) return;
    final chatId = (data['chatId'] ?? data['conversationId'] ?? '').toString();
    final session = data['session'];
    if (chatId.isEmpty || session is! Map) return;
    final map = _chatSessions.putIfAbsent(chatId, () => {});
    final sMap = Map<String, dynamic>.from(session);
    final sid = (sMap['id'] ?? sMap['sessionId'] ?? '').toString();
    if (sid.isNotEmpty) {
      map[sid] = sMap;
      notifyListeners();
    }
  }

  void _onSocketLocationUpdate(dynamic data) {
    if (data is! Map) return;
    final chatId = (data['chatId'] ?? data['conversationId'] ?? '').toString();
    final sessionId = (data['sessionId'] ?? '').toString();
    if (chatId.isEmpty || sessionId.isEmpty) return;

    final map = _chatSessions.putIfAbsent(chatId, () => {});
    if (data['session'] is Map) {
      map[sessionId] = Map<String, dynamic>.from(data['session']);
    } else {
      final existing = map[sessionId] ?? {'id': sessionId, 'sessionId': sessionId, 'chatId': chatId};
      existing['latitude'] = data['latitude'];
      existing['longitude'] = data['longitude'];
      existing['accuracy'] = data['accuracy'];
      existing['speed'] = data['speed'];
      existing['heading'] = data['heading'];
      existing['lastUpdatedAt'] = data['timestamp'] ?? DateTime.now().toIso8601String();
      existing['status'] = 'ACTIVE';
      map[sessionId] = existing;
    }
    notifyListeners();
  }

  void _onSocketLocationStopped(dynamic data) {
    if (data is! Map) return;
    final chatId = (data['chatId'] ?? data['conversationId'] ?? '').toString();
    final sessionId = (data['sessionId'] ?? '').toString();
    if (chatId.isEmpty || sessionId.isEmpty) return;

    final existing = _chatSessions[chatId]?[sessionId];
    if (existing != null) {
      existing['status'] = data['session'] is Map ? (data['session']['status'] ?? 'STOPPED') : 'STOPPED';
    }
    _myActiveShares.remove(sessionId);
    _persistShares();
    if (_myActiveShares.isEmpty) {
      _stopGpsStream();
    }
    notifyListeners();
  }

  void _onSocketLocationStatus(dynamic data) {
    if (data is! Map) return;
    final chatId = (data['chatId'] ?? '').toString();
    final sessions = data['sessions'];
    if (chatId.isEmpty || sessions is! List) return;
    final map = <String, Map<String, dynamic>>{};
    for (final s in sessions) {
      if (s is Map) {
        final sMap = Map<String, dynamic>.from(s);
        final sid = (sMap['id'] ?? sMap['sessionId'] ?? '').toString();
        if (sid.isNotEmpty) map[sid] = sMap;
      }
    }
    _chatSessions[chatId] = map;
    notifyListeners();
  }

  Future<void> _restorePersistedShares() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_prefsKey);
      if (raw == null || raw.isEmpty) return;
      final decoded = jsonDecode(raw);
      if (decoded is! List) return;
      final now = DateTime.now();
      for (final item in decoded) {
        if (item is Map<String, dynamic>) {
          final share = ActiveLiveShare.fromJson(item);
          if (share.sessionId.isNotEmpty && share.expiresAt.isAfter(now)) {
            _myActiveShares[share.sessionId] = share;
          }
        }
      }
      if (_myActiveShares.isNotEmpty) {
        _ensureGpsStreamRunning();
      }
    } catch (_) {}
  }

  Future<void> _persistShares() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final list = _myActiveShares.values.map((s) => s.toJson()).toList();
      await prefs.setString(_prefsKey, jsonEncode(list));
    } catch (_) {}
  }

  Future<LocationPermission> ensurePermission({bool requireBackground = false}) async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      throw Exception('Location services (GPS) are turned off. Please enable GPS.');
    }

    LocationPermission permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied) {
        throw Exception('Location permission denied.');
      }
    }
    if (permission == LocationPermission.deniedForever) {
      throw Exception('Location permission permanently denied. Enable it in device Settings.');
    }

    if (requireBackground &&
        !kIsWeb &&
        (Platform.isAndroid || Platform.isIOS) &&
        permission == LocationPermission.whileInUse) {
      // Request background upgrade where OS permits; Android ForegroundService
      // still continues tracking cleanly even with whileInUse when active.
      try {
        await Geolocator.requestPermission();
      } catch (_) {}
    }

    return permission;
  }

  Future<Position> getCurrentPosition({bool highAccuracy = true}) async {
    await ensurePermission(requireBackground: false);
    return Geolocator.getCurrentPosition(
      locationSettings: LocationSettings(
        accuracy: highAccuracy ? LocationAccuracy.high : LocationAccuracy.medium,
        timeLimit: const Duration(seconds: 15),
      ),
    );
  }

  Future<Map<String, dynamic>> sendCurrentLocation({
    required String chatId,
    required double latitude,
    required double longitude,
    double? accuracy,
    String? title,
    String? requestId,
  }) async {
    final token = await ApiService().getToken();
    if (token == null) throw Exception('Not authenticated');

    final res = await ApiService.client.post(
      Uri.parse('${ApiService.baseUrl}/location/current'),
      headers: ApiService.authHeaders(token),
      body: jsonEncode({
        'chatId': chatId,
        'latitude': latitude,
        'longitude': longitude,
        'accuracy': accuracy,
        'title': title ?? 'Current Location',
        'requestId': requestId,
      }),
    );

    return _decodeResponseJson(res, 'Failed to send current location');
  }

  Future<Map<String, dynamic>> startLiveLocation({
    required String chatId,
    required int durationMinutes,
    String? caption,
    String? requestId,
    Position? initialPosition,
  }) async {
    await ensurePermission(requireBackground: true);
    final pos = initialPosition ?? await getCurrentPosition(highAccuracy: true);
    final token = await ApiService().getToken();
    if (token == null) throw Exception('Not authenticated');

    final res = await ApiService.client.post(
      Uri.parse('${ApiService.baseUrl}/location/live/start'),
      headers: ApiService.authHeaders(token),
      body: jsonEncode({
        'chatId': chatId,
        'durationMinutes': durationMinutes,
        'latitude': pos.latitude,
        'longitude': pos.longitude,
        'accuracy': pos.accuracy,
        'speed': pos.speed >= 0 ? pos.speed : null,
        'heading': pos.heading >= 0 ? pos.heading : null,
        'caption': caption,
        'requestId': requestId,
      }),
    );

    final decoded = _decodeResponseJson(res, 'Failed to start live location');

    final session = Map<String, dynamic>.from(decoded['session']);
    final sessionId = (session['id'] ?? session['sessionId']).toString();
    final expiresAt = DateTime.tryParse((session['expiresAt'] ?? '').toString()) ??
        DateTime.now().add(Duration(minutes: durationMinutes));

    // Replace any older active share in same chat locally
    _myActiveShares.removeWhere((_, v) => v.chatId == chatId);
    _myActiveShares[sessionId] = ActiveLiveShare(
      sessionId: sessionId,
      chatId: chatId,
      messageId: session['messageId']?.toString(),
      expiresAt: expiresAt,
      caption: caption,
    );
    _chatSessions.putIfAbsent(chatId, () => {})[sessionId] = session;

    _lastSentPosition = pos;
    _lastSentAt = DateTime.now();
    await _persistShares();
    _ensureGpsStreamRunning();
    notifyListeners();

    return Map<String, dynamic>.from(decoded);
  }

  Future<void> stopLiveLocation({String? sessionId, String? messageId}) async {
    final token = await ApiService().getToken();
    if (token == null) return;

    final socket = SocketService().socket;
    if (socket != null && socket.connected && (sessionId != null || messageId != null)) {
      socket.emit('location:stop', {
        if (sessionId != null) 'sessionId': sessionId,
        if (messageId != null) 'messageId': messageId,
      });
    } else {
      await ApiService.client.post(
        Uri.parse('${ApiService.baseUrl}/location/live/stop'),
        headers: ApiService.authHeaders(token),
        body: jsonEncode({
          if (sessionId != null) 'sessionId': sessionId,
          if (messageId != null) 'messageId': messageId,
        }),
      );
    }

    if (sessionId != null) {
      final share = _myActiveShares.remove(sessionId);
      if (share != null) {
        _chatSessions[share.chatId]?[sessionId]?['status'] = 'STOPPED';
      }
    } else if (messageId != null) {
      _myActiveShares.removeWhere((_, v) => v.messageId == messageId);
    }
    await _persistShares();
    if (_myActiveShares.isEmpty) {
      _stopGpsStream();
    }
    notifyListeners();
  }

  Future<void> stopAllLiveLocations() async {
    final token = await ApiService().getToken();
    if (token != null) {
      try {
        await ApiService.client.post(
          Uri.parse('${ApiService.baseUrl}/location/live/stop-all'),
          headers: ApiService.authHeaders(token),
        );
      } catch (_) {}
    }
    _myActiveShares.clear();
    await _persistShares();
    _stopGpsStream();
    notifyListeners();
  }

  Future<Map<String, dynamic>> fetchChatActiveLocations(String chatId) async {
    final token = await ApiService().getToken();
    if (token == null) return {'sessions': [], 'requests': []};

    final res = await ApiService.client.get(
      Uri.parse('${ApiService.baseUrl}/location/chat/$chatId'),
      headers: ApiService.authHeaders(token),
    );
    if (res.statusCode >= 200 && res.statusCode < 300) {
      final data = jsonDecode(res.body);
      final sessions = data['sessions'];
      if (sessions is List) {
        final map = <String, Map<String, dynamic>>{};
        for (final s in sessions) {
          if (s is Map) {
            final sMap = Map<String, dynamic>.from(s);
            final sid = (sMap['id'] ?? sMap['sessionId'] ?? '').toString();
            if (sid.isNotEmpty) map[sid] = sMap;
          }
        }
        _chatSessions[chatId] = map;
        notifyListeners();
      }
      return Map<String, dynamic>.from(data);
    }
    return {'sessions': [], 'requests': []};
  }

  Future<Map<String, dynamic>> requestLocation({
    required String chatId,
    String? targetUserId,
    String? note,
  }) async {
    final token = await ApiService().getToken();
    if (token == null) throw Exception('Not authenticated');

    final res = await ApiService.client.post(
      Uri.parse('${ApiService.baseUrl}/location/request'),
      headers: ApiService.authHeaders(token),
      body: jsonEncode({
        'chatId': chatId,
        if (targetUserId != null) 'targetUserId': targetUserId,
        if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
      }),
    );

    final decoded = _decodeResponseJson(res, 'Failed to request location');
    return decoded;
  }

  Future<Map<String, dynamic>> respondToLocationRequest({
    required String requestId,
    required String action, // ACCEPT_CURRENT | ACCEPT_LIVE | DECLINE
    int? durationMinutes,
    String? caption,
  }) async {
    double? lat;
    double? lng;
    double? acc;
    double? speed;
    double? heading;

    if (action == 'ACCEPT_CURRENT' || action == 'ACCEPT_LIVE') {
      final pos = await getCurrentPosition(highAccuracy: true);
      lat = pos.latitude;
      lng = pos.longitude;
      acc = pos.accuracy;
      speed = pos.speed >= 0 ? pos.speed : null;
      heading = pos.heading >= 0 ? pos.heading : null;
    }

    final token = await ApiService().getToken();
    if (token == null) throw Exception('Not authenticated');

    final res = await ApiService.client.post(
      Uri.parse('${ApiService.baseUrl}/location/request/$requestId/respond'),
      headers: ApiService.authHeaders(token),
      body: jsonEncode({
        'action': action,
        if (lat != null) 'latitude': lat,
        if (lng != null) 'longitude': lng,
        if (acc != null) 'accuracy': acc,
        if (speed != null) 'speed': speed,
        if (heading != null) 'heading': heading,
        if (durationMinutes != null) 'durationMinutes': durationMinutes,
        if (caption != null) 'caption': caption,
      }),
    );

    final decoded = _decodeResponseJson(res, 'Failed to respond to location request');

    if (action == 'ACCEPT_LIVE' && decoded['session'] is Map) {
      final session = Map<String, dynamic>.from(decoded['session']);
      final sid = (session['id'] ?? session['sessionId']).toString();
      final chatId = session['chatId'].toString();
      final exp = DateTime.tryParse((session['expiresAt'] ?? '').toString()) ??
          DateTime.now().add(Duration(minutes: durationMinutes ?? 15));
      _myActiveShares[sid] = ActiveLiveShare(
        sessionId: sid,
        chatId: chatId,
        messageId: session['messageId']?.toString(),
        expiresAt: exp,
        caption: caption,
      );
      _chatSessions.putIfAbsent(chatId, () => {})[sid] = session;
      await _persistShares();
      _ensureGpsStreamRunning();
      notifyListeners();
    }

    return Map<String, dynamic>.from(decoded);
  }

  void _ensureGpsStreamRunning() {
    if (_positionSub != null) return;

    late LocationSettings settings;
    if (!kIsWeb && Platform.isAndroid) {
      settings = AndroidSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: 8,
        intervalDuration: const Duration(seconds: 6),
        foregroundNotificationConfig: const ForegroundNotificationConfig(
          notificationTitle: 'Sharing live location',
          notificationText: 'DOLSYX is updating your live location in the background',
          enableWakeLock: true,
          notificationChannelName: 'Live Location Sharing',
        ),
      );
    } else if (!kIsWeb && Platform.isIOS) {
      settings = AppleSettings(
        accuracy: LocationAccuracy.high,
        activityType: ActivityType.otherNavigation,
        distanceFilter: 8,
        pauseLocationUpdatesAutomatically: false,
        showBackgroundLocationIndicator: true,
        allowBackgroundLocationUpdates: true,
      );
    } else {
      settings = const LocationSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: 8,
      );
    }

    _positionSub = Geolocator.getPositionStream(locationSettings: settings).listen(
      _onPositionTick,
      onError: (_) async {
        // Permission revoked or GPS disabled mid-share -> stop cleanly
        final perm = await Geolocator.checkPermission();
        final enabled = await Geolocator.isLocationServiceEnabled();
        if (!enabled ||
            perm == LocationPermission.denied ||
            perm == LocationPermission.deniedForever) {
          await stopAllLiveLocations();
        }
      },
    );

    _serviceStatusSub ??= Geolocator.getServiceStatusStream().listen((status) {
      if (status == ServiceStatus.disabled && _myActiveShares.isNotEmpty) {
        stopAllLiveLocations();
      }
    });

    _expiryCheckTimer ??= Timer.periodic(const Duration(seconds: 5), (_) {
      final expiredIds = _myActiveShares.entries
          .where((e) => e.value.isExpired)
          .map((e) => e.key)
          .toList();
      if (expiredIds.isNotEmpty) {
        for (final id in expiredIds) {
          final s = _myActiveShares.remove(id);
          if (s != null) {
            _chatSessions[s.chatId]?[id]?['status'] = 'EXPIRED';
          }
        }
        _persistShares();
        if (_myActiveShares.isEmpty) {
          _stopGpsStream();
        }
        notifyListeners();
      }
    });

    _permissionGuardTimer ??= Timer.periodic(const Duration(seconds: 20), (_) async {
      if (_myActiveShares.isEmpty) return;
      final perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        await stopAllLiveLocations();
      }
    });
  }

  Future<void> _onPositionTick(Position pos) async {
    if (_myActiveShares.isEmpty) {
      _stopGpsStream();
      return;
    }

    // Remove expired first
    _myActiveShares.removeWhere((_, v) => v.isExpired);
    if (_myActiveShares.isEmpty) {
      await _persistShares();
      _stopGpsStream();
      notifyListeners();
      return;
    }

    // Adaptive battery/network filter: skip redundant stationary sends within 6m & 12s
    final now = DateTime.now();
    if (_lastSentPosition != null && _lastSentAt != null) {
      final moved = _distanceMeters(
        _lastSentPosition!.latitude,
        _lastSentPosition!.longitude,
        pos.latitude,
        pos.longitude,
      );
      final sinceSec = now.difference(_lastSentAt!).inSeconds;
      if (moved < 5.0 && sinceSec < 15) {
        return;
      }
    }

    _lastSentPosition = pos;
    _lastSentAt = now;

    final socket = SocketService().socket;
    final token = await ApiService().getToken();

    for (final share in List<ActiveLiveShare>.from(_myActiveShares.values)) {
      if (share.isExpired) continue;
      final payload = {
        'sessionId': share.sessionId,
        'latitude': pos.latitude,
        'longitude': pos.longitude,
        'accuracy': pos.accuracy,
        'speed': pos.speed >= 0 ? pos.speed : null,
        'heading': pos.heading >= 0 ? pos.heading : null,
        'timestamp': now.toIso8601String(),
      };

      // Update local map cache immediately
      final local = _chatSessions.putIfAbsent(share.chatId, () => {});
      final existing = local[share.sessionId] ?? {'id': share.sessionId, 'chatId': share.chatId};
      existing['latitude'] = pos.latitude;
      existing['longitude'] = pos.longitude;
      existing['accuracy'] = pos.accuracy;
      existing['speed'] = pos.speed >= 0 ? pos.speed : null;
      existing['heading'] = pos.heading >= 0 ? pos.heading : null;
      existing['lastUpdatedAt'] = now.toIso8601String();
      local[share.sessionId] = existing;

      if (socket != null && socket.connected) {
        socket.emit('location:update', payload);
      } else if (token != null) {
        try {
          final res = await ApiService.client.post(
            Uri.parse('${ApiService.baseUrl}/location/live/${share.sessionId}/update'),
            headers: ApiService.authHeaders(token),
            body: jsonEncode(payload),
          );
          if (res.statusCode == 410) {
            _myActiveShares.remove(share.sessionId);
            await _persistShares();
          }
        } catch (_) {}
      }
    }
    notifyListeners();
  }

  void _stopGpsStream() {
    _positionSub?.cancel();
    _positionSub = null;
    _serviceStatusSub?.cancel();
    _serviceStatusSub = null;
    _expiryCheckTimer?.cancel();
    _expiryCheckTimer = null;
    _permissionGuardTimer?.cancel();
    _permissionGuardTimer = null;
    _lastSentPosition = null;
    _lastSentAt = null;
  }

  double _distanceMeters(double lat1, double lon1, double lat2, double lon2) {
    const r = 6371000.0;
    final dLat = (lat2 - lat1) * math.pi / 180.0;
    final dLon = (lon2 - lon1) * math.pi / 180.0;
    final a = math.sin(dLat / 2) * math.sin(dLat / 2) +
        math.cos(lat1 * math.pi / 180.0) *
            math.cos(lat2 * math.pi / 180.0) *
            math.sin(dLon / 2) *
            math.sin(dLon / 2);
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a));
  }

  Future<Map<String, dynamic>> reverseGeocode(double lat, double lng) async {
    try {
      final token = await ApiService().getToken();
      if (token == null) {
        return {
          'title': 'Pinned Location',
          'subtitle': '${lat.toStringAsFixed(5)}, ${lng.toStringAsFixed(5)}',
        };
      }
      final res = await ApiService.client
          .get(
            Uri.parse('${ApiService.baseUrl}/location/places/reverse?lat=$lat&lng=$lng'),
            headers: ApiService.authHeaders(token),
          )
          .timeout(const Duration(seconds: 7));
      if (res.statusCode >= 200 && res.statusCode < 300) {
        return _decodeResponseJson(res, 'Failed to resolve address');
      }
    } catch (_) {}
    return {
      'title': 'Pinned Location',
      'subtitle': '${lat.toStringAsFixed(5)}, ${lng.toStringAsFixed(5)}',
    };
  }

  Future<List<Map<String, dynamic>>> getNearbyPlaces(
    double lat,
    double lng, {
    int radiusMeters = 1200,
  }) async {
    try {
      final token = await ApiService().getToken();
      if (token == null) return const [];
      final res = await ApiService.client
          .get(
            Uri.parse(
              '${ApiService.baseUrl}/location/places/nearby?lat=$lat&lng=$lng&radius=$radiusMeters',
            ),
            headers: ApiService.authHeaders(token),
          )
          .timeout(const Duration(seconds: 9));
      if (res.statusCode >= 200 && res.statusCode < 300) {
        final decoded = _decodeResponseJson(res, 'Failed to load nearby places');
        final raw = decoded['places'];
        if (raw is List) {
          return raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
        }
      }
    } catch (_) {}
    return const [];
  }

  Future<List<Map<String, dynamic>>> searchPlaces(
    String query, {
    double? nearLat,
    double? nearLng,
  }) async {
    final clean = query.trim();
    if (clean.length < 2) return const [];
    try {
      final token = await ApiService().getToken();
      if (token == null) return const [];
      final near = (nearLat != null && nearLng != null) ? '&lat=$nearLat&lng=$nearLng' : '';
      final res = await ApiService.client
          .get(
            Uri.parse(
              '${ApiService.baseUrl}/location/places/search?q=${Uri.encodeQueryComponent(clean)}$near',
            ),
            headers: ApiService.authHeaders(token),
          )
          .timeout(const Duration(seconds: 8));
      if (res.statusCode >= 200 && res.statusCode < 300) {
        final decoded = _decodeResponseJson(res, 'Failed to search places');
        final raw = decoded['places'];
        if (raw is List) {
          return raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
        }
      }
    } catch (_) {}
    return const [];
  }

  Future<List<Map<String, dynamic>>> getSessionTrail(String sessionId) async {
    try {
      final token = await ApiService().getToken();
      if (token == null) return const [];
      final res = await ApiService.client
          .get(
            Uri.parse('${ApiService.baseUrl}/location/session/$sessionId/trail'),
            headers: ApiService.authHeaders(token),
          )
          .timeout(const Duration(seconds: 8));
      if (res.statusCode >= 200 && res.statusCode < 300) {
        final decoded = _decodeResponseJson(res, 'Failed to fetch location trail');
        final raw = decoded['trail'];
        if (raw is List) {
          return raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
        }
      }
    } catch (_) {}
    return const [];
  }
}
