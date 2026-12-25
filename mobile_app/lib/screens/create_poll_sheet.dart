import 'package:flutter/material.dart';
import '../services/poll_service.dart';
import '../theme/app_theme.dart';

class CreatePollSheet extends StatefulWidget {
  final String chatId;

  const CreatePollSheet({super.key, required this.chatId});

  @override
  State<CreatePollSheet> createState() => _CreatePollSheetState();
}

class _OptionItem {
  final String id;
  final TextEditingController controller;
  _OptionItem(this.id, String initial) : controller = TextEditingController(text: initial);
}

class _CreatePollSheetState extends State<CreatePollSheet> {
  static const int maxQuestionLen = 255;
  static const int maxOptions = 12;
  static const int maxOptionLen = 100;

  final TextEditingController _questionController = TextEditingController();
  final List<_OptionItem> _options = [
    _OptionItem('opt_0', ''),
    _OptionItem('opt_1', ''),
  ];

  bool _allowMultipleAnswers = true;
  bool _hideVoterIdentities = false;
  bool _allowAddingOptions = false;
  DateTime? _expiresAt;
  bool _submitting = false;
  int _nextKey = 2;

  @override
  void dispose() {
    _questionController.dispose();
    for (final o in _options) {
      o.controller.dispose();
    }
    super.dispose();
  }

