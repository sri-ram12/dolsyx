import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';
import '../providers/theme_provider.dart';
import '../services/live_location_service.dart';
import '../theme/app_theme.dart';

class SendLocationScreen extends StatefulWidget {
  final String chatId;
  final String? targetUserId;

  const SendLocationScreen({
    super.key,
    required this.chatId,
    this.targetUserId,
  });

  @override
  State<SendLocationScreen> createState() => _SendLocationScreenState();
}

class _SendLocationScreenState extends State<SendLocationScreen> {
  final MapController _mapController = MapController();
  final TextEditingController _searchController = TextEditingController();

  Position? _gpsPosition;
  LatLng? _pinLatLng;
  String _pinTitle = 'Acquiring location...';
  String _pinAddress = 'Move map to adjust pin';
  List<Map<String, dynamic>> _nearbyPlaces = [];
  List<Map<String, dynamic>> _searchResults = [];

  bool _loadingGps = true;
  bool _loadingPlaces = false;
  bool _isSearching = false;
  bool _isMapExpanded = false;
  bool _submitting = false;
  String? _gpsError;
  Timer? _panDebounce;
  Timer? _searchDebounce;

  @override
  void initState() {
    super.initState();
    _initGps();
  }

  @override
  void dispose() {
    _panDebounce?.cancel();
    _searchDebounce?.cancel();
    _searchController.dispose();
    _mapController.dispose();
    super.dispose();
  }

