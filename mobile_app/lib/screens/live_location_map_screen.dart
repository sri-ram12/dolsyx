import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';
import '../providers/auth_provider.dart';
import '../providers/theme_provider.dart';
import '../services/api_service.dart';
import '../services/live_location_service.dart';
import '../theme/app_theme.dart';

class LiveLocationMapScreen extends StatefulWidget {
  final String chatId;
  final String chatName;
  final bool isLiveMode;
  final double initialLatitude;
  final double initialLongitude;
  final double? initialAccuracy;
  final String? initialTitle;
  final String? focusSessionId;
  final String? senderName;
  final String? senderAvatar;
  final DateTime? expiresAt;
  final bool isEnded;

  const LiveLocationMapScreen({
    super.key,
    required this.chatId,
    required this.chatName,
    required this.isLiveMode,
    required this.initialLatitude,
    required this.initialLongitude,
    this.initialAccuracy,
    this.initialTitle,
    this.focusSessionId,
    this.senderName,
    this.senderAvatar,
    this.expiresAt,
    this.isEnded = false,
  });

  @override
  State<LiveLocationMapScreen> createState() => _LiveLocationMapScreenState();
}

class _LiveLocationMapScreenState extends State<LiveLocationMapScreen>
    with SingleTickerProviderStateMixin {
  final MapController _mapController = MapController();
  Timer? _tickTimer;
  Timer? _syncTimer;
  String? _selectedSessionId;
  double _zoom = 16.0;
  bool _followSelected = true;

  // Smooth interpolation state & movement trail
  late AnimationController _markerAnimCtrl;
  LatLng _fromLatLng = const LatLng(0, 0);
  LatLng _toLatLng = const LatLng(0, 0);
  LatLng _currentLatLng = const LatLng(0, 0);
  List<LatLng> _trailPoints = [];
  String? _resolvedArea;
  DateTime? _lastReverseAt;

  @override
  void initState() {
    super.initState();
    _selectedSessionId = widget.focusSessionId;
    _fromLatLng = LatLng(widget.initialLatitude, widget.initialLongitude);
    _toLatLng = _fromLatLng;
    _currentLatLng = _fromLatLng;

    _markerAnimCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 650),
    )..addListener(() {
        final t = Curves.easeOutCubic.transform(_markerAnimCtrl.value);
        setState(() {
          _currentLatLng = LatLng(
            _fromLatLng.latitude + (_toLatLng.latitude - _fromLatLng.latitude) * t,
            _fromLatLng.longitude + (_toLatLng.longitude - _fromLatLng.longitude) * t,
          );
        });
      });

    LiveLocationService.instance.addListener(_onServiceUpdated);
    _loadInitialTrailAndArea();
    if (widget.isLiveMode) {
      LiveLocationService.instance.fetchChatActiveLocations(widget.chatId);
      _tickTimer = Timer.periodic(const Duration(seconds: 1), (_) {
        if (mounted) setState(() {});
      });
      _syncTimer = Timer.periodic(const Duration(seconds: 6), (_) {
        if (mounted) {
          LiveLocationService.instance.fetchChatActiveLocations(widget.chatId);
        }
      });
    }
  }

  Future<void> _loadInitialTrailAndArea() async {
    final addr = await LiveLocationService.instance.reverseGeocode(
      widget.initialLatitude,
      widget.initialLongitude,
    );
    if (mounted) {
      setState(() {
        _resolvedArea = (addr['subtitle'] ?? addr['title'])?.toString();
      });
    }
    if (widget.isLiveMode) {
      final sid = _selectedSessionId ?? _resolveFocusedSession()?['id']?.toString();
      if (sid != null && sid.isNotEmpty) {
        final rawTrail = await LiveLocationService.instance.getSessionTrail(sid);
        if (mounted && rawTrail.isNotEmpty) {
          setState(() {
            _trailPoints = rawTrail
                .where((p) => p['latitude'] is num && p['longitude'] is num)
                .map((p) => LatLng((p['latitude'] as num).toDouble(), (p['longitude'] as num).toDouble()))
                .toList();
          });
        }
      }
    }
  }

  void _onServiceUpdated() {
    if (!mounted) return;
    final focused = _resolveFocusedSession();
    if (focused != null) {
      final sid = (focused['id'] ?? focused['sessionId'])?.toString();
      if (_trailPoints.isEmpty && sid != null && sid.isNotEmpty) {
        LiveLocationService.instance.getSessionTrail(sid).then((rawTrail) {
          if (mounted && rawTrail.isNotEmpty) {
            setState(() {
              _trailPoints = rawTrail
                  .where((p) => p['latitude'] is num && p['longitude'] is num)
                  .map((p) => LatLng((p['latitude'] as num).toDouble(), (p['longitude'] as num).toDouble()))
                  .toList();
            });
          }
        });
      }
      final lat = (focused['latitude'] as num?)?.toDouble();
      final lng = (focused['longitude'] as num?)?.toDouble();
      if (lat != null && lng != null) {
        final next = LatLng(lat, lng);
        if ((next.latitude - _toLatLng.latitude).abs() > 1e-6 ||
            (next.longitude - _toLatLng.longitude).abs() > 1e-6) {
          _fromLatLng = _currentLatLng;
          _toLatLng = next;
          if (_trailPoints.isEmpty ||
              (_trailPoints.last.latitude - next.latitude).abs() > 1e-5 ||
              (_trailPoints.last.longitude - next.longitude).abs() > 1e-5) {
            _trailPoints = [..._trailPoints, next];
          }
          _markerAnimCtrl.forward(from: 0);
          if (_followSelected) {
            try {
              _mapController.move(next, _zoom);
            } catch (_) {}
          }
          if (_lastReverseAt == null || DateTime.now().difference(_lastReverseAt!).inSeconds >= 12) {
            _lastReverseAt = DateTime.now();
            LiveLocationService.instance.reverseGeocode(lat, lng).then((addr) {
              if (mounted) {
                setState(() => _resolvedArea = (addr['subtitle'] ?? addr['title'])?.toString());
              }
            });
          }
        }
      }
    }
    setState(() {});
  }

  Map<String, dynamic>? _resolveFocusedSession() {
    final sessions = LiveLocationService.instance.getSessionsForChat(widget.chatId);
    if (sessions.isEmpty) return null;
    if (_selectedSessionId != null) {
      final match = sessions.where((s) => (s['id'] ?? s['sessionId']) == _selectedSessionId);
      if (match.isNotEmpty) return match.first;
    }
    return sessions.first;
  }

  @override
  void dispose() {
    LiveLocationService.instance.removeListener(_onServiceUpdated);
    _tickTimer?.cancel();
    _syncTimer?.cancel();
    _markerAnimCtrl.dispose();
    _mapController.dispose();
    super.dispose();
  }

  String _formatRemaining(DateTime? exp) {
    if (exp == null) return 'Ended';
    final diff = exp.difference(DateTime.now());
    if (diff.isNegative || diff.inSeconds <= 0) return 'Expired';
    if (diff.inHours >= 1) {
      final m = diff.inMinutes.remainder(60);
      return '${diff.inHours}h ${m}m left';
    }
    if (diff.inMinutes >= 1) {
      return '${diff.inMinutes}m ${diff.inSeconds.remainder(60)}s left';
    }
    return '${diff.inSeconds}s left';
  }

  String _formatUpdatedAgo(String? iso) {
    if (iso == null) return 'Just now';
    final dt = DateTime.tryParse(iso)?.toLocal();
    if (dt == null) return 'Just now';
    final diff = DateTime.now().difference(dt);
    if (diff.inSeconds < 10) return 'Updated just now';
    if (diff.inMinutes < 1) return 'Updated ${diff.inSeconds}s ago';
    if (diff.inHours < 1) return 'Updated ${diff.inMinutes}m ago';
    return 'Updated ${diff.inHours}h ago';
  }

  Future<void> _openInExternalMaps(double lat, double lng) async {
    final uri = Uri.parse('https://www.google.com/maps/search/?api=1&query=$lat,$lng');
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthProvider>(context, listen: false);
    final myUserId = auth.user?['id']?.toString() ?? '';
    final sessions = widget.isLiveMode
        ? LiveLocationService.instance.getSessionsForChat(widget.chatId)
        : const <Map<String, dynamic>>[];

    final focused = _resolveFocusedSession();
    final activeLat = focused != null
        ? ((focused['latitude'] as num?)?.toDouble() ?? _currentLatLng.latitude)
        : _currentLatLng.latitude;
    final activeLng = focused != null
        ? ((focused['longitude'] as num?)?.toDouble() ?? _currentLatLng.longitude)
        : _currentLatLng.longitude;
    final activeAcc = focused != null
        ? (focused['accuracy'] as num?)?.toDouble()
        : widget.initialAccuracy;
    final activeSenderId = focused?['userId']?.toString();
    final activeSenderName =
        (focused?['user']?['username'] ?? widget.senderName ?? 'Participant').toString();
    final activeExpiresAt = focused != null && focused['expiresAt'] != null
        ? DateTime.tryParse(focused['expiresAt'].toString())
        : widget.expiresAt;
    final isCurrentlyLive = widget.isLiveMode &&
        (focused != null ||
            (!widget.isEnded && activeExpiresAt != null && activeExpiresAt.isAfter(DateTime.now())));
    final amISharingFocused = focused != null && activeSenderId == myUserId;

    final markers = <Marker>[];
    final circles = <CircleMarker>[];

    if (sessions.isNotEmpty) {
      for (final s in sessions) {
        final sid = (s['id'] ?? s['sessionId'] ?? '').toString();
        final sLat = (s['latitude'] as num?)?.toDouble();
        final sLng = (s['longitude'] as num?)?.toDouble();
        if (sLat == null || sLng == null) continue;
        final isFocused = (focused?['id'] ?? focused?['sessionId']) == sid;
        final pos = isFocused ? _currentLatLng : LatLng(sLat, sLng);
        final acc = (s['accuracy'] as num?)?.toDouble();
        final uname = (s['user']?['username'] ?? 'User').toString();
        final avatarUrl = ApiService.getMediaUrl(s['user']?['avatarUrl']?.toString());

        if (acc != null && acc > 0 && acc < 1500) {
          circles.add(CircleMarker(
            point: pos,
            radius: acc,
            useRadiusInMeter: true,
            color: AppTheme.primaryColor.withValues(alpha: 0.14),
            borderColor: AppTheme.primaryColor.withValues(alpha: 0.55),
            borderStrokeWidth: 1.5,
          ));
        }

        markers.add(
          Marker(
            point: pos,
            width: 58,
            height: 64,
            child: GestureDetector(
              onTap: () {
                setState(() {
                  _selectedSessionId = sid;
                  _followSelected = true;
                  _fromLatLng = pos;
                  _toLatLng = pos;
                  _currentLatLng = pos;
                });
                _mapController.move(pos, _zoom);
              },
              child: _AvatarMapPin(
                name: uname,
                avatarUrl: avatarUrl,
                isLive: true,
                isSelected: isFocused,
              ),
            ),
          ),
        );
      }
    } else {
      final point = LatLng(activeLat, activeLng);
      if (activeAcc != null && activeAcc > 0 && activeAcc < 1500) {
        circles.add(CircleMarker(
          point: point,
          radius: activeAcc,
          useRadiusInMeter: true,
          color: AppTheme.primaryColor.withValues(alpha: 0.14),
          borderColor: AppTheme.primaryColor.withValues(alpha: 0.55),
          borderStrokeWidth: 1.5,
        ));
      }
      markers.add(
        Marker(
          point: point,
          width: 58,
          height: 64,
          child: _AvatarMapPin(
            name: activeSenderName,
            avatarUrl: ApiService.getMediaUrl(widget.senderAvatar),
            isLive: isCurrentlyLive,
            isSelected: true,
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: AppTheme.backgroundColor,
      appBar: AppBar(
        backgroundColor: AppTheme.surfaceColor,
        foregroundColor: AppTheme.textPrimary,
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.isLiveMode ? 'Live Location' : (widget.initialTitle ?? 'Location'),
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
            ),
            Text(
              widget.chatName,
              style: TextStyle(fontSize: 12, color: AppTheme.textSecondary),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Open in Maps',
            icon: const Icon(Icons.directions_rounded),
            onPressed: () => _openInExternalMaps(activeLat, activeLng),
          ),
        ],
      ),
      body: Stack(
        children: [
          FlutterMap(
            mapController: _mapController,
            options: MapOptions(
              initialCenter: LatLng(activeLat, activeLng),
              initialZoom: _zoom,
              minZoom: 3,
              maxZoom: 19,
              onPositionChanged: (camera, hasGesture) {
                if (hasGesture) {
                  _followSelected = false;
                }
                _zoom = camera.zoom;
              },
            ),
            children: [
              TileLayer(
                urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                userAgentPackageName: 'com.dolsyx.mobile_app',
                tileBuilder: Provider.of<ThemeProvider>(context).currentTheme.isDark
                    ? (context, tileWidget, tile) => ColorFiltered(
                          colorFilter: const ColorFilter.matrix(<double>[
                            -0.88, 0.0, 0.0, 0.0, 232.0,
                            0.0, -0.86, 0.0, 0.0, 236.0,
                            0.0, 0.0, -0.82, 0.0, 244.0,
                            0.0, 0.0, 0.0, 1.0, 0.0,
                          ]),
                          child: tileWidget,
                        )
                    : null,
              ),
              if (_trailPoints.length >= 2)
                PolylineLayer(
                  polylines: [
                    Polyline(
                      points: _trailPoints,
                      color: const Color(0xFF00A884),
                      strokeWidth: 4.0,
                    ),
                  ],
                ),
              if (circles.isNotEmpty) CircleLayer(circles: circles),
              MarkerLayer(markers: markers),
            ],
          ),

          // Zoom + Recenter Controls
          Positioned(
            right: 14,
            top: 16,
            child: Column(
              children: [
                _MapControlBtn(
                  icon: Icons.add,
                  onTap: () {
                    final next = (_zoom + 1).clamp(3.0, 19.0);
                    _mapController.move(_mapController.camera.center, next);
                    setState(() => _zoom = next);
                  },
                ),
                const SizedBox(height: 8),
                _MapControlBtn(
                  icon: Icons.remove,
                  onTap: () {
                    final next = (_zoom - 1).clamp(3.0, 19.0);
                    _mapController.move(_mapController.camera.center, next);
                    setState(() => _zoom = next);
                  },
                ),
                const SizedBox(height: 8),
                _MapControlBtn(
                  icon: Icons.my_location_rounded,
                  highlight: _followSelected,
                  onTap: () {
                    setState(() => _followSelected = true);
                    _mapController.move(LatLng(activeLat, activeLng), 16.5);
                  },
                ),
              ],
            ),
          ),

          // Bottom Info & Multi-Participant Live Drawer
          Positioned(
            left: 12,
            right: 12,
            bottom: 16,
            child: SafeArea(
              top: false,
              child: Material(
                elevation: 10,
                borderRadius: BorderRadius.circular(20),
                color: AppTheme.surfaceColor,
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (sessions.length > 1) ...[
                        SizedBox(
                          height: 44,
                          child: ListView.separated(
                            scrollDirection: Axis.horizontal,
                            itemCount: sessions.length,
                            separatorBuilder: (_, __) => const SizedBox(width: 8),
                            itemBuilder: (_, idx) {
                              final s = sessions[idx];
                              final sid = (s['id'] ?? s['sessionId'] ?? '').toString();
                              final selected = sid == (focused?['id'] ?? focused?['sessionId']);
                              final uname = (s['user']?['username'] ?? 'User').toString();
                              return ChoiceChip(
                                label: Text(uname),
                                selected: selected,
                                onSelected: (_) {
                                  final sLat = (s['latitude'] as num?)?.toDouble();
                                  final sLng = (s['longitude'] as num?)?.toDouble();
                                  setState(() {
                                    _selectedSessionId = sid;
                                    _followSelected = true;
                                    if (sLat != null && sLng != null) {
                                      _fromLatLng = LatLng(sLat, sLng);
                                      _toLatLng = _fromLatLng;
                                      _currentLatLng = _fromLatLng;
                                      _mapController.move(_fromLatLng, _zoom);
                                    }
                                  });
                                },
                              );
                            },
                          ),
                        ),
                        const SizedBox(height: 10),
                      ],
                      Row(
                        children: [
                          CircleAvatar(
                            radius: 20,
                            backgroundColor: AppTheme.primaryColor.withValues(alpha: 0.16),
                            backgroundImage: (focused?['user']?['avatarUrl'] ?? widget.senderAvatar) != null &&
                                    ApiService.getMediaUrl(
                                      (focused?['user']?['avatarUrl'] ?? widget.senderAvatar)?.toString(),
                                    ).isNotEmpty
                                ? NetworkImage(
                                    ApiService.getMediaUrl(
                                      (focused?['user']?['avatarUrl'] ?? widget.senderAvatar)?.toString(),
                                    ),
                                  )
                                : null,
                            child: Text(
                              activeSenderName.isNotEmpty ? activeSenderName[0].toUpperCase() : 'U',
                              style: TextStyle(color: AppTheme.primaryColor, fontWeight: FontWeight.bold),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Flexible(
                                      child: Text(
                                        activeSenderName,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          color: AppTheme.textPrimary,
                                          fontWeight: FontWeight.w700,
                                          fontSize: 15,
                                        ),
                                      ),
                                    ),
                                    if (widget.isLiveMode) ...[
                                      const SizedBox(width: 8),
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                        decoration: BoxDecoration(
                                          color: isCurrentlyLive
                                              ? const Color(0xFF00A884).withValues(alpha: 0.18)
                                              : Colors.redAccent.withValues(alpha: 0.15),
                                          borderRadius: BorderRadius.circular(20),
                                        ),
                                        child: Text(
                                          isCurrentlyLive
                                              ? _formatRemaining(activeExpiresAt)
                                              : 'Ended',
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w600,
                                            color: isCurrentlyLive
                                                ? const Color(0xFF00A884)
                                                : Colors.redAccent,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ],
                                ),
                                const SizedBox(height: 3),
                                if (_resolvedArea != null && _resolvedArea!.isNotEmpty)
                                  Text(
                                    _resolvedArea!,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 12.5,
                                      color: AppTheme.textPrimary,
                                      fontWeight: FontWeight.w500,
                                    ),
                                  ),
                                Text(
                                  [
                                    if (widget.isLiveMode)
                                      _formatUpdatedAgo(focused?['lastUpdatedAt']?.toString()),
                                    if (activeAcc != null) 'Accuracy ±${activeAcc.round()}m',
                                    if (focused?['speed'] is num && (focused!['speed'] as num) > 0.5)
                                      '${((focused['speed'] as num) * 3.6).toStringAsFixed(0)} km/h',
                                  ].join(' • '),
                                  style: TextStyle(fontSize: 12, color: AppTheme.textSecondary),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () => _openInExternalMaps(activeLat, activeLng),
                              icon: const Icon(Icons.near_me_rounded, size: 18),
                              label: const Text('Get Directions'),
                            ),
                          ),
                          if (amISharingFocused && isCurrentlyLive) ...[
                            const SizedBox(width: 10),
                            Expanded(
                              child: ElevatedButton.icon(
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: Colors.redAccent,
                                  foregroundColor: Colors.white,
                                ),
                                onPressed: () async {
                                  final sid = (focused['id'] ?? focused['sessionId']).toString();
                                  await LiveLocationService.instance.stopLiveLocation(sessionId: sid);
                                  if (mounted) Navigator.pop(context);
                                },
                                icon: const Icon(Icons.stop_circle_outlined, size: 18),
                                label: const Text('Stop Sharing'),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _MapControlBtn extends StatelessWidget {
  final IconData icon;
  final VoidCallback onTap;
  final bool highlight;

  const _MapControlBtn({
    required this.icon,
    required this.onTap,
    this.highlight = false,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      elevation: 4,
      shape: const CircleBorder(),
      color: highlight ? AppTheme.primaryColor : AppTheme.surfaceColor,
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Icon(
            icon,
            size: 20,
            color: highlight ? Colors.white : AppTheme.textPrimary,
          ),
        ),
      ),
    );
  }
}

class _AvatarMapPin extends StatelessWidget {
  final String name;
  final String avatarUrl;
  final bool isLive;
  final bool isSelected;

  const _AvatarMapPin({
    required this.name,
    required this.avatarUrl,
    required this.isLive,
    required this.isSelected,
  });

  @override
  Widget build(BuildContext context) {
    final borderColor = isSelected ? const Color(0xFF00A884) : AppTheme.primaryColor;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          padding: const EdgeInsets.all(3),
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: borderColor,
            boxShadow: [
              BoxShadow(
                color: borderColor.withValues(alpha: isLive ? 0.45 : 0.25),
                blurRadius: isLive ? 10 : 4,
                spreadRadius: isLive ? 2 : 0,
              ),
            ],
          ),
          child: CircleAvatar(
            radius: 17,
            backgroundColor: AppTheme.surfaceColor,
            backgroundImage: avatarUrl.isNotEmpty ? NetworkImage(avatarUrl) : null,
            child: avatarUrl.isEmpty
                ? Text(
                    name.isNotEmpty ? name[0].toUpperCase() : 'U',
                    style: TextStyle(
                      color: AppTheme.primaryColor,
                      fontWeight: FontWeight.bold,
                      fontSize: 13,
                    ),
                  )
                : null,
          ),
        ),
        Container(
          width: 4,
          height: 8,
          decoration: BoxDecoration(
            color: borderColor,
            borderRadius: BorderRadius.circular(2),
          ),
        ),
      ],
    );
  }
}