  void _addOption() {
    if (_options.length >= maxOptions) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Maximum 12 options allowed')),
      );
      return;
    }
    setState(() {
      _options.add(_OptionItem('opt_${_nextKey++}', ''));
    });
  }

  void _removeOption(int index) {
    if (_options.length <= 2) return;
    setState(() {
      final removed = _options.removeAt(index);
      removed.controller.dispose();
    });
  }

  Future<void> _pickClosingDateTime() async {
    final now = DateTime.now();
    final pickedDate = await showDatePicker(
      context: context,
      initialDate: _expiresAt ?? now.add(const Duration(hours: 24)),
      firstDate: now,
      lastDate: now.add(const Duration(days: 90)),
    );
    if (pickedDate == null || !mounted) return;

    final pickedTime = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(_expiresAt ?? now.add(const Duration(hours: 1))),
    );
    if (pickedTime == null || !mounted) return;

    final combined = DateTime(
      pickedDate.year,
      pickedDate.month,
      pickedDate.day,
      pickedTime.hour,
      pickedTime.minute,
    );
    if (!combined.isAfter(DateTime.now())) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Closing time must be in the future')),
      );
      return;
    }
    setState(() => _expiresAt = combined);
  }

  Future<void> _submit() async {
    final question = _questionController.text.trim();
    final opts = _options
        .map((o) => o.controller.text.trim())
        .where((t) => t.isNotEmpty)
        .toList();

    if (question.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please enter a poll question')),
      );
      return;
    }
    if (question.length > maxQuestionLen) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Question cannot exceed 255 characters')),
      );
      return;
    }
    if (opts.length < 2) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please provide at least 2 options')),
      );
      return;
    }
    if (opts.length > maxOptions) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Maximum 12 options allowed')),
      );
      return;
    }

    setState(() => _submitting = true);
    try {
      await PollService.instance.createPoll(
        chatId: widget.chatId,
        question: question,
        options: opts,
        allowMultipleAnswers: _allowMultipleAnswers,
        hideVoterIdentities: _hideVoterIdentities,
        allowAddingOptions: _allowAddingOptions,
        expiresAt: _expiresAt,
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
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: Container(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(context).size.height * 0.9,
        ),
        decoration: BoxDecoration(
          color: AppTheme.surfaceColor,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        ),
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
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
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'Create Poll',
                    style: TextStyle(
                      color: AppTheme.textPrimary,
                      fontSize: 19,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  Text(
                    '${_options.length}/$maxOptions options',
                    style: TextStyle(color: AppTheme.textSecondary, fontSize: 12),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _questionController,
                maxLength: maxQuestionLen,
                maxLines: 3,
                minLines: 1,
                style: TextStyle(color: AppTheme.textPrimary),
                decoration: InputDecoration(
                  labelText: 'Question',
                  hintText: 'Ask a question...',
                  filled: true,
                  fillColor: AppTheme.backgroundColor,
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
                ),
              ),
              const SizedBox(height: 10),
              Text(
                'Options (drag handle to reorder)',
                style: TextStyle(
                  color: AppTheme.textSecondary,
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 8),
              ReorderableListView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                itemCount: _options.length,
                onReorder: (oldIndex, newIndex) {
                  setState(() {
                    if (newIndex > oldIndex) newIndex -= 1;
                    final item = _options.removeAt(oldIndex);
                    _options.insert(newIndex, item);
                  });
                },
                itemBuilder: (context, index) {
                  final item = _options[index];
                  return Padding(
                    key: ValueKey(item.id),
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Row(
                      children: [
                        ReorderableDragStartListener(
                          index: index,
                          child: Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: Icon(Icons.drag_handle_rounded, color: AppTheme.textSecondary),
                          ),
                        ),
                        Expanded(
                          child: TextField(
                            controller: item.controller,
                            maxLength: maxOptionLen,
                            style: TextStyle(color: AppTheme.textPrimary, fontSize: 14),
                            decoration: InputDecoration(
                              hintText: 'Option ${index + 1}',
                              counterText: '',
                              filled: true,
                              fillColor: AppTheme.backgroundColor,
                              contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                              border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                            ),
                          ),
                        ),
                        if (_options.length > 2)
                          IconButton(
                            icon: const Icon(Icons.close_rounded, color: Colors.redAccent, size: 20),
                            onPressed: () => _removeOption(index),
                          ),
                      ],
                    ),
                  );
                },
              ),
              if (_options.length < maxOptions)
                OutlinedButton.icon(
                  onPressed: _addOption,
                  icon: const Icon(Icons.add_rounded),
                  label: Text('Add Option (${_options.length}/$maxOptions)'),
                ),
              const SizedBox(height: 10),
              SwitchListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                title: Text('Allow multiple answers', style: TextStyle(color: AppTheme.textPrimary, fontSize: 14)),
                subtitle: Text(
                  _allowMultipleAnswers ? 'Voters can pick multiple options' : 'Single-vote mode',
                  style: TextStyle(color: AppTheme.textSecondary, fontSize: 12),
                ),
                value: _allowMultipleAnswers,
                activeColor: const Color(0xFF00A884),
                onChanged: (v) => setState(() => _allowMultipleAnswers = v),
              ),
              SwitchListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                title: Text('Hide voter identities in results', style: TextStyle(color: AppTheme.textPrimary, fontSize: 14)),
                subtitle: Text(
                  'Anonymous voting: nobody can see who voted for what',
                  style: TextStyle(color: AppTheme.textSecondary, fontSize: 12),
                ),
                value: _hideVoterIdentities,
                activeColor: const Color(0xFF00A884),
                onChanged: (v) => setState(() => _hideVoterIdentities = v),
              ),
              SwitchListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                title: Text('Allow participants to add options', style: TextStyle(color: AppTheme.textPrimary, fontSize: 14)),
                value: _allowAddingOptions,
                activeColor: const Color(0xFF00A884),
                onChanged: (v) => setState(() => _allowAddingOptions = v),
              ),
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.event_rounded),
                title: Text(
                  _expiresAt == null
                      ? 'Optional closing date & time'
                      : 'Closes ${_expiresAt!.toLocal().toString().substring(0, 16)}',
                  style: TextStyle(color: AppTheme.textPrimary, fontSize: 14),
                ),
                trailing: _expiresAt != null
                    ? IconButton(
                        icon: const Icon(Icons.clear),
                        onPressed: () => setState(() => _expiresAt = null),
                      )
                    : const Icon(Icons.chevron_right),
                onTap: _pickClosingDateTime,
              ),
              const SizedBox(height: 12),
              ElevatedButton.icon(
                onPressed: _submitting ? null : _submit,
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF00A884),
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                ),
                icon: _submitting
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Icon(Icons.poll_rounded),
                label: const Text('Create Poll', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