  Future<void> _initGps() async {
    setState(() {
      _loadingGps = true;
      _gpsError = null;
    });
    try {
      final pos = await LiveLocationService.instance.getCurrentPosition(highAccuracy: true);
      if (!mounted) return;
      final coords = LatLng(pos.latitude, pos.longitude);
      setState(() {
        _gpsPosition = pos;
        _pinLatLng = coords;
        _loadingGps = false;
      });
      try {
        _mapController.move(coords, 16.5);
      } catch (_) {}
      await _refreshPinDetails(coords);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loadingGps = false;
        _gpsError = e.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  Future<void> _refreshPinDetails(LatLng coords) async {
    if (!mounted) return;
    setState(() => _loadingPlaces = true);
    final results = await Future.wait([
      LiveLocationService.instance.reverseGeocode(coords.latitude, coords.longitude),
      LiveLocationService.instance.getNearbyPlaces(coords.latitude, coords.longitude),
    ]);
    if (!mounted) return;
    final addr = results[0] as Map<String, dynamic>;
    final places = results[1] as List<Map<String, dynamic>>;
    setState(() {
      _pinTitle = (addr['title'] ?? 'Send this location').toString();
      _pinAddress = (addr['subtitle'] ?? addr['displayName'] ?? '${coords.latitude.toStringAsFixed(5)}, ${coords.longitude.toStringAsFixed(5)}').toString();
      _nearbyPlaces = places;
      _loadingPlaces = false;
    });
  }

  void _onMapPositionChanged(MapCamera camera, bool hasGesture) {
    if (!hasGesture) return;
    final center = camera.center;
    setState(() {
      _pinLatLng = center;
      _pinAddress = '${center.latitude.toStringAsFixed(5)}, ${center.longitude.toStringAsFixed(5)}...';
    });
    _panDebounce?.cancel();
    _panDebounce = Timer(const Duration(milliseconds: 500), () {
      _refreshPinDetails(center);
    });
  }

  void _recenterToGps() {
    if (_gpsPosition == null) {
      _initGps();
      return;
    }
    final gpsLatLng = LatLng(_gpsPosition!.latitude, _gpsPosition!.longitude);
    setState(() => _pinLatLng = gpsLatLng);
    _mapController.move(gpsLatLng, 16.5);
    _refreshPinDetails(gpsLatLng);
  }

  void _onSearchQueryChanged(String q) {
    _searchDebounce?.cancel();
    if (q.trim().length < 2) {
      setState(() => _searchResults = []);
      return;
    }
    _searchDebounce = Timer(const Duration(milliseconds: 350), () async {
      final list = await LiveLocationService.instance.searchPlaces(
        q,
        nearLat: _pinLatLng?.latitude ?? _gpsPosition?.latitude,
        nearLng: _pinLatLng?.longitude ?? _gpsPosition?.longitude,
      );
      if (mounted) {
        setState(() => _searchResults = list);
      }
    });
  }

  void _jumpToPlace(Map<String, dynamic> place) {
    final pLat = (place['latitude'] as num?)?.toDouble();
    final pLng = (place['longitude'] as num?)?.toDouble();
    if (pLat == null || pLng == null) return;
    final target = LatLng(pLat, pLng);
    setState(() {
      _isSearching = false;
      _searchController.clear();
      _searchResults = [];
      _pinLatLng = target;
      _pinTitle = (place['name'] ?? 'Selected Location').toString();
      _pinAddress = (place['address'] ?? '${pLat.toStringAsFixed(5)}, ${pLng.toStringAsFixed(5)}').toString();
    });
    _mapController.move(target, 16.8);
    _refreshPinDetails(target);
  }

  Future<void> _sendPinnedLocation({
    double? lat,
    double? lng,
    String? customTitle,
  }) async {
    final sendLat = lat ?? _pinLatLng?.latitude ?? _gpsPosition?.latitude;
    final sendLng = lng ?? _pinLatLng?.longitude ?? _gpsPosition?.longitude;
    if (sendLat == null || sendLng == null || _submitting) return;

    setState(() => _submitting = true);
    try {
      await LiveLocationService.instance.sendCurrentLocation(
        chatId: widget.chatId,
        latitude: sendLat,
        longitude: sendLng,
        accuracy: _gpsPosition?.accuracy,
        title: customTitle ?? (_pinAddress.isNotEmpty ? _pinAddress : _pinTitle),
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _showLiveTimerDialog() async {
    int selectedMinutes = 60;
    final captionCtrl = TextEditingController();
    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.surfaceColor,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.only(
            left: 18,
            right: 18,
            top: 16,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 20,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Share live location',
                style: TextStyle(
                  color: AppTheme.textPrimary,
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                'Real-time GPS tracking updates continuously as you move from place to place.',
                style: TextStyle(color: AppTheme.textSecondary, fontSize: 12),
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  for (final opt in const [(15, '15 min'), (60, '1 hour'), (480, '8 hours')])
                    Expanded(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 4),
                        child: ChoiceChip(
                          label: Center(child: Text(opt.$2)),
                          selected: selectedMinutes == opt.$1,
                          selectedColor: const Color(0xFF00A884).withValues(alpha: 0.25),
                          onSelected: (_) => setModalState(() => selectedMinutes = opt.$1),
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: captionCtrl,
                maxLength: 140,
                decoration: const InputDecoration(
                  labelText: 'Add a comment (optional)',
                  hintText: 'On my way!',
                  border: OutlineInputBorder(),
                  counterText: '',
                ),
              ),
              const SizedBox(height: 14),
              ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF00A884),
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                ),
                onPressed: () => Navigator.pop(ctx, true),
                icon: const Icon(Icons.share_location_rounded),
                label: const Text('Start Sharing', style: TextStyle(fontWeight: FontWeight.w700)),
              ),
            ],
          ),
        ),
      ),
    );

    final captionText = captionCtrl.text.trim();
    captionCtrl.dispose();
    if (confirmed != true || !mounted) return;

