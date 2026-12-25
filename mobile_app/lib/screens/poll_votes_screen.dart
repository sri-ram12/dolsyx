import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../providers/auth_provider.dart';
import '../services/api_service.dart';
import '../services/poll_service.dart';
import '../theme/app_theme.dart';

class PollVotesScreen extends StatefulWidget {
  final String pollId;
  final Map<String, dynamic>? initialPoll;

  const PollVotesScreen({
    super.key,
    required this.pollId,
    this.initialPoll,
  });

  @override
  State<PollVotesScreen> createState() => _PollVotesScreenState();
}

class _PollVotesScreenState extends State<PollVotesScreen> {
  Map<String, dynamic>? _poll;
  bool _loading = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _poll = widget.initialPoll;
    _load();
  }

  Future<void> _load() async {
    try {
      final latest = await PollService.instance.getPollDetails(widget.pollId);
      if (mounted) {
        setState(() {
          _poll = latest;
          _loading = false;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = e.toString().replaceFirst('Exception: ', '');
        });
      }
    }
  }

  Future<void> _editQuestion() async {
    if (_poll == null) return;
    final ctrl = TextEditingController(text: _poll!['question']?.toString() ?? '');
    final updated = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Edit Poll Question'),
        content: TextField(
          controller: ctrl,
          maxLength: 255,
          maxLines: 3,
          minLines: 1,
          decoration: const InputDecoration(border: OutlineInputBorder()),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, ctrl.text.trim()),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    ctrl.dispose();
    if (updated == null || updated.isEmpty) return;

    setState(() => _busy = true);
    try {
      final res = await PollService.instance.editQuestion(pollId: widget.pollId, question: updated);
      if (mounted && res['poll'] is Map) {
        setState(() => _poll = Map<String, dynamic>.from(res['poll']));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _closePoll() async {
    setState(() => _busy = true);
    try {
      final res = await PollService.instance.closePoll(widget.pollId);
      if (mounted && res['poll'] is Map) {
        setState(() => _poll = Map<String, dynamic>.from(res['poll']));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _deletePoll(String scope) async {
    setState(() => _busy = true);
    try {
      await PollService.instance.deletePoll(widget.pollId, scope: scope);
      if (mounted) Navigator.pop(context, {'deleted': true});
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthProvider>(context, listen: false);
    final myId = auth.user?['id']?.toString() ?? '';
    final poll = _poll;

    final bool isCreator = poll != null && poll['creatorId']?.toString() == myId;
    final String status = (poll?['status'] ?? 'OPEN').toString().toUpperCase();
    final bool isOpen = status == 'OPEN';
    final bool canEdit = isCreator && (poll?['canEditQuestion'] == true);
    final bool isAnonymous = poll?['hideVoterIdentities'] == true;
    final List<dynamic> options = (poll?['options'] as List?) ?? const [];

    return Scaffold(
      backgroundColor: AppTheme.backgroundColor,
      appBar: AppBar(
        backgroundColor: AppTheme.surfaceColor,
        foregroundColor: AppTheme.textPrimary,
        elevation: 0,
        title: const Text('Poll Details', style: TextStyle(fontWeight: FontWeight.w700)),
        actions: [
          if (poll != null)
            PopupMenuButton<String>(
              onSelected: (v) {
                if (v == 'edit') _editQuestion();
                if (v == 'close') _closePoll();
                if (v == 'delete_everyone') _deletePoll('EVERYONE');
                if (v == 'delete_me') _deletePoll('ME');
              },
              itemBuilder: (_) => [
                if (canEdit)
                  const PopupMenuItem(value: 'edit', child: Text('Edit question (15m window)')),
                if (isCreator && isOpen)
                  const PopupMenuItem(value: 'close', child: Text('Close poll')),
                const PopupMenuItem(value: 'delete_me', child: Text('Delete poll for me')),
                if (isCreator)
                  const PopupMenuItem(
                    value: 'delete_everyone',
                    child: Text('Delete poll for everyone', style: TextStyle(color: Colors.redAccent)),
                  ),
              ],
            ),
        ],
      ),
      body: _loading && poll == null
          ? const Center(child: CircularProgressIndicator())
          : _error != null && poll == null
              ? Center(child: Text(_error!, style: TextStyle(color: AppTheme.textSecondary)))
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: AppTheme.surfaceColor,
                          borderRadius: BorderRadius.circular(18),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                                  decoration: BoxDecoration(
                                    color: (isOpen ? const Color(0xFF00A884) : Colors.orangeAccent)
                                        .withValues(alpha: 0.16),
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  child: Text(
                                    status,
                                    style: TextStyle(
                                      color: isOpen ? const Color(0xFF00A884) : Colors.orangeAccent,
                                      fontSize: 11,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                                const Spacer(),
                                Text(
                                  '${poll?['totalParticipants'] ?? 0} participants',
                                  style: TextStyle(color: AppTheme.textSecondary, fontSize: 12),
                                ),
                              ],
                            ),
                            const SizedBox(height: 10),
                            Text(
                              poll?['question']?.toString() ?? '',
                              style: TextStyle(
                                color: AppTheme.textPrimary,
                                fontSize: 18,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            if (poll?['creatorName'] != null) ...[
                              const SizedBox(height: 6),
                              Text(
                                'Created by ${poll!['creatorName']}',
                                style: TextStyle(color: AppTheme.textSecondary, fontSize: 12),
                              ),
                            ],
                            if (poll?['expiresAt'] != null) ...[
                              const SizedBox(height: 4),
                              Text(
                                'Closing: ${DateFormat('MMM d, h:mm a').format(DateTime.parse(poll!['expiresAt'].toString()).toLocal())}',
                                style: TextStyle(color: AppTheme.textSecondary, fontSize: 12),
                              ),
                            ],
                            if (isAnonymous) ...[
                              const SizedBox(height: 10),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                                decoration: BoxDecoration(
                                  color: AppTheme.primaryColor.withValues(alpha: 0.1),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Row(
                                  children: [
                                    Icon(Icons.visibility_off_rounded, size: 16, color: AppTheme.primaryColor),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Text(
                                        'Anonymous poll — voter identities are hidden',
                                        style: TextStyle(color: AppTheme.textPrimary, fontSize: 12),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),
                      if (_busy) const LinearProgressIndicator(minHeight: 2),
                      for (final raw in options) ...[
                        _OptionBreakdownCard(
                          option: Map<String, dynamic>.from(raw as Map),
                          isAnonymous: isAnonymous,
                        ),
                        const SizedBox(height: 12),
                      ],
                    ],
                  ),
                ),
    );
  }
}

class _OptionBreakdownCard extends StatelessWidget {
  final Map<String, dynamic> option;
  final bool isAnonymous;

  const _OptionBreakdownCard({required this.option, required this.isAnonymous});

  @override
  Widget build(BuildContext context) {
    final text = (option['text'] ?? option['optionText'] ?? '').toString();
    final count = (option['voteCount'] as num?)?.toInt() ?? 0;
    final pct = (option['percentage'] as num?)?.toInt() ?? 0;
    final voters = isAnonymous ? const [] : ((option['voters'] as List?) ?? const []);

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppTheme.surfaceColor,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  text,
                  style: TextStyle(
                    color: AppTheme.textPrimary,
                    fontWeight: FontWeight.w700,
                    fontSize: 15,
                  ),
                ),
              ),
              Text(
                '$count votes ($pct%)',
                style: const TextStyle(
                  color: Color(0xFF00A884),
                  fontWeight: FontWeight.w700,
                  fontSize: 13,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: LinearProgressIndicator(
              value: (pct / 100).clamp(0.0, 1.0),
              minHeight: 6,
              backgroundColor: AppTheme.backgroundColor,
              color: const Color(0xFF00A884),
            ),
          ),
          if (!isAnonymous && voters.isNotEmpty) ...[
            const SizedBox(height: 10),
            for (final v in voters)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(
                  children: [
                    CircleAvatar(
                      radius: 14,
                      backgroundColor: AppTheme.primaryColor.withValues(alpha: 0.16),
                      backgroundImage: v['avatarUrl'] != null &&
                              ApiService.getMediaUrl(v['avatarUrl'].toString()).isNotEmpty
                          ? NetworkImage(ApiService.getMediaUrl(v['avatarUrl'].toString()))
                          : null,
                      child: (v['avatarUrl'] == null ||
                              ApiService.getMediaUrl(v['avatarUrl'].toString()).isEmpty)
                          ? Text(
                              ((v['username'] ?? 'U').toString())[0].toUpperCase(),
                              style: TextStyle(
                                fontSize: 11,
                                color: AppTheme.primaryColor,
                                fontWeight: FontWeight.bold,
                              ),
                            )
                          : null,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        (v['username'] ?? 'User').toString(),
                        style: TextStyle(color: AppTheme.textPrimary, fontSize: 13),
                      ),
                    ),
                    if (v['votedAt'] != null)
                      Text(
                        DateFormat('MMM d, h:mm a').format(
                          DateTime.parse(v['votedAt'].toString()).toLocal(),
                        ),
                        style: TextStyle(color: AppTheme.textSecondary, fontSize: 11),
                      ),
                  ],
                ),
              ),
          ],
        ],
      ),
    );
  }
}
