import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';
import '../services/live_location_service.dart';
import '../theme/app_theme.dart';

class LocationPickerSheet extends StatefulWidget {
  final String chatId;
  final String? targetUserId;

  const LocationPickerSheet({
    super.key,
    required this.chatId,
    this.targetUserId,
  });

  @override
  State<LocationPickerSheet> createState() => _LocationPickerSheetState();
}

class _LocationPickerSheetState extends State<LocationPickerSheet> {
  final TextEditingController _captionController = TextEditingController();
  final TextEditingController _requestNoteController = TextEditingController();

  Position? _position;
  String? _error;
  bool _loadingGps = true;
  bool _submitting = false;
  int _selectedDurationMinutes = 15;
  int _mode = 0; // 0 = Current, 1 = Live, 2 = Request

  @override
  void initState() {
    super.initState();
    _fetchGps();
  }

  Future<void> _fetchGps() async {
    setState(() {
      _loadingGps = true;
      _error = null;
    });
    try {
      final pos = await LiveLocationService.instance.getCurrentPosition(highAccuracy: true);
      if (mounted) {
        setState(() {
          _position = pos;
          _loadingGps = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString().replaceFirst('Exception: ', '');
          _loadingGps = false;
        });
      }
    }
  }

  Future<void> _submitCurrentLocation() async {
    if (_position == null) {
      await _fetchGps();
      if (_position == null) return;
    }
    setState(() => _submitting = true);
    try {
      await LiveLocationService.instance.sendCurrentLocation(
        chatId: widget.chatId,
        latitude: _position!.latitude,
        longitude: _position!.longitude,
        accuracy: _position!.accuracy,
        title: _captionController.text.trim().isNotEmpty
            ? _captionController.text.trim()
            : 'Current Location',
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

  Future<void> _submitLiveLocation() async {
    setState(() => _submitting = true);
    try {
      await LiveLocationService.instance.startLiveLocation(
        chatId: widget.chatId,
        durationMinutes: _selectedDurationMinutes,
        caption: _captionController.text.trim().isNotEmpty
            ? _captionController.text.trim()
            : null,
        initialPosition: _position,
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

  Future<void> _submitLocationRequest() async {
    setState(() => _submitting = true);
    try {
      await LiveLocationService.instance.requestLocation(
        chatId: widget.chatId,
        targetUserId: widget.targetUserId,
        note: _requestNoteController.text.trim(),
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

  @override
  void dispose() {
    _captionController.dispose();
    _requestNoteController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;

    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: Container(
        decoration: BoxDecoration(
          color: AppTheme.surfaceColor,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        ),
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 42,
                  height: 4,
                  decoration: BoxDecoration(
                    color: AppTheme.textSecondary.withValues(alpha: 0.35),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  const Icon(Icons.location_on_rounded, color: Color(0xFF00A884)),
                  const SizedBox(width: 8),
                  Text(
                    'Share Location',
                    style: TextStyle(
                      color: AppTheme.textPrimary,
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),

              // Mode Selector Pills
              SegmentedButton<int>(
                segments: const [
                  ButtonSegment(value: 0, label: Text('Current'), icon: Icon(Icons.my_location, size: 16)),
                  ButtonSegment(value: 1, label: Text('Live'), icon: Icon(Icons.share_location, size: 16)),
                  ButtonSegment(value: 2, label: Text('Request'), icon: Icon(Icons.person_pin_circle, size: 16)),
                ],
                selected: {_mode},
                onSelectionChanged: (s) => setState(() => _mode = s.first),
              ),
              const SizedBox(height: 14),

              if (_mode != 2) ...[
                // Live Map Preview using actual device GPS
                ClipRRect(
                  borderRadius: BorderRadius.circular(16),
                  child: SizedBox(
                    height: 170,
                    child: _loadingGps
                        ? Container(
                            color: AppTheme.backgroundColor,
                            child: const Center(
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  CircularProgressIndicator(strokeWidth: 2.5),
                                  SizedBox(height: 8),
                                  Text('Acquiring GPS fix...'),
                                ],
                              ),
                            ),
                          )
                        : _error != null || _position == null
                            ? Container(
                                color: AppTheme.backgroundColor,
                                padding: const EdgeInsets.all(16),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    const Icon(Icons.gps_off_rounded, color: Colors.orangeAccent, size: 32),
                                    const SizedBox(height: 8),
                                    Text(
                                      _error ?? 'Unable to acquire GPS location',
                                      textAlign: TextAlign.center,
                                      style: TextStyle(color: AppTheme.textSecondary, fontSize: 12),
                                    ),
                                    const SizedBox(height: 8),
                                    Wrap(
                                      spacing: 8,
                                      children: [
                                        TextButton(
                                          onPressed: _fetchGps,
                                          child: const Text('Retry GPS'),
                                        ),
                                        TextButton(
                                          onPressed: Geolocator.openAppSettings,
                                          child: const Text('App Settings'),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              )
                            : Stack(
                                children: [
                                  FlutterMap(
                                    options: MapOptions(
                                      initialCenter: LatLng(_position!.latitude, _position!.longitude),
                                      initialZoom: 16,
                                      interactionOptions: const InteractionOptions(
                                        flags: InteractiveFlag.pinchZoom | InteractiveFlag.drag,
                                      ),
                                    ),
                                    children: [
                                      TileLayer(
                                        urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                                        userAgentPackageName: 'com.dolsyx.mobile_app',
                                      ),
                                      CircleLayer(
                                        circles: [
                                          CircleMarker(
                                            point: LatLng(_position!.latitude, _position!.longitude),
                                            radius: _position!.accuracy.clamp(8.0, 200.0),
                                            useRadiusInMeter: true,
                                            color: const Color(0xFF00A884).withValues(alpha: 0.16),
                                            borderColor: const Color(0xFF00A884),
                                            borderStrokeWidth: 1.5,
                                          ),
                                        ],
                                      ),
                                      MarkerLayer(
                                        markers: [
                                          Marker(
                                            point: LatLng(_position!.latitude, _position!.longitude),
                                            width: 40,
                                            height: 40,
                                            child: const Icon(
                                              Icons.location_pin,
                                              color: Color(0xFF00A884),
                                              size: 38,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                  Positioned(
                                    right: 8,
                                    bottom: 8,
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                      decoration: BoxDecoration(
                                        color: Colors.black.withValues(alpha: 0.65),
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: Text(
                                        'Accurate to ±${_position!.accuracy.round()}m',
                                        style: const TextStyle(color: Colors.white, fontSize: 11),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                  ),
                ),
                const SizedBox(height: 12),
              ],

              if (_mode == 0) ...[
                TextField(
                  controller: _captionController,
                  maxLength: 100,
                  decoration: const InputDecoration(
                    labelText: 'Location label (optional)',
                    hintText: 'e.g. Main Gate / Cafe Entrance',
                    border: OutlineInputBorder(),
                    counterText: '',
                  ),
                ),
                const SizedBox(height: 14),
                ElevatedButton.icon(
                  onPressed: (_submitting || _position == null) ? null : _submitCurrentLocation,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF00A884),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                  icon: _submitting
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : const Icon(Icons.send_rounded),
                  label: const Text('Send Your Current Location', style: TextStyle(fontWeight: FontWeight.w700)),
                ),
              ] else if (_mode == 1) ...[
                Text(
                  'Sharing duration',
                  style: TextStyle(color: AppTheme.textSecondary, fontSize: 13, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    for (final entry in const [(15, '15 min'), (60, '1 hour'), (480, '8 hours')])
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 4),
                          child: ChoiceChip(
                            label: Center(child: Text(entry.$2)),
                            selected: _selectedDurationMinutes == entry.$1,
                            onSelected: (_) => setState(() => _selectedDurationMinutes = entry.$1),
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _captionController,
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
                  onPressed: _submitting ? null : _submitLiveLocation,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF00A884),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                  icon: _submitting
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : const Icon(Icons.share_location_rounded),
                  label: const Text('Start Sharing Live Location', style: TextStyle(fontWeight: FontWeight.w700)),
                ),
              ] else ...[
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: AppTheme.primaryColor.withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Text(
                    'Send a polite location request card. The recipient chooses whether to share Current Location, Live Location, or Decline.',
                    style: TextStyle(color: AppTheme.textSecondary, fontSize: 13),
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _requestNoteController,
                  maxLength: 140,
                  decoration: const InputDecoration(
                    labelText: 'Request note (optional)',
                    hintText: 'Where have you reached?',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 12),
                ElevatedButton.icon(
                  onPressed: _submitting ? null : _submitLocationRequest,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.primaryColor,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                  icon: _submitting
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : const Icon(Icons.person_pin_circle_rounded),
                  label: const Text('Request Location', style: TextStyle(fontWeight: FontWeight.w700)),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