    setState(() => _submitting = true);
    try {
      await LiveLocationService.instance.startLiveLocation(
        chatId: widget.chatId,
        durationMinutes: selectedMinutes,
        caption: captionText.isNotEmpty ? captionText : null,
        initialPosition: _gpsPosition,
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _showRequestLocationDialog() async {
    final noteCtrl = TextEditingController();
    final send = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Request location'),
        content: TextField(
          controller: noteCtrl,
          maxLength: 140,
          decoration: const InputDecoration(
            labelText: 'Optional note',
            hintText: 'Where are you right now?',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF00A884), foregroundColor: Colors.white),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Send Request'),
          ),
        ],
      ),
    );
    final note = noteCtrl.text.trim();
    noteCtrl.dispose();
    if (send != true || !mounted) return;

    setState(() => _submitting = true);
    try {
      await LiveLocationService.instance.requestLocation(
        chatId: widget.chatId,
        targetUserId: widget.targetUserId,
        note: note,
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  IconData _categoryIcon(String category) {
    final c = category.toLowerCase();
    if (c.contains('hospital') || c.contains('clinic') || c.contains('pharmacy')) return Icons.local_hospital_rounded;
    if (c.contains('school') || c.contains('college') || c.contains('university')) return Icons.school_rounded;
    if (c.contains('restaurant') || c.contains('cafe') || c.contains('fast_food')) return Icons.restaurant_rounded;
    if (c.contains('bus') || c.contains('station') || c.contains('fuel')) return Icons.directions_transit_rounded;
    if (c.contains('shop') || c.contains('mall') || c.contains('supermarket')) return Icons.storefront_rounded;
    return Icons.place_rounded;
  }

  String _formatDistance(dynamic dist) {
    final d = (dist as num?)?.toInt();
    if (d == null) return '';
    if (d < 1000) return '$d m';
    return '${(d / 1000).toStringAsFixed(1)} km';
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Provider.of<ThemeProvider>(context).currentTheme.isDark;
    const tileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

    final screenHeight = MediaQuery.of(context).size.height;
    final mapHeight = _isMapExpanded ? screenHeight * 0.62 : screenHeight * 0.42;

    return Scaffold(
      backgroundColor: AppTheme.backgroundColor,
      appBar: AppBar(
        backgroundColor: AppTheme.surfaceColor,
        foregroundColor: AppTheme.textPrimary,
        elevation: 0,
        title: _isSearching
            ? TextField(
                controller: _searchController,
                autofocus: true,
                style: TextStyle(color: AppTheme.textPrimary, fontSize: 16),
                decoration: InputDecoration(
                  hintText: 'Search area, road, or landmark...',
                  hintStyle: TextStyle(color: AppTheme.textSecondary),
                  border: InputBorder.none,
                ),
                onChanged: _onSearchQueryChanged,
              )
            : const Text('Send location', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w600)),
        actions: [
          IconButton(
            icon: Icon(_isSearching ? Icons.close : Icons.search),
            onPressed: () {
              setState(() {
                _isSearching = !_isSearching;
                if (!_isSearching) {
                  _searchController.clear();
                  _searchResults = [];
                }
              });
            },
          ),
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: _recenterToGps,
          ),
        ],
      ),
      body: Column(
        children: [
          if (_isSearching && _searchResults.isNotEmpty)
            Container(
              constraints: const BoxConstraints(maxHeight: 240),
              color: AppTheme.surfaceColor,
              child: ListView.separated(
                shrinkWrap: true,
                itemCount: _searchResults.length,
                separatorBuilder: (_, __) => Divider(height: 1, color: AppTheme.textSecondary.withValues(alpha: 0.15)),
                itemBuilder: (_, idx) {
                  final p = _searchResults[idx];
                  return ListTile(
                    leading: Icon(_categoryIcon((p['category'] ?? '').toString()), color: const Color(0xFF00A884)),
                    title: Text((p['name'] ?? '').toString(), style: TextStyle(color: AppTheme.textPrimary, fontSize: 14, fontWeight: FontWeight.w600)),
                    subtitle: Text(
                      (p['address'] ?? '').toString(),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: AppTheme.textSecondary, fontSize: 12),
                    ),
                    trailing: Text(_formatDistance(p['distanceMeters']), style: TextStyle(color: AppTheme.textSecondary, fontSize: 11)),
                    onTap: () => _jumpToPlace(p),
                  );
                },
              ),
            ),

          // Interactive WhatsApp-style Map Panel with Drag/Pan Pin
          AnimatedContainer(
            duration: const Duration(milliseconds: 240),
            curve: Curves.easeOutCubic,
            height: mapHeight,
            width: double.infinity,
            child: _loadingGps && _pinLatLng == null
                ? Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const CircularProgressIndicator(color: Color(0xFF00A884)),
                        const SizedBox(height: 10),
                        Text('Locking GPS location...', style: TextStyle(color: AppTheme.textSecondary)),
                      ],
                    ),
                  )
                : _gpsError != null && _pinLatLng == null
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.gps_off_rounded, size: 40, color: Colors.orangeAccent),
                              const SizedBox(height: 10),
                              Text(_gpsError!, textAlign: TextAlign.center, style: TextStyle(color: AppTheme.textSecondary)),
                              const SizedBox(height: 12),
                              Wrap(
                                spacing: 10,
                                children: [
                                  ElevatedButton(onPressed: _initGps, child: const Text('Retry GPS')),
                                  OutlinedButton(onPressed: Geolocator.openAppSettings, child: const Text('Settings')),
                                ],
                              ),
                            ],
                          ),
                        ),
                      )
                    : Stack(
                        alignment: Alignment.center,
                        children: [
                          FlutterMap(
                            mapController: _mapController,
                            options: MapOptions(
                              initialCenter: _pinLatLng ?? const LatLng(0, 0),
                              initialZoom: 16.5,
                              minZoom: 3,
                              maxZoom: 19,
                              onPositionChanged: _onMapPositionChanged,
                            ),
                            children: [
                              TileLayer(
                                urlTemplate: tileUrl,
                                userAgentPackageName: 'com.dolsyx.mobile_app',
                                tileBuilder: isDark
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
                              if (_gpsPosition != null)
                                CircleLayer(
                                  circles: [
                                    CircleMarker(
                                      point: LatLng(_gpsPosition!.latitude, _gpsPosition!.longitude),
                                      radius: _gpsPosition!.accuracy.clamp(10.0, 250.0),
                                      useRadiusInMeter: true,
                                      color: const Color(0xFF4285F4).withValues(alpha: 0.18),
                                      borderColor: const Color(0xFF4285F4).withValues(alpha: 0.55),
                                      borderStrokeWidth: 1.5,
                                    ),
                                  ],
                                ),
                              MarkerLayer(
                                markers: [
                                  // Green Nearby POI dots just like WhatsApp map
                                  for (final p in _nearbyPlaces)
                                    if (p['latitude'] is num && p['longitude'] is num)
                                      Marker(
                                        point: LatLng(
                                          (p['latitude'] as num).toDouble(),
                                          (p['longitude'] as num).toDouble(),
                                        ),
                                        width: 24,
                                        height: 24,
                                        child: GestureDetector(
                                          onTap: () => _jumpToPlace(p),
                                          child: Container(
                                            decoration: BoxDecoration(
                                              color: const Color(0xFF00A884),
                                              shape: BoxShape.circle,
                                              border: Border.all(color: Colors.white, width: 1.8),
                                              boxShadow: const [BoxShadow(color: Colors.black38, blurRadius: 3)],
                                            ),
                                            child: Icon(
                                              _categoryIcon((p['category'] ?? '').toString()),
                                              size: 12,
                                              color: Colors.white,
                                            ),
                                          ),
                                        ),
                                      ),
                                  // Blue My-GPS Dot
                                  if (_gpsPosition != null)
                                    Marker(
                                      point: LatLng(_gpsPosition!.latitude, _gpsPosition!.longitude),
                                      width: 20,
                                      height: 20,
                                      child: Container(
                                        decoration: BoxDecoration(
                                          color: const Color(0xFF4285F4),
                                          shape: BoxShape.circle,
                                          border: Border.all(color: Colors.white, width: 2.5),
                                          boxShadow: const [BoxShadow(color: Colors.black45, blurRadius: 4)],
                                        ),
                                      ),
                                    ),
                                ],
                              ),
                            ],
                          ),

                          // Fixed Center Drop Pin + WhatsApp-style Floating Address Callout
                          IgnorePointer(
                            ignoring: false,
                            child: Transform.translate(
                              offset: const Offset(0, -34),
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  GestureDetector(
                                    onTap: _submitting ? null : () => _sendPinnedLocation(),
                                    child: Container(
                                      constraints: const BoxConstraints(maxWidth: 260),
                                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF1F2C34).withValues(alpha: 0.94),
                                        borderRadius: BorderRadius.circular(10),
                                        boxShadow: const [BoxShadow(color: Colors.black45, blurRadius: 10, offset: Offset(0, 4))],
                                      ),
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          const Text(
                                            'Send this location',
                                            style: TextStyle(color: Colors.white, fontSize: 13.5, fontWeight: FontWeight.w700),
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            _pinAddress,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(color: Colors.white70, fontSize: 11.5),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  const Icon(Icons.location_on, color: Color(0xFFE53935), size: 38),
                                ],
                              ),
                            ),
                          ),

                          // Top-left Expand / Collapse Map Button
                          Positioned(
                            top: 12,
                            left: 12,
                            child: _MapCornerBtn(
                              icon: _isMapExpanded ? Icons.fullscreen_exit : Icons.fullscreen,
                              onTap: () => setState(() => _isMapExpanded = !_isMapExpanded),
                            ),
                          ),

                          // Top-right Recenter GPS Button
                          Positioned(
                            top: 12,
                            right: 12,
                            child: _MapCornerBtn(
                              icon: Icons.my_location_rounded,
                              onTap: _recenterToGps,
                            ),
                          ),
                        ],
                      ),
          ),

          if (_submitting) const LinearProgressIndicator(minHeight: 2, color: Color(0xFF00A884)),

          // Bottom WhatsApp-style Actions + Nearby Places List
          Expanded(
            child: ListView(
              padding: const EdgeInsets.only(bottom: 16),
              children: [
                ListTile(
                  leading: const CircleAvatar(
                    radius: 21,
                    backgroundColor: Color(0xFF00A884),
                    child: Icon(Icons.share_location_rounded, color: Colors.white, size: 22),
                  ),
                  title: Text(
                    'Share live location',
                    style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.w600, fontSize: 16),
                  ),
                  onTap: _submitting ? null : _showLiveTimerDialog,
                ),
                ListTile(
                  leading: const CircleAvatar(
                    radius: 21,
                    backgroundColor: Color(0xFF00A884),
                    child: Icon(Icons.person_pin_circle_rounded, color: Colors.white, size: 22),
                  ),
                  title: Text(
                    'Request location',
                    style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.w600, fontSize: 16),
                  ),
                  onTap: _submitting ? null : _showRequestLocationDialog,
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 10, 16, 4),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'Nearby places',
                        style: TextStyle(color: AppTheme.textSecondary, fontSize: 13, fontWeight: FontWeight.w600),
                      ),
                      if (_loadingPlaces)
                        const SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF00A884)),
                        ),
                    ],
                  ),
                ),
                ListTile(
                  leading: CircleAvatar(
                    radius: 21,
                    backgroundColor: const Color(0xFF00A884).withValues(alpha: 0.16),
                    child: const Icon(Icons.my_location, color: Color(0xFF00A884), size: 22),
                  ),
                  title: Text(
                    'Send this location',
                    style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.w600, fontSize: 15.5),
                  ),
                  subtitle: Text(
                    _pinAddress,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: AppTheme.textSecondary, fontSize: 12.5),
                  ),
                  onTap: (_submitting || _pinLatLng == null) ? null : () => _sendPinnedLocation(),
                ),
                for (final place in _nearbyPlaces)
                  ListTile(
                    leading: CircleAvatar(
                      radius: 20,
                      backgroundColor: AppTheme.surfaceColor,
                      child: Icon(
                        _categoryIcon((place['category'] ?? '').toString()),
                        color: const Color(0xFF00A884),
                        size: 20,
                      ),
                    ),
                    title: Text(
                      (place['name'] ?? '').toString(),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.w500, fontSize: 14.5),
                    ),
                    subtitle: Text(
                      [
                        if ((place['address'] ?? '').toString().isNotEmpty) place['address'].toString(),
                        if (_formatDistance(place['distanceMeters']).isNotEmpty)
                          _formatDistance(place['distanceMeters']),
                      ].join(' • '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: AppTheme.textSecondary, fontSize: 12),
                    ),
                    trailing: IconButton(
                      tooltip: 'Preview pin on map',
                      icon: Icon(Icons.pin_drop_outlined, color: AppTheme.textSecondary, size: 19),
                      onPressed: () => _jumpToPlace(place),
                    ),
                    onTap: _submitting
                        ? null
                        : () => _sendPinnedLocation(
                              lat: (place['latitude'] as num?)?.toDouble(),
                              lng: (place['longitude'] as num?)?.toDouble(),
                              customTitle: '${place['name']}${(place['address'] ?? '').toString().isNotEmpty ? ' — ${place['address']}' : ''}',
                            ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _MapCornerBtn extends StatelessWidget {
  final IconData icon;
  final VoidCallback onTap;

  const _MapCornerBtn({required this.icon, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Material(
      elevation: 4,
      shape: const CircleBorder(),
      color: AppTheme.surfaceColor.withValues(alpha: 0.92),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Icon(icon, size: 22, color: AppTheme.textPrimary),
        ),
      ),
    );
  }
}
