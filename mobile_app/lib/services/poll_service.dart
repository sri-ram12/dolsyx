import 'dart:async';
import 'dart:convert';
import 'api_service.dart';
import 'socket_service.dart';

class PollService {
  static final PollService instance = PollService._internal();
  PollService._internal();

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

  Future<Map<String, dynamic>> createPoll({
    required String chatId,
    required String question,
    required List<String> options,
    bool allowMultipleAnswers = false,
    bool hideVoterIdentities = false,
    bool allowAddingOptions = false,
    DateTime? expiresAt,
  }) async {
    final payload = {
      'chatId': chatId,
      'question': question.trim(),
      'options': options.map((e) => e.trim()).where((e) => e.isNotEmpty).toList(),
      'allowMultipleAnswers': allowMultipleAnswers,
      'hideVoterIdentities': hideVoterIdentities,
      'allowAddingOptions': allowAddingOptions,
      if (expiresAt != null) 'expiresAt': expiresAt.toUtc().toIso8601String(),
    };

    final token = await ApiService().getToken();
    if (token == null) throw Exception('Not authenticated');

    final res = await ApiService.client.post(
      Uri.parse('${ApiService.baseUrl}/polls'),
      headers: ApiService.authHeaders(token),
      body: jsonEncode(payload),
    );
    return _decodeResponseJson(res, 'Failed to create poll');
  }

  Future<Map<String, dynamic>> votePoll({
    required String pollId,
    String? optionId,
    List<String>? optionIds,
    String action = 'TOGGLE',
  }) async {
    final socket = SocketService().socket;
    if (socket != null && socket.connected) {
      final completer = Completer<Map<String, dynamic>>();
      socket.emitWithAck(
        'poll:vote',
        {
          'pollId': pollId,
          if (optionId != null) 'optionId': optionId,
          if (optionIds != null) 'optionIds': optionIds,
          'action': action,
        },
        ack: (ack) {
          if (!completer.isCompleted) {
            if (ack is Map && ack['ok'] == true) {
              completer.complete(Map<String, dynamic>.from(ack));
            } else {
              completer.completeError(
                Exception((ack is Map ? ack['message'] : null) ?? 'Failed to vote'),
              );
            }
          }
        },
      );
      return completer.future.timeout(
        const Duration(seconds: 6),
        onTimeout: () => _votePollRest(
          pollId: pollId,
          optionId: optionId,
          optionIds: optionIds,
          action: action,
        ),
      );
    }
    return _votePollRest(
      pollId: pollId,
      optionId: optionId,
      optionIds: optionIds,
      action: action,
    );
  }

  Future<Map<String, dynamic>> _votePollRest({
    required String pollId,
    String? optionId,
    List<String>? optionIds,
    String action = 'TOGGLE',
  }) async {
    final token = await ApiService().getToken();
    if (token == null) throw Exception('Not authenticated');

    final res = await ApiService.client.post(
      Uri.parse('${ApiService.baseUrl}/polls/$pollId/vote'),
      headers: ApiService.authHeaders(token),
      body: jsonEncode({
        if (optionId != null) 'optionId': optionId,
        if (optionIds != null) 'optionIds': optionIds,
        'action': action,
      }),
    );
    return _decodeResponseJson(res, 'Failed to vote');
  }

  Future<Map<String, dynamic>> addOption({
    required String pollId,
    required String optionText,
  }) async {
    final token = await ApiService().getToken();
    if (token == null) throw Exception('Not authenticated');

    final res = await ApiService.client.post(
      Uri.parse('${ApiService.baseUrl}/polls/$pollId/options'),
      headers: ApiService.authHeaders(token),
      body: jsonEncode({'optionText': optionText.trim()}),
    );
    return _decodeResponseJson(res, 'Failed to add option');
  }

  Future<Map<String, dynamic>> editQuestion({
    required String pollId,
    required String question,
  }) async {
    final token = await ApiService().getToken();
    if (token == null) throw Exception('Not authenticated');

    final res = await ApiService.client.patch(
      Uri.parse('${ApiService.baseUrl}/polls/$pollId/question'),
      headers: ApiService.authHeaders(token),
      body: jsonEncode({'question': question.trim()}),
    );
    return _decodeResponseJson(res, 'Failed to edit question');
  }

  Future<Map<String, dynamic>> closePoll(String pollId) async {
    final token = await ApiService().getToken();
    if (token == null) throw Exception('Not authenticated');

    final res = await ApiService.client.post(
      Uri.parse('${ApiService.baseUrl}/polls/$pollId/close'),
      headers: ApiService.authHeaders(token),
    );
    return _decodeResponseJson(res, 'Failed to close poll');
  }

  Future<Map<String, dynamic>> deletePoll(String pollId, {String scope = 'EVERYONE'}) async {
    final token = await ApiService().getToken();
    if (token == null) throw Exception('Not authenticated');

    final res = await ApiService.client.delete(
      Uri.parse('${ApiService.baseUrl}/polls/$pollId?scope=$scope'),
      headers: ApiService.authHeaders(token),
    );
    return _decodeResponseJson(res, 'Failed to delete poll');
  }

  Future<Map<String, dynamic>> getPollDetails(String pollId) async {
    final token = await ApiService().getToken();
    if (token == null) throw Exception('Not authenticated');

    final res = await ApiService.client.get(
      Uri.parse('${ApiService.baseUrl}/polls/$pollId'),
      headers: ApiService.authHeaders(token),
    );
    final decoded = _decodeResponseJson(res, 'Failed to fetch poll results');
    return Map<String, dynamic>.from(decoded['poll'] ?? decoded);
  }
}
