import 'package:flutter/material.dart';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;
import 'package:cached_network_image/cached_network_image.dart';
import 'package:audioplayers/audioplayers.dart';
import 'dart:async';
import '../models/message.dart';
import '../theme/app_theme.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../providers/theme_provider.dart';
import '../providers/auth_provider.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:http/http.dart' as http;

import '../services/api_service.dart';
import '../screens/view_once_screen.dart';
import '../screens/forward_message_screen.dart';
import 'full_screen_image_view.dart';
import 'animated_emoji.dart';
import '../utils/e2ee/e2ee_media_cache.dart';
import '../utils/e2ee/crypto_service.dart';
import '../utils/media_size_helper.dart';
import '../services/link_preview_service.dart';
import '../models/link_preview_data.dart';
import '../services/live_location_service.dart';
import '../services/poll_service.dart';
import '../screens/live_location_map_screen.dart';
import '../screens/poll_votes_screen.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

class MessageBubble extends StatelessWidget {
  final Message message;
  final bool isMe;
  final bool isGroup;
  final Function(Message)? onSwipeReply;
  final bool showReadReceipts;
  final Function(bool isVideo)? onTapCall;
  final String? searchQuery;
  final Function(String)? onViewOnceOpened;
  final Function(String)? onTapReplyReference;

  const MessageBubble({
    super.key,
    required this.message,
    required this.isMe,
    this.isGroup = false,
    this.onSwipeReply,
    this.showReadReceipts = true,
    this.onTapCall,
    this.searchQuery,
    this.onViewOnceOpened,
    this.onTapReplyReference,
  });

  static final RegExp _urlRegex = RegExp(r'(https?://[^\s]+|www\.[^\s]+)', caseSensitive: false);

  Widget _buildMessageText(String text, Color textColor, double fontSize) {
    final trimmed = text.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}') && (trimmed.contains('"mediaUrl"') || trimmed.contains('"encryptedMedia"'))) {
      try {
        final decoded = jsonDecode(trimmed);
        if (decoded is Map && (decoded['encryptedMedia'] == true || decoded['mediaUrl'] != null)) {
          final caption = decoded['caption']?.toString() ?? '';
          if (caption.isNotEmpty) {
            return _buildMessageText(caption, textColor, fontSize);
          }
          return const SizedBox.shrink();
        }
      } catch (_) {}
    }
    if ((trimmed.startsWith('{') && (trimmed.contains('ciphertext') || trimmed.contains('e2ee'))) || (trimmed.contains(':') && trimmed.split(':').length == 3)) {
      // 0ms Synchronous Cache Hit: Render directly without FutureBuilder
      final cached = CryptoService.instance.getCachedDecryptedContent(trimmed);
      if (cached != null && cached != trimmed) {
        if (!cached.contains('ciphertext') && !cached.contains('conv_v1')) {
          return _buildMessageText(cached, textColor, fontSize);
        }
        if (cached.contains(':') && cached.split(':').length == 3) {
          return Text("Encrypted message", style: TextStyle(color: textColor.withOpacity(0.7), fontSize: fontSize, fontStyle: FontStyle.italic));
        }
        return Text(cached, style: TextStyle(color: textColor, fontSize: fontSize));
      }

      return FutureBuilder<String>(
        future: CryptoService.instance.decryptIncomingContent(
          content: trimmed,
          senderUserId: message.senderId,
          conversationId: message.conversationId,
        ),
        builder: (context, snapshot) {
          final resolvedText = snapshot.data ?? trimmed;
          if (resolvedText != trimmed && !resolvedText.contains('ciphertext') && !resolvedText.contains('conv_v1')) {
            CryptoService.instance.cachePlaintext(trimmed, resolvedText);
            return _buildMessageText(resolvedText, textColor, fontSize);
          }
          if (resolvedText.contains(':') && resolvedText.split(':').length == 3) {
            return Text("Encrypted message", style: TextStyle(color: textColor.withOpacity(0.7), fontSize: fontSize, fontStyle: FontStyle.italic));
          }
          return Text(resolvedText, style: TextStyle(color: textColor, fontSize: fontSize));
        },
      );
    }

    if (EmojiUtils.isOnlyEmojis(text)) {
      final emojiChars = text.trim().characters.toList();
      if (emojiChars.length == 1) {
        return Padding(
          padding: const EdgeInsets.symmetric(vertical: 2, horizontal: 4),
          child: AnimatedEmoji(
            emoji: emojiChars[0],
            size: 38.0,
            animateLoop: false,
          ),
        );
      } else if (emojiChars.length == 2) {
        return Padding(
          padding: const EdgeInsets.symmetric(vertical: 2, horizontal: 2),
          child: Wrap(
            spacing: 5,
            alignment: WrapAlignment.center,
            children: emojiChars.map((e) => AnimatedEmoji(
              emoji: e,
              size: 28.0,
              animateLoop: false,
            )).toList(),
          ),
        );
      } else if (emojiChars.length <= 3) {
        return Padding(
          padding: const EdgeInsets.symmetric(vertical: 2, horizontal: 2),
          child: Wrap(
            spacing: 4,
            alignment: WrapAlignment.center,
            children: emojiChars.map((e) => AnimatedEmoji(
              emoji: e,
              size: 22.0,
              animateLoop: false,
            )).toList(),
          ),
        );
      }
    }

    final matches = _urlRegex.allMatches(text);

    if (matches.isEmpty) {
      final query = searchQuery?.trim() ?? '';
      if (query.isEmpty) {
        return Text(text, style: TextStyle(color: textColor, fontSize: fontSize));
      }
      final lowerText = text.toLowerCase();
      final lowerQuery = query.toLowerCase();
      final List<TextSpan> spans = [];
      int start = 0;
      int index;
      while ((index = lowerText.indexOf(lowerQuery, start)) != -1) {
        if (index > start) {
          spans.add(TextSpan(text: text.substring(start, index), style: TextStyle(color: textColor, fontSize: fontSize)));
        }
        spans.add(TextSpan(
          text: text.substring(index, index + query.length),
          style: TextStyle(
            color: Colors.black,
            fontSize: fontSize,
            fontWeight: FontWeight.bold,
            backgroundColor: const Color(0xFFFFD700),
          ),
        ));
        start = index + query.length;
      }
      if (start < text.length) {
        spans.add(TextSpan(text: text.substring(start), style: TextStyle(color: textColor, fontSize: fontSize)));
      }
      return RichText(text: TextSpan(children: spans));
    }

    final firstUrlMatch = matches.first.group(0)!;
    final formattedUrl = firstUrlMatch.startsWith('http') ? firstUrlMatch : 'https://$firstUrlMatch';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SelectableText.rich(
          TextSpan(
            children: _buildSpansWithLinks(text, textColor, fontSize, formattedUrl),
          ),
        ),
        const SizedBox(height: 8),
        _buildLinkPreviewCard(formattedUrl),
      ],
    );
  }

  List<InlineSpan> _buildSpansWithLinks(String text, Color textColor, double fontSize, String targetUrl) {
    final urlRegex = RegExp(r'(https?://[^\s]+|www\.[^\s]+)', caseSensitive: false);
    final List<InlineSpan> spans = [];
    int start = 0;

    for (final match in urlRegex.allMatches(text)) {
      if (match.start > start) {
        spans.add(TextSpan(text: text.substring(start, match.start), style: TextStyle(color: textColor, fontSize: fontSize)));
      }
      final urlText = match.group(0)!;
      final uriStr = urlText.startsWith('http') ? urlText : 'https://$urlText';
      spans.add(
        WidgetSpan(
          child: GestureDetector(
            onTap: () async {
              final uri = Uri.tryParse(uriStr);
              if (uri != null) {
                try {
                  await launchUrl(uri, mode: LaunchMode.externalApplication);
                } catch (_) {
                  try {
                    await launchUrl(uri, mode: LaunchMode.platformDefault);
                  } catch (_) {}
                }
              }
            },
            child: Text(
              urlText,
              style: TextStyle(
                color: const Color(0xFF60A5FA),
                fontSize: fontSize,
                decoration: TextDecoration.underline,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ),
      );
      start = match.end;
    }
    if (start < text.length) {
      spans.add(TextSpan(text: text.substring(start), style: TextStyle(color: textColor, fontSize: fontSize)));
    }
    return spans;
  }

  Widget _buildLinkPreviewCard(String url) {
    return _RichLinkPreviewCard(url: url);
  }

  double _getEmojiFontSize(String text) {
    int count = text.characters.where((c) => c.trim().isNotEmpty).length;
    if (count == 1) return 38.0;
    if (count == 2) return 28.0;
    if (count == 3) return 24.0;
    return 18.0;
  }

  static Message resolveMediaPayload(Message m) {
    if ((m.mediaUrl == null || m.mediaUrl!.isEmpty) &&
        m.content.trim().startsWith('{') &&
        m.content.trim().endsWith('}')) {
      try {
        final decoded = jsonDecode(m.content.trim());
        if (decoded is Map && (decoded['encryptedMedia'] == true || decoded['mediaUrl'] != null)) {
          final isE2EE = decoded['encryptedMedia'] == true || (decoded['mediaKey'] != null && decoded['nonce'] != null);
          return m.copyWith(
            content: decoded['caption']?.toString() ?? '',
            mediaUrl: decoded['mediaUrl']?.toString(),
            mediaType: decoded['mediaType']?.toString() ?? 'IMAGE',
            mediaKey: decoded['mediaKey']?.toString(),
            nonce: decoded['nonce']?.toString(),
            isE2EEMedia: isE2EE,
          );
        }
      } catch (_) {}
    }
    return m;
  }

  @override
  Widget build(BuildContext context) {
    final message = resolveMediaPayload(this.message);
    final bool isSystem = message.mediaType == 'SYSTEM' ||
        message.senderId == 'system' ||
        message.content.startsWith('SYSTEM:') ||
        message.content.endsWith('left the group') ||
        message.content.contains(' added ') ||
        message.content.contains(' removed ') ||
        message.content.endsWith('joined the group') ||
        message.content.endsWith('created group');

    if (isSystem) {
      final cleanText = message.content.replaceFirst('SYSTEM:', '').trim();
      return RepaintBoundary(
        child: Center(
        child: Container(
          margin: const EdgeInsets.symmetric(vertical: 6, horizontal: 24),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 5),
          decoration: BoxDecoration(
            color: const Color(0xFF182229),
            borderRadius: BorderRadius.circular(8),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withOpacity(0.2),
                blurRadius: 2,
                offset: const Offset(0, 1),
              ),
            ],
          ),
          child: Text(
            cleanText,
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: Color(0xFF8696A0),
              fontSize: 12.5,
              fontWeight: FontWeight.w500,
            ),
          ),
        ),
      ));
    }

    final bool isSticker = message.mediaType == 'STICKER';
    final bool isGif = message.mediaType == 'GIF';
    final bool isDoc = message.mediaType == 'DOCUMENT' || message.mediaType == 'FILE' || (message.mediaUrl != null && RegExp(r'\.(pdf|docx?|xlsx?|pptx?|txt|zip|rar|apk|csv)($|\?)', caseSensitive: false).hasMatch(message.mediaUrl!));

    final bool isOnlyImage = (message.mediaUrl != null &&
        message.mediaUrl!.isNotEmpty &&
        (message.mediaType == 'IMAGE' || message.mediaType == 'VIDEO' || isSticker || isGif) &&
        message.content.isEmpty) || message.mediaType == 'POLL';

    final bool isMediaMessage = (message.mediaUrl != null && message.mediaUrl!.isNotEmpty) ||
        isDoc ||
        message.mediaType == 'IMAGE' ||
        message.mediaType == 'VIDEO' ||
        message.mediaType == 'AUDIO' ||
        message.mediaType == 'POLL' ||
        isSticker ||
        isGif ||
        _urlRegex.hasMatch(message.content);

    final imageSize = MediaQuery.of(context).size.width * 0.75;
    
    final bool emojiOnly = message.mediaUrl == null && EmojiUtils.isOnlyEmojis(message.content) && EmojiUtils.emojiCount(message.content) <= 3;
    final themeProvider = Provider.of<ThemeProvider>(context);
    final activeTheme = themeProvider.currentTheme;
    final double userFontSize = themeProvider.currentFontSize;
    final double fontSize = emojiOnly ? _getEmojiFontSize(message.content) : userFontSize;

    final Color senderTextColor = activeTheme.bubbleSender.computeLuminance() > 0.5 ? Colors.black87 : Colors.white;
    final Color receiverTextColor = activeTheme.bubbleReceiver.computeLuminance() > 0.5 ? Colors.black87 : Colors.white;
    final Color textColor = isMe ? senderTextColor : receiverTextColor;
    final Color secondaryTextColor = textColor.withOpacity(0.7);

    // Forward button for media / documents / polls / stickers / links (frame_0026s.jpg, frame_0223s.jpg)
    Widget? forwardButton;
    if (isMediaMessage && !message.isDeleted) {
      forwardButton = GestureDetector(
        onTap: () {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => ForwardMessageScreen(messages: [message]),
            ),
          );
        },
        child: Container(
          padding: const EdgeInsets.all(7),
          decoration: BoxDecoration(
            color: Colors.black.withOpacity(0.35),
            shape: BoxShape.circle,
          ),
          child: Transform.flip(
            flipX: true,
            child: const Icon(
              Icons.reply,
              size: 18,
              color: Colors.white70,
            ),
          ),
        ),
      );
    }

    if (message.isDeleted) {
      final deletedWidget = Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        decoration: BoxDecoration(
          color: isMe ? AppTheme.bubbleSender.withOpacity(0.5) : AppTheme.bubbleReceiver.withOpacity(0.5),
          borderRadius: BorderRadius.circular(16).copyWith(
            bottomRight: isMe ? const Radius.circular(4) : const Radius.circular(16),
            bottomLeft: !isMe ? const Radius.circular(4) : const Radius.circular(16),
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.block, size: 14, color: secondaryTextColor),
            const SizedBox(width: 6),
            Text(
              'This message was deleted',
              style: TextStyle(
                color: secondaryTextColor,
                fontStyle: FontStyle.italic,
                fontSize: userFontSize,
              ),
            ),
          ],
        ),
      );
      return _wrapSwipeable(context, deletedWidget);
    }

    if (message.mediaType == 'CALL_LOG') {
      return _wrapSwipeable(context, _buildCallLogBubble(context));
    }

    if (message.mediaType == 'LOCATION_REQUEST') {
      return _wrapSwipeable(context, _buildLocationRequestBubble(context));
    }

    if (message.mediaType == 'LOCATION' || message.latitude != null) {
      return _wrapSwipeable(context, _buildLocationBubble(context));
    }

    Widget bubbleContent = Stack(
      clipBehavior: Clip.none,
      children: [
        Container(
              margin: EdgeInsets.only(bottom: themeProvider.displayDensity == 'compact' ? 4 : 8),
              padding: isOnlyImage || isSticker || emojiOnly
                  ? EdgeInsets.zero
                  : EdgeInsets.symmetric(horizontal: 16, vertical: themeProvider.bubbleVerticalPadding),
              decoration: BoxDecoration(
                color: isOnlyImage || emojiOnly || isSticker ? Colors.transparent : (isMe ? activeTheme.bubbleSender : activeTheme.bubbleReceiver),
                borderRadius: BorderRadius.circular(16).copyWith(
                  bottomRight: isMe ? const Radius.circular(4) : const Radius.circular(16),
                  bottomLeft: !isMe ? const Radius.circular(4) : const Radius.circular(16),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (isGroup && !isMe && message.sender != null && message.sender!['username'] != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 4.0),
                      child: Text(
                        message.sender!['username'],
                        style: TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 13,
                          color: AppTheme.primaryColor,
                        ),
                      ),
                    ),
                  if (message.isForwarded)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 4.0),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.forward, size: 12, color: secondaryTextColor),
                          const SizedBox(width: 4),
                          Text(
                            'Forwarded',
                            style: TextStyle(
                              fontStyle: FontStyle.italic,
                              fontSize: 12,
                              color: secondaryTextColor,
                            ),
                          ),
                        ],
                      ),
                    ),
                  if (message.parentMessage != null)
                    GestureDetector(
                      onTap: () {
                        final parentId = (message.parentMessage!['id'] ?? message.parentMessage!['_id'])?.toString();
                        if (parentId != null && onTapReplyReference != null) {
                          onTapReplyReference!(parentId);
                        }
                      },
                      child: Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: Colors.black12,
                          borderRadius: BorderRadius.circular(8),
                          border: Border(left: BorderSide(color: isMe ? Colors.white : AppTheme.primaryColor, width: 4)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              _getQuotedSenderName(message.parentMessage),
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 12,
                                color: textColor,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              _getQuotedContentText(message.parentMessage),
                              style: TextStyle(
                                fontSize: 13,
                                color: secondaryTextColor,
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ],
                        ),
                      ),
                    ),
                  if (message.isViewOnce)
                    GestureDetector(
                      onTap: () {
                        if (message.isViewed || message.mediaUrl == null) return;
                        if (!isMe) {
                          Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (ctx) => ViewOnceScreen(
                                message: message,
                                onViewed: (msgId) {
                                  if (onViewOnceOpened != null) {
                                    onViewOnceOpened!(msgId);
                                  }
                                },
                              ),
                            ),
                          );
                        } else {
                          // Sender cannot view it again
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('You cannot view your own view once media')),
                          );
                        }
                      },
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 4),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Container(
                              padding: const EdgeInsets.all(6),
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                border: Border.all(color: message.isViewed ? Colors.grey : AppTheme.primaryColor, width: 2),
                              ),
                              child: Text(
                                '1',
                                style: TextStyle(
                                  color: message.isViewed ? Colors.grey : AppTheme.primaryColor,
                                  fontWeight: FontWeight.bold,
                                  fontSize: 13,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Text(
                              message.isViewed ? 'Opened' : (message.mediaType == 'VIDEO' ? 'View Once Video' : 'View Once Photo'),
                              style: TextStyle(
                                color: message.isViewed ? secondaryTextColor : textColor,
                                fontWeight: FontWeight.w600,
                                fontSize: 15,
                              ),
                            ),
                          ],
                        ),
                      ),
                    )
                  // 🟢 Location Message rendering
                  else if (message.mediaType == 'LOCATION' || message.latitude != null)
                    Container(
                      width: 220,
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: isMe ? Colors.white10 : Colors.black12,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(
                                message.isLiveLocation ? Icons.my_location : Icons.location_on,
                                color: Colors.redAccent,
                                size: 22,
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  message.isLiveLocation ? 'Live Location' : (message.locationTitle ?? 'Location Share'),
                                  style: TextStyle(color: textColor, fontWeight: FontWeight.bold, fontSize: 14),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'Lat: ${message.latitude?.toStringAsFixed(4) ?? '0'}, Long: ${message.longitude?.toStringAsFixed(4) ?? '0'}',
                            style: TextStyle(color: secondaryTextColor, fontSize: 12),
                          ),
                          if (message.isLiveLocation && message.liveExpiresAt != null) ...[
                            const SizedBox(height: 4),
                            Text(
                              message.isLiveEnded ? 'Live sharing ended' : 'Sharing live location',
                              style: const TextStyle(color: Colors.greenAccent, fontSize: 11, fontWeight: FontWeight.w500),
                            ),
                          ],
                        ],
                      ),
                    )
                  // Interactive Poll Message
                  else if (message.mediaType == 'POLL' || message.content.contains('"question":') || message.content.contains('"mediaType":"POLL"'))
                    _InteractivePollCard(
                      message: message,
                      isMe: isMe,
                    )
                  else if (message.mediaUrl != null && message.mediaUrl!.isNotEmpty) ...[
                    if (message.mediaType == 'IMAGE')
                      GestureDetector(
                        onTap: () {
                          if (message.mediaUrl != null && message.mediaUrl!.isNotEmpty) {
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (ctx) => FullScreenImageView(
                                  imageUrl: message.mediaUrl!,
                                  isChatMedia: true,
                                  senderName: isMe ? 'You' : (message.sender?['username'] ?? message.sender?['name'] ?? 'Contact'),
                                  timestamp: message.createdAt,
                                  message: message,
                                ),
                              ),
                            );
                          }
                        },
                        child: Stack(
                          alignment: Alignment.center,
                          children: [
                            ClipRRect(
                              borderRadius: BorderRadius.circular(isOnlyImage ? 16 : 8).copyWith(
                                bottomRight: (isMe && isOnlyImage) ? const Radius.circular(4) : null,
                                bottomLeft: (!isMe && isOnlyImage) ? const Radius.circular(4) : null,
                              ),
                              child: (message.mediaUrl != null &&
                                      (message.mediaUrl!.startsWith('/data/') || message.mediaUrl!.startsWith('/storage/') || message.mediaUrl!.startsWith('file://')) &&
                                      File(message.mediaUrl!.replaceFirst('file://', '')).existsSync())
                                  ? Image.file(
                                      File(message.mediaUrl!),
                                      width: imageSize,
                                      fit: BoxFit.cover,
                                    )
                                  : (message.isE2EEMedia && message.mediaKey != null && message.mediaUrl != null)
                                      ? FutureBuilder<File?>(
                                          future: E2EEMediaCache.getOrDownloadDecryptedMedia(
                                            mediaUrl: message.mediaUrl!,
                                            mediaKey: message.mediaKey,
                                            nonce: message.nonce,
                                            mediaType: message.mediaType,
                                          ),
                                          builder: (ctx, snap) {
                                            if (snap.connectionState == ConnectionState.done && snap.data != null) {
                                              return Image.file(snap.data!, width: imageSize, fit: BoxFit.cover);
                                            }
                                            final isDone = snap.connectionState == ConnectionState.done;
                                            if (isDone && snap.data == null && message.mediaUrl != null && !message.mediaUrl!.endsWith('.enc')) {
                                              return CachedNetworkImage(
                                                imageUrl: ApiService.getMediaUrl(message.mediaUrl),
                                                width: imageSize,
                                                fit: BoxFit.cover,
                                                memCacheWidth: 600,
                                                memCacheHeight: 600,
                                              );
                                            }
                                            Widget placeholderContent;
                                            if (message.thumbnail != null && message.thumbnail!.isNotEmpty) {
                                              try {
                                                final thumbBytes = base64Decode(message.thumbnail!);
                                                placeholderContent = Stack(
                                                  fit: StackFit.expand,
                                                  children: [
                                                    ImageFiltered(
                                                      imageFilter: ui.ImageFilter.blur(sigmaX: 10, sigmaY: 10),
                                                      child: Image.memory(
                                                        thumbBytes,
                                                        width: imageSize,
                                                        height: imageSize * 0.75,
                                                        fit: BoxFit.cover,
                                                      ),
                                                    ),
                                                    Container(color: Colors.black26),
                                                    Center(
                                                      child: isDone && snap.data == null
                                                          ? const Icon(Icons.broken_image_rounded, color: Colors.grey, size: 36)
                                                          : _MediaDownloadPill(
                                                              fileSize: message.fileSize,
                                                              mediaUrl: message.mediaUrl,
                                                              isDownloading: !isDone,
                                                            ),
                                                    ),
                                                  ],
                                                );
                                              } catch (_) {
                                                placeholderContent = Center(
                                                  child: isDone && snap.data == null
                                                      ? const Icon(Icons.broken_image_rounded, color: Colors.grey, size: 36)
                                                      : _MediaDownloadPill(
                                                          fileSize: message.fileSize,
                                                          mediaUrl: message.mediaUrl,
                                                          isDownloading: !isDone,
                                                        ),
                                                );
                                              }
                                            } else {
                                              placeholderContent = Center(
                                                child: isDone && snap.data == null
                                                    ? const Icon(Icons.broken_image_rounded, color: Colors.grey, size: 36)
                                                    : _MediaDownloadPill(
                                                        fileSize: message.fileSize,
                                                        mediaUrl: message.mediaUrl,
                                                        isDownloading: !isDone,
                                                      ),
                                              );
                                            }

                                            return Container(
                                              width: imageSize,
                                              height: imageSize * 0.75,
                                              color: Colors.black26,
                                              child: placeholderContent,
                                            );
                                          },
                                        )
                                      : CachedNetworkImage(
                                          imageUrl: ApiService.getMediaUrl(message.mediaUrl),
                                          width: imageSize,
                                          fit: BoxFit.cover,
                                          memCacheWidth: 600,
                                          memCacheHeight: 600,
                                          placeholder: (context, url) => Container(
                                            width: imageSize,
                                            height: imageSize * 0.75,
                                            color: Colors.black26,
                                            child: Center(
                                              child: _MediaDownloadPill(
                                                fileSize: message.fileSize,
                                                mediaUrl: message.mediaUrl,
                                                isDownloading: true,
                                              ),
                                            ),
                                          ),
                                          errorWidget: (context, url, error) => Container(
                                            width: imageSize,
                                            height: 140,
                                            color: Colors.black26,
                                            child: const Icon(Icons.broken_image_rounded, size: 44, color: Colors.grey),
                                          ),
                                        ),
                            ),
                            // 🟢 WhatsApp In-Bubble Download/Upload Pill
                            if (message.isPending)
                              _MediaDownloadPill(
                                fileSize: message.fileSize,
                                mediaUrl: message.mediaUrl,
                                isDownloading: true,
                              ),
                            if (isOnlyImage)
                              Positioned(
                                bottom: 6,
                                right: 6,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                                  decoration: BoxDecoration(
                                    color: Colors.black.withOpacity(0.55),
                                    borderRadius: BorderRadius.circular(10),
                                  ),
                                  child: _buildReadReceiptInfo(Colors.white),
                                ),
                              ),
                          ],
                        ),
                      )
                      else if (message.mediaType == 'VIDEO')
                        GestureDetector(
                          onTap: () {
                            if (message.mediaUrl != null && message.mediaUrl!.isNotEmpty) {
                              if (message.isViewOnce) {
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                    builder: (ctx) => ViewOnceScreen(
                                      message: message,
                                      onViewed: (_) {},
                                    ),
                                  ),
                                );
                              } else {
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                    builder: (ctx) => FullScreenImageView(
                                      imageUrl: message.mediaUrl!,
                                      isChatMedia: true,
                                      senderName: isMe ? 'You' : (message.sender?['username'] ?? message.sender?['name'] ?? 'Contact'),
                                      timestamp: message.createdAt,
                                      message: message,
                                    ),
                                  ),
                                );
                              }
                            }
                          },
                          child: ClipRRect(
                            borderRadius: BorderRadius.circular(isOnlyImage ? 16 : 8).copyWith(
                              bottomRight: (isMe && isOnlyImage) ? const Radius.circular(4) : null,
                              bottomLeft: (!isMe && isOnlyImage) ? const Radius.circular(4) : null,
                            ),
                            child: Container(
                              width: imageSize,
                              height: 180,
                              decoration: BoxDecoration(
                                color: const Color(0xFF182229),
                                borderRadius: BorderRadius.circular(isOnlyImage ? 16 : 8).copyWith(
                                  bottomRight: (isMe && isOnlyImage) ? const Radius.circular(4) : null,
                                  bottomLeft: (!isMe && isOnlyImage) ? const Radius.circular(4) : null,
                                ),
                              ),
                              child: Stack(
                                alignment: Alignment.center,
                                children: [
                                  Positioned.fill(
                                    child: Container(
                                      decoration: const BoxDecoration(
                                        gradient: LinearGradient(
                                          colors: [Colors.black38, Colors.black87],
                                          begin: Alignment.topCenter,
                                          end: Alignment.bottomCenter,
                                        ),
                                      ),
                                    ),
                                  ),
                                  // 🟢 WhatsApp In-Bubble Download / Buffering / Play Action
                                  if (message.isPending)
                                    _MediaDownloadPill(
                                      fileSize: message.fileSize,
                                      mediaUrl: message.mediaUrl,
                                      isDownloading: true,
                                    )
                                  else
                                    Container(
                                      width: 48,
                                      height: 48,
                                      decoration: BoxDecoration(
                                        color: Colors.black.withOpacity(0.6),
                                        shape: BoxShape.circle,
                                        border: Border.all(color: Colors.white70, width: 1.5),
                                      ),
                                      child: const Icon(Icons.play_arrow_rounded, color: Colors.white, size: 32),
                                    ),
                                  // Bottom Left Video Duration & Size Pill
                                  Positioned(
                                    bottom: 6,
                                    left: 8,
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                      decoration: BoxDecoration(
                                        color: Colors.black.withOpacity(0.65),
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          const Icon(Icons.videocam_rounded, color: Colors.white70, size: 12),
                                          const SizedBox(width: 4),
                                          Text(
                                            (message.formattedFileSize.isNotEmpty
                                                ? 'VIDEO • ${message.formattedFileSize}'
                                                : (MediaSizeHelper.getCachedSize(message.mediaUrl) != null
                                                    ? 'VIDEO • ${MediaSizeHelper.formatBytes(MediaSizeHelper.getCachedSize(message.mediaUrl))}'
                                                    : 'VIDEO')),
                                            style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                  if (isOnlyImage)
                                    Positioned(
                                      bottom: 6,
                                      right: 6,
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                                        decoration: BoxDecoration(
                                          color: Colors.black.withOpacity(0.55),
                                          borderRadius: BorderRadius.circular(10),
                                        ),
                                        child: _buildReadReceiptInfo(Colors.white),
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          ),
                        )
                      else if (message.mediaType == 'STICKER')
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 4),
                          child: CachedNetworkImage(
                            imageUrl: ApiService.getMediaUrl(message.mediaUrl!),
                            width: 140,
                            height: 140,
                            fit: BoxFit.contain,
                            placeholder: (_, __) => const Center(
                              child: SizedBox(
                                width: 24,
                                height: 24,
                                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white70),
                              ),
                            ),
                            errorWidget: (_, __, ___) => const Icon(Icons.sticky_note_2_outlined, color: Colors.white60, size: 48),
                          ),
                        )
                      else if (message.mediaType == 'GIF')
                        ClipRRect(
                          borderRadius: BorderRadius.circular(12),
                          child: Stack(
                            alignment: Alignment.bottomLeft,
                            children: [
                              CachedNetworkImage(
                                imageUrl: ApiService.getMediaUrl(message.mediaUrl!),
                                width: 220,
                                fit: BoxFit.cover,
                                placeholder: (_, __) => Container(
                                  height: 140,
                                  width: 220,
                                  color: Colors.black26,
                                  child: const Center(child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white70)),
                                ),
                                errorWidget: (_, __, ___) => const Icon(Icons.gif_box, color: Colors.white60, size: 48),
                              ),
                              Container(
                                margin: const EdgeInsets.all(8),
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                decoration: BoxDecoration(
                                  color: Colors.black.withOpacity(0.65),
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: const Text('GIF', style: TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold)),
                              ),
                            ],
                          ),
                        )
                      else if (message.mediaType == 'AUDIO' || message.mediaType == 'VOICE')
                        AudioPlayWidget(
                          url: message.mediaUrl!,
                          color: isMe ? Colors.white : AppTheme.textPrimary,
                          isPending: message.isPending,
                          mediaKey: message.mediaKey,
                          nonce: message.nonce,
                          isMe: isMe,
                        )
                      else 
                        _buildDocumentCard(context, textColor, secondaryTextColor),
                    if (message.content.isNotEmpty) const SizedBox(height: 8),
                  ],
                  if (!isOnlyImage && message.mediaType != 'CALL_LOG' && message.mediaType != 'POLL' && message.mediaType != 'LOCATION')
                    Padding(
                      padding: const EdgeInsets.only(top: 4.0),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        mainAxisAlignment: MainAxisAlignment.end,
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          if (message.content.isNotEmpty)
                            Flexible(
                              child: _buildMessageText(message.content, textColor, fontSize),
                            ),
                          const SizedBox(width: 8),
                          _buildReadReceiptInfo(textColor, isEmojiOnly: emojiOnly),
                        ],
                      ),
                    ),
                ],
              ),
            ),
            if (message.reactions != null && message.reactions!.isNotEmpty)
              Positioned(
                bottom: -4,
                right: isMe ? 4 : null,
                left: !isMe ? 4 : null,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(
                    color: AppTheme.surfaceColor,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppTheme.backgroundColor, width: 1.5),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      ...message.reactions!
                          .where((r) => r is Map && r['emoji'] != null)
                          .map((r) => r['emoji'].toString())
                          .toSet()
                          .map((emoji) => Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 1.5),
                                child: AnimatedEmoji(
                                  emoji: emoji,
                                  size: 14,
                                  animateLoop: false,
                                ),
                              )),
                      if (message.reactions!.length > 1) ...[
                        const SizedBox(width: 3),
                        Text(
                          message.reactions!.length.toString(),
                          style: TextStyle(
                            color: AppTheme.textSecondary,
                            fontSize: 10,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
          ],
        );

    return _wrapSwipeable(context, RepaintBoundary(child: bubbleContent), forwardButton: forwardButton);
  }

  Widget _buildDocumentCard(BuildContext context, Color textColor, Color secondaryTextColor) {
    final fileName = message.content.trim().isNotEmpty
        ? message.content.trim()
        : (message.mediaUrl != null ? message.mediaUrl!.split('/').last.split('?').first : 'Document');
    final ext = fileName.contains('.') ? fileName.split('.').last.toUpperCase() : 'DOC';
    
    Color badgeColor = Colors.blueAccent;
    IconData badgeIcon = Icons.description;
    if (ext == 'PDF') {
      badgeColor = const Color(0xFFE53935);
      badgeIcon = Icons.picture_as_pdf_rounded;
    } else if (ext.contains('DOC')) {
      badgeColor = const Color(0xFF2B579A);
      badgeIcon = Icons.article_rounded;
    } else if (ext.contains('XLS')) {
      badgeColor = const Color(0xFF217346);
      badgeIcon = Icons.table_chart_rounded;
    } else if (ext.contains('PPT')) {
      badgeColor = const Color(0xFFD24726);
      badgeIcon = Icons.slideshow_rounded;
    } else if (ext == 'ZIP' || ext == 'RAR') {
      badgeColor = const Color(0xFF8E24AA);
      badgeIcon = Icons.folder_zip_rounded;
    }

    return GestureDetector(
      onTap: () async {
        if (message.mediaUrl != null && message.mediaUrl!.isNotEmpty) {
          if (message.isE2EEMedia && message.mediaKey != null) {
            final decrypted = await E2EEMediaCache.getOrDownloadDecryptedMedia(
              mediaUrl: message.mediaUrl!,
              mediaKey: message.mediaKey,
              nonce: message.nonce,
            );
            if (decrypted != null) {
              try {
                await launchUrl(Uri.file(decrypted.path), mode: LaunchMode.externalApplication);
                return;
              } catch (_) {}
            }
          }
          final fullUrl = ApiService.getMediaUrl(message.mediaUrl!);
          final uri = Uri.tryParse(fullUrl);
          if (uri != null) {
            try {
              await launchUrl(uri, mode: LaunchMode.externalApplication);
            } catch (_) {
              try {
                await launchUrl(uri, mode: LaunchMode.platformDefault);
              } catch (_) {}
            }
          }
        }
      },
      child: Builder(
        builder: (docCtx) {
          final docTheme = Provider.of<ThemeProvider>(docCtx).currentTheme;
          final docBg = isMe ? docTheme.bubbleSender : docTheme.bubbleReceiver;
          final docFg = docBg.computeLuminance() > 0.5 ? Colors.black87 : Colors.white;
          return Container(
        width: 250,
        margin: const EdgeInsets.symmetric(vertical: 4),
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: docBg,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 52,
              decoration: BoxDecoration(
                color: badgeColor.withOpacity(0.2),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: badgeColor.withOpacity(0.5)),
              ),
              child: Stack(
                alignment: Alignment.center,
                children: [
                  Icon(badgeIcon, color: badgeColor, size: 28),
                  Positioned(
                    bottom: 2,
                    child: Text(
                      ext.length > 4 ? ext.substring(0, 4) : ext,
                      style: TextStyle(
                        color: badgeColor,
                        fontSize: 9,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    fileName,
                    style: TextStyle(
                      color: docFg,
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                    ),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      Text(
                        (message.formattedFileSize.isNotEmpty
                            ? '${message.formattedFileSize} • '
                            : (MediaSizeHelper.getCachedSize(message.mediaUrl) != null
                                ? '${MediaSizeHelper.formatBytes(MediaSizeHelper.getCachedSize(message.mediaUrl))} • '
                                : '')) + '$ext Document',
                        style: TextStyle(
                          color: docFg.withOpacity(0.72),
                          fontSize: 12,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                      const SizedBox(width: 4),
                      Text(
                        '• Tap to open',
                        style: TextStyle(
                          color: AppTheme.primaryColor,
                          fontSize: 11,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            _MediaDownloadPill(
              fileSize: message.fileSize,
              mediaUrl: message.mediaUrl,
              isDownloading: message.isPending,
            ),
          ],
        ),
      );
        },
      ),
    );
  }

  Widget _buildLocationRequestBubble(BuildContext context) {
    Map<String, dynamic> reqData = {};
    try {
      reqData = Map<String, dynamic>.from(jsonDecode(message.content));
    } catch (_) {}

    final requestId = (reqData['requestId'] ?? reqData['id'] ?? '').toString();
    final note = (reqData['note'] ?? '').toString();
    final status = (reqData['status'] ?? 'PENDING').toString().toUpperCase();
    final responseType = (reqData['responseType'] ?? '').toString().toUpperCase();
    final requesterName =
        (message.sender?['username'] ?? reqData['requesterName'] ?? (isMe ? 'You' : 'Participant')).toString();
    final theme = Provider.of<ThemeProvider>(context).currentTheme;
    final bg = isMe ? theme.bubbleSender : theme.bubbleReceiver;
    final fg = bg.computeLuminance() > 0.55 ? Colors.black87 : Colors.white;
    final subFg = bg.computeLuminance() > 0.55 ? Colors.black54 : Colors.white70;

    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      width: 270,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(16),
        boxShadow: const [BoxShadow(color: Colors.black12, blurRadius: 4, offset: Offset(0, 2))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              CircleAvatar(
                radius: 16,
                backgroundColor: const Color(0xFF00A884).withValues(alpha: 0.2),
                child: const Icon(Icons.person_pin_circle, color: Color(0xFF00A884), size: 18),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  isMe ? 'Location Request Sent' : '$requesterName requested location',
                  style: TextStyle(color: fg, fontWeight: FontWeight.w700, fontSize: 13),
                ),
              ),
            ],
          ),
          if (note.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(note, style: TextStyle(color: fg, fontSize: 13)),
          ],
          const SizedBox(height: 10),
          if (status == 'REJECTED')
            Text('Declined', style: TextStyle(color: Colors.redAccent, fontWeight: FontWeight.w600, fontSize: 12))
          else if (status == 'ACCEPTED')
            Text(
              responseType == 'LIVE' ? 'Shared live location' : 'Shared current location',
              style: const TextStyle(color: Color(0xFF00A884), fontWeight: FontWeight.w600, fontSize: 12),
            )
          else if (isMe)
            Text('Waiting for response…', style: TextStyle(color: subFg, fontSize: 12, fontStyle: FontStyle.italic))
          else
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ElevatedButton.icon(
                  onPressed: requestId.isEmpty
                      ? null
                      : () async {
                          try {
                            await LiveLocationService.instance.respondToLocationRequest(
                              requestId: requestId,
                              action: 'ACCEPT_CURRENT',
                            );
                          } catch (e) {
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
                              );
                            }
                          }
                        },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF00A884),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 8),
                  ),
                  icon: const Icon(Icons.my_location, size: 16),
                  label: const Text('Share Current Location', style: TextStyle(fontSize: 12)),
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: requestId.isEmpty
                            ? null
                            : () async {
                                try {
                                  await LiveLocationService.instance.respondToLocationRequest(
                                    requestId: requestId,
                                    action: 'ACCEPT_LIVE',
                                    durationMinutes: 15,
                                  );
                                } catch (e) {
                                  if (context.mounted) {
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
                                    );
                                  }
                                }
                              },
                        child: Text('Live 15m', style: TextStyle(color: fg, fontSize: 12)),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: TextButton(
                        onPressed: requestId.isEmpty
                            ? null
                            : () async {
                                await LiveLocationService.instance.respondToLocationRequest(
                                  requestId: requestId,
                                  action: 'DECLINE',
                                );
                              },
                        child: const Text('Decline', style: TextStyle(color: Colors.redAccent, fontSize: 12)),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          const SizedBox(height: 4),
          Align(
            alignment: Alignment.centerRight,
            child: Text(
              DateFormat('hh:mm a').format(message.createdAt.toLocal()),
              style: TextStyle(fontSize: 10, color: subFg),
            ),
          ),
        ],
      ),
    );
  }

  Widget _wrapSwipeable(BuildContext context, Widget child, {Widget? forwardButton}) {
    Widget content = child;
    if (forwardButton != null) {
      if (isMe) {
        content = Row(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            forwardButton,
            const SizedBox(width: 8),
            child,
          ],
        );
      } else {
        content = Row(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            child,
            const SizedBox(width: 8),
            forwardButton,
          ],
        );
      }
    }

    return RepaintBoundary(
      child: Align(
        alignment: isMe ? Alignment.centerRight : Alignment.centerLeft,
        child: onSwipeReply != null
            ? Dismissible(
                key: Key('dismiss_${message.id}'),
                direction: DismissDirection.startToEnd,
                onDismissed: (_) {},
                confirmDismiss: (direction) async {
                  onSwipeReply!(message);
                  return false;
                },
                background: Container(
                  alignment: Alignment.centerLeft,
                  padding: const EdgeInsets.only(left: 20),
                  child: const Icon(Icons.reply, color: Colors.white, size: 28),
                ),
                child: content,
              )
            : content,
      ),
    );
  }

  Widget _buildReadReceiptInfo(Color textColor, {bool isEmojiOnly = false}) {
    final effectiveColor = isEmojiOnly ? Colors.white70 : textColor.withOpacity(0.8);
    final rowContent = Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Text(
          '${message.isEdited ? "edited • " : ""}${DateFormat('hh:mm a').format(message.createdAt.toLocal())}',
          style: TextStyle(
            fontSize: 10,
            color: effectiveColor,
            fontStyle: message.isEdited ? FontStyle.italic : FontStyle.normal,
          ),
        ),
        if (isMe) ...[
          const SizedBox(width: 4),
          Builder(
            builder: (context) {
              bool isRead = false;
              bool isDelivered = false;
              if (message.receipts != null && message.receipts!.isNotEmpty) {
                if (message.receipts!.any((r) => r['status'] == 'READ')) {
                  isRead = true;
                } else if (message.receipts!.any((r) => r['status'] == 'DELIVERED')) {
                  isDelivered = true;
                }
              }
              
              if (message.isPending) {
                return Icon(Icons.access_time, size: 15, color: effectiveColor);
              } else if (isRead) {
                return const Icon(Icons.done_all, size: 16, color: Colors.cyanAccent);
              } else if (isDelivered) {
                return Icon(Icons.done_all, size: 16, color: effectiveColor);
              } else {
                return Icon(Icons.check, size: 16, color: effectiveColor);
              }
            },
          ),
        ],
      ],
    );

    if (isEmojiOnly) {
      return Container(
        margin: const EdgeInsets.only(top: 2),
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
        decoration: BoxDecoration(
          color: Colors.black.withOpacity(0.35),
          borderRadius: BorderRadius.circular(10),
        ),
        child: rowContent,
      );
    }
    return rowContent;
  }

  String _getQuotedSenderName(dynamic parent) {
    if (parent == null) return 'User';
    if (parent is Map) {
      final sender = parent['sender'];
      if (sender is Map) {
        return (sender['username'] ?? sender['name'] ?? 'User').toString();
      }
      if (parent['senderName'] != null) {
        return parent['senderName'].toString();
      }
    }
    return 'User';
  }

  String _getQuotedContentText(dynamic parent) {
    if (parent == null) return 'Message';
    if (parent is Map) {
      if (parent['isDeleted'] == true || parent['content'] == 'This message was deleted') {
        return 'This message was deleted';
      }
      final mediaType = parent['mediaType'] ?? 'TEXT';
      final mediaUrl = parent['mediaUrl'];
      final content = (parent['content'] ?? '').toString();

      if (mediaType == 'CALL_LOG') {
        if (content.toLowerCase().contains('missed')) {
          return '📞 Missed call';
        } else if (content.toLowerCase().contains('declined')) {
          return '📞 Declined call';
        } else if (mediaUrl == 'VIDEO_CALL' || content.toLowerCase().contains('video')) {
          return '🎥 Video call';
        } else {
          return '📞 Voice call';
        }
      }
      if (mediaType == 'IMAGE') return '📷 Photo';
      if (mediaType == 'VIDEO') return '🎥 Video';
      if (mediaType == 'AUDIO') return '🎵 Voice message';
      if (mediaType == 'LOCATION') return '📍 Location';
      if (mediaType == 'POLL') return '📊 Poll';
      if (mediaType == 'DOCUMENT' || mediaType == 'FILE') return '📄 Document';
      if (mediaType == 'STICKER') return '😊 Sticker';

      if (content.isNotEmpty) return content;
    }
    return 'Message';
  }

  static final Map<String, String> _placeNameCache = {};

  Future<String> _reverseGeocode(double lat, double lng) async {
    final key = '${lat.toStringAsFixed(4)},${lng.toStringAsFixed(4)}';
    if (_placeNameCache.containsKey(key)) {
      return _placeNameCache[key]!;
    }
    try {
      final response = await http.get(
        Uri.parse('https://nominatim.openstreetmap.org/reverse?format=json&lat=$lat&lon=$lng&zoom=18&addressdetails=1'),
        headers: {'User-Agent': 'DolsyxApp/1.0 (Mobile Client)'},
      ).timeout(const Duration(seconds: 15));

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        final address = data['address'];
        if (address != null && address is Map) {
          final List<String> parts = [];
          final road = address['road'] ?? address['pedestrian'] ?? address['suburb'];
          final area = address['suburb'] ?? address['neighbourhood'] ?? address['city_district'];
          final city = address['city'] ?? address['town'] ?? address['village'] ?? address['county'];
          final state = address['state'];

          if (road != null) parts.add(road.toString());
          if (area != null && area.toString() != road.toString()) parts.add(area.toString());
          if (city != null) parts.add(city.toString());
          if (state != null && parts.length < 3) parts.add(state.toString());

          if (parts.isNotEmpty) {
            final result = parts.join(', ');
            _placeNameCache[key] = result;
            return result;
          }
        }
        if (data['display_name'] != null) {
          final String name = data['display_name'].toString();
          _placeNameCache[key] = name;
          return name;
        }
      }
    } catch (_) {}
    return 'Coordinates: ${lat.toStringAsFixed(4)}°, ${lng.toStringAsFixed(4)}°';
  }

  Widget _buildLocationBubble(BuildContext context) {
    double? lat = message.latitude;
    double? lng = message.longitude;
    String locTitle = message.locationTitle ?? (message.isLiveLocation ? 'Live Location' : 'Location');
    bool isLive = message.isLiveLocation;
    DateTime? liveExpires = message.liveExpiresAt;
    String? sessionId;
    double? accuracy;
    bool isEnded = message.isLiveEnded;

    if (message.content.startsWith('{') && message.content.endsWith('}')) {
      try {
        final decoded = jsonDecode(message.content);
        lat ??= (decoded['latitude'] as num?)?.toDouble();
        lng ??= (decoded['longitude'] as num?)?.toDouble();
        locTitle = (decoded['locationTitle'] ?? decoded['caption'] ?? locTitle).toString();
        isLive = decoded['isLiveLocation'] == true || isLive;
        sessionId = (decoded['sessionId'] ?? decoded['id'])?.toString();
        accuracy = (decoded['accuracy'] as num?)?.toDouble();
        if (liveExpires == null && (decoded['expiresAt'] ?? decoded['liveExpiresAt']) != null) {
          liveExpires = DateTime.tryParse((decoded['expiresAt'] ?? decoded['liveExpiresAt']).toString());
        }
        if ((decoded['status'] ?? '').toString().toUpperCase() == 'STOPPED' ||
            (decoded['status'] ?? '').toString().toUpperCase() == 'EXPIRED') {
          isEnded = true;
        }
      } catch (_) {}
    }

    return AnimatedBuilder(
      animation: LiveLocationService.instance,
      builder: (ctx, _) {
        final liveSession = sessionId != null
            ? LiveLocationService.instance.getSessionById(message.conversationId, sessionId)
            : null;
        final double? curLat = (liveSession?['latitude'] as num?)?.toDouble() ?? lat;
        final double? curLng = (liveSession?['longitude'] as num?)?.toDouble() ?? lng;
        final double? curAcc = (liveSession?['accuracy'] as num?)?.toDouble() ?? accuracy;
        final DateTime? expAt = liveSession?['expiresAt'] != null
            ? DateTime.tryParse(liveSession!['expiresAt'].toString())
            : liveExpires;
        final String sessionStatus = (liveSession?['status'] ?? '').toString().toUpperCase();
        final bool actuallyEnded = isEnded ||
            sessionStatus == 'STOPPED' ||
            sessionStatus == 'EXPIRED' ||
            (isLive && expAt != null && !expAt.isAfter(DateTime.now()));

        if (curLat == null || curLng == null) {
          return Container(
            margin: const EdgeInsets.only(bottom: 8),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: isMe ? AppTheme.bubbleSender : AppTheme.bubbleReceiver,
              borderRadius: BorderRadius.circular(16),
            ),
            child: const Text('Location unavailable'),
          );
        }

        final senderName = isMe
            ? 'You'
            : (message.sender?['username'] ?? message.sender?['name'] ?? 'Participant').toString();
        final senderAvatar = message.sender?['avatarUrl']?.toString();
        final theme = Provider.of<ThemeProvider>(ctx).currentTheme;
        final bubbleBg = isMe ? theme.bubbleSender : theme.bubbleReceiver;
        final textColor = bubbleBg.computeLuminance() > 0.55 ? Colors.black87 : Colors.white;
        final subColor = bubbleBg.computeLuminance() > 0.55 ? Colors.black54 : Colors.white70;

        String remainingText = 'Ended';
        if (isLive && !actuallyEnded && expAt != null) {
          final diff = expAt.difference(DateTime.now());
          if (diff.inHours >= 1) {
            remainingText = 'Live • ${diff.inHours}h ${diff.inMinutes.remainder(60)}m left';
          } else {
            remainingText = 'Live • ${diff.inMinutes.clamp(0, 60)}m left';
          }
        }

        void openFullMap() {
          Navigator.push(
            ctx,
            MaterialPageRoute(
              builder: (_) => LiveLocationMapScreen(
                chatId: message.conversationId,
                chatName: senderName,
                isLiveMode: isLive,
                initialLatitude: curLat,
                initialLongitude: curLng,
                initialAccuracy: curAcc,
                initialTitle: locTitle,
                focusSessionId: sessionId,
                senderName: senderName,
                senderAvatar: senderAvatar,
                expiresAt: expAt,
                isEnded: actuallyEnded,
              ),
            ),
          );
        }

        return GestureDetector(
          onTap: openFullMap,
          child: Container(
            margin: const EdgeInsets.only(bottom: 8),
            width: 272,
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(
              color: bubbleBg,
              borderRadius: BorderRadius.circular(16).copyWith(
                bottomRight: isMe ? const Radius.circular(4) : const Radius.circular(16),
                bottomLeft: !isMe ? const Radius.circular(4) : const Radius.circular(16),
              ),
              boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 4, offset: Offset(0, 2))],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                SizedBox(
                  height: 145,
                  width: 272,
                  child: Stack(
                    children: [
                      IgnorePointer(
                        child: FlutterMap(
                          key: ValueKey('${message.id}_${curLat.toStringAsFixed(5)}_${curLng.toStringAsFixed(5)}_${theme.isDark}'),
                          options: MapOptions(
                            initialCenter: LatLng(curLat, curLng),
                            initialZoom: 15.5,
                            interactionOptions: const InteractionOptions(flags: InteractiveFlag.none),
                          ),
                          children: [
                            TileLayer(
                              urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                              userAgentPackageName: 'com.dolsyx.mobile_app',
                              tileBuilder: theme.isDark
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
                            MarkerLayer(
                              markers: [
                                Marker(
                                  point: LatLng(curLat, curLng),
                                  width: 44,
                                  height: 44,
                                  child: CircleAvatar(
                                    radius: 18,
                                    backgroundColor: actuallyEnded ? Colors.grey : const Color(0xFF00A884),
                                    child: CircleAvatar(
                                      radius: 15,
                                      backgroundImage: senderAvatar != null &&
                                              ApiService.getMediaUrl(senderAvatar).isNotEmpty
                                          ? NetworkImage(ApiService.getMediaUrl(senderAvatar))
                                          : null,
                                      child: (senderAvatar == null || ApiService.getMediaUrl(senderAvatar).isEmpty)
                                          ? Text(senderName[0].toUpperCase(), style: const TextStyle(fontSize: 12))
                                          : null,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      if (isLive)
                        Positioned(
                          top: 8,
                          left: 8,
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: actuallyEnded ? Colors.black54 : const Color(0xFF00A884),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Text(
                              remainingText,
                              style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700),
                            ),
                          ),
                        ),
                      Positioned(
                        bottom: 8,
                        right: 8,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.65),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: const Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.open_in_full, color: Colors.white, size: 12),
                              SizedBox(width: 4),
                              Text('Open Map', style: TextStyle(color: Colors.white, fontSize: 11)),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.all(10.0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        locTitle,
                        style: TextStyle(color: textColor, fontWeight: FontWeight.w700, fontSize: 14),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 3),
                      Text(
                        [
                          '${curLat.toStringAsFixed(5)}, ${curLng.toStringAsFixed(5)}',
                          if (curAcc != null) '±${curAcc.round()}m',
                        ].join(' • '),
                        style: TextStyle(color: subColor, fontSize: 11),
                      ),
                      if (isMe && isLive && !actuallyEnded) ...[
                        const SizedBox(height: 8),
                        SizedBox(
                          width: double.infinity,
                          child: TextButton(
                            style: TextButton.styleFrom(
                              backgroundColor: Colors.redAccent.withValues(alpha: 0.16),
                              foregroundColor: Colors.redAccent,
                              padding: const EdgeInsets.symmetric(vertical: 6),
                            ),
                            onPressed: () {
                              LiveLocationService.instance.stopLiveLocation(
                                sessionId: sessionId,
                                messageId: message.id,
                              );
                            },
                            child: const Text('Stop sharing', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                          ),
                        ),
                      ],
                      const SizedBox(height: 2),
                      Align(
                        alignment: Alignment.centerRight,
                        child: Text(
                          DateFormat('hh:mm a').format(message.createdAt.toLocal()),
                          style: TextStyle(fontSize: 10, color: subColor),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildCallLogBubble(BuildContext context) {
    final bool isVideo = message.mediaUrl == 'video';
    final bool isMissed = message.content == 'missed' || message.content == 'declined';
    
    IconData iconData;
    Color iconColor;
    if (isMissed) {
      iconData = isMe ? Icons.call_made : Icons.call_missed;
      iconColor = Colors.redAccent;
    } else {
      iconData = isMe ? Icons.call_made : Icons.call_received;
      iconColor = Colors.green;
    }

    String title = isMissed 
        ? 'Missed ${isVideo ? "video" : "voice"} call'
        : (message.content == 'declined' ? 'Declined ${isVideo ? "video" : "voice"} call' : '${isVideo ? "Video" : "Voice"} call');

    String subtitleText = 'Tap to call back';
    if (message.content.startsWith('connected:')) {
      final int sec = int.tryParse(message.content.split(':')[1]) ?? 0;
      if (sec > 0) {
        final int mins = sec ~/ 60;
        final int secs = sec % 60;
        final String durStr = mins > 0 ? '$mins min $secs sec' : '$secs sec';
        subtitleText = '$durStr • Tap to call back';
      }
    }

    return GestureDetector(
        onTap: () => onTapCall?.call(isVideo),
        child: Container(
          margin: const EdgeInsets.only(bottom: 8),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          decoration: BoxDecoration(
            color: AppTheme.surfaceColor, // Always surface color for call logs
            borderRadius: BorderRadius.circular(16),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              CircleAvatar(
                backgroundColor: iconColor.withOpacity(0.15),
                radius: 20,
                child: Icon(
                  isVideo ? Icons.videocam : Icons.phone,
                  color: iconColor,
                  size: 22,
                ),
              ),
              const SizedBox(width: 12),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(iconData, color: iconColor, size: 16),
                      const SizedBox(width: 4),
                      Text(
                        title,
                        style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.bold, fontSize: 15),
                      ),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitleText,
                    style: TextStyle(color: AppTheme.textSecondary, fontSize: 13),
                  ),
                ],
              ),
              const SizedBox(width: 16),
              Text(
                DateFormat('h:mm a').format(message.createdAt.toLocal()),
                style: TextStyle(color: AppTheme.textSecondary, fontSize: 11),
              ),
            ],
          ),
        ),
      );
    }
}

class AudioPlayWidget extends StatefulWidget {
  final String url;
  final Color color;
  final bool isPending;
  final String? mediaKey;
  final String? nonce;
  final bool isMe;

  const AudioPlayWidget({
    super.key,
    required this.url,
    required this.color,
    this.isPending = false,
    this.mediaKey,
    this.nonce,
    this.isMe = false,
  });

  @override
  State<AudioPlayWidget> createState() => _AudioPlayWidgetState();
}

class _AudioPlayWidgetState extends State<AudioPlayWidget> {
  static AudioPlayer? _activeGlobalPlayer;
  static _AudioPlayWidgetState? _activeState;

  final AudioPlayer _player = AudioPlayer();
  bool _isPlaying = false;
  double _playbackSpeed = 1.0;
  Duration _duration = Duration.zero;
  Duration _position = Duration.zero;
  StreamSubscription? _durationSub;
  StreamSubscription? _positionSub;
  StreamSubscription? _completeSub;
  late final List<double> _waveformBars;

  @override
  void initState() {
    super.initState();
    _waveformBars = _generateWaveform(widget.url);
    _durationSub = _player.onDurationChanged.listen((d) {
      if (mounted) setState(() => _duration = d);
    });
    _positionSub = _player.onPositionChanged.listen((p) {
      if (mounted) setState(() => _position = p);
    });
    _completeSub = _player.onPlayerComplete.listen((_) {
      if (mounted) {
        setState(() {
          _isPlaying = false;
          _position = Duration.zero;
        });
      }
    });
  }

  /// Generates 30 smooth deterministic normalized amplitude bars (0.15 to 1.0)
  List<double> _generateWaveform(String seedStr) {
    int hash = seedStr.hashCode.abs();
    final bars = <double>[];
    for (int i = 0; i < 30; i++) {
      hash = (hash * 1103515245 + 12345) & 0x7fffffff;
      final val = 0.2 + ((hash % 100) / 100.0) * 0.8;
      bars.add(val);
    }
    return bars;
  }

  @override
  void dispose() {
    if (_activeGlobalPlayer == _player) {
      _activeGlobalPlayer = null;
      _activeState = null;
    }
    _durationSub?.cancel();
    _positionSub?.cancel();
    _completeSub?.cancel();
    _player.dispose();
    super.dispose();
  }

  void _pauseIfPlaying() {
    if (_isPlaying) {
      _player.pause();
      if (mounted) setState(() => _isPlaying = false);
    }
  }

  void _toggleSpeed() async {
    double nextSpeed = 1.0;
    if (_playbackSpeed == 1.0) {
      nextSpeed = 1.5;
    } else if (_playbackSpeed == 1.5) {
      nextSpeed = 2.0;
    } else {
      nextSpeed = 1.0;
    }
    setState(() => _playbackSpeed = nextSpeed);
    try {
      await _player.setPlaybackRate(nextSpeed);
    } catch (_) {}
  }

  void _togglePlay() async {
    if (widget.isPending) return;
    try {
      if (_isPlaying) {
        await _player.pause();
        if (mounted) setState(() => _isPlaying = false);
      } else {
        // Stop any currently playing voice note in the app (WhatsApp single-playback behavior)
        if (_activeGlobalPlayer != null && _activeGlobalPlayer != _player) {
          _activeState?._pauseIfPlaying();
        }
        _activeGlobalPlayer = _player;
        _activeState = this;

        Source source;
        if (widget.mediaKey != null && widget.nonce != null) {
          final decryptedFile = await E2EEMediaCache.getOrDownloadDecryptedMedia(
            mediaUrl: widget.url,
            mediaKey: widget.mediaKey,
            nonce: widget.nonce,
          );
          if (decryptedFile != null) {
            source = DeviceFileSource(decryptedFile.path);
          } else {
            source = UrlSource(ApiService.getMediaUrl(widget.url));
          }
        } else if (!widget.url.startsWith('http') &&
            !widget.url.startsWith('/uploads') &&
            (widget.url.startsWith('/data/') || widget.url.startsWith('/storage/') || widget.url.startsWith('file://')) &&
            File(widget.url.replaceFirst('file://', '')).existsSync()) {
          source = DeviceFileSource(widget.url);
        } else {
          final fullUrl = ApiService.getMediaUrl(widget.url);
          source = UrlSource(fullUrl);
        }
        await _player.play(source);
        await _player.setPlaybackRate(_playbackSpeed);
        if (mounted) setState(() => _isPlaying = true);
      }
    } catch (e) {
      debugPrint('Audio play error: $e');
    }
  }

  void _seekByFraction(double fraction) {
    if (_duration.inMilliseconds <= 0) return;
    final clamped = fraction.clamp(0.0, 1.0);
    final targetMs = (_duration.inMilliseconds * clamped).round();
    _player.seek(Duration(milliseconds: targetMs));
  }

  @override
  Widget build(BuildContext context) {
    final progress = _duration.inMilliseconds > 0
        ? (_position.inMilliseconds / _duration.inMilliseconds).clamp(0.0, 1.0)
        : 0.0;

    final playedColor = widget.isMe ? Colors.white : const Color(0xFF00A884);
    final unplayedColor = widget.isMe ? Colors.white38 : Colors.grey.shade600;

    return Container(
      constraints: const BoxConstraints(minWidth: 230, maxWidth: 280),
      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          // Play / Pause / Loading Button
          if (widget.isPending)
            Container(
              width: 38,
              height: 38,
              margin: const EdgeInsets.only(right: 6),
              decoration: BoxDecoration(
                color: Colors.black.withValues(alpha: 0.3),
                shape: BoxShape.circle,
              ),
              child: const Center(
                child: SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(
                    strokeWidth: 2.5,
                    valueColor: AlwaysStoppedAnimation<Color>(Color(0xFF00A884)),
                  ),
                ),
              ),
            )
          else
            GestureDetector(
              onTap: _togglePlay,
              child: Container(
                width: 38,
                height: 38,
                margin: const EdgeInsets.only(right: 6),
                decoration: BoxDecoration(
                  color: widget.isMe
                      ? Colors.white.withValues(alpha: 0.2)
                      : const Color(0xFF00A884).withValues(alpha: 0.15),
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  _isPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded,
                  color: widget.isMe ? Colors.white : const Color(0xFF00A884),
                  size: 26,
                ),
              ),
            ),

          // Waveform + Timer Column
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                // Interactive Waveform
                LayoutBuilder(
                  builder: (context, constraints) {
                    final width = constraints.maxWidth;
                    return GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTapDown: (details) {
                        final frac = details.localPosition.dx / width;
                        _seekByFraction(frac);
                      },
                      onHorizontalDragUpdate: (details) {
                        final frac = details.localPosition.dx / width;
                        _seekByFraction(frac);
                      },
                      child: Container(
                        height: 28,
                        alignment: Alignment.center,
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          crossAxisAlignment: CrossAxisAlignment.center,
                          children: List.generate(_waveformBars.length, (idx) {
                            final barFrac = (idx + 1) / _waveformBars.length;
                            final isPlayed = progress >= barFrac;
                            final height = 4.0 + (_waveformBars[idx] * 20.0);

                            return Container(
                              width: 2.6,
                              height: height,
                              decoration: BoxDecoration(
                                color: isPlayed ? playedColor : unplayedColor,
                                borderRadius: BorderRadius.circular(2),
                              ),
                            );
                          }),
                        ),
                      ),
                    );
                  },
                ),
                const SizedBox(height: 2),

                // Timer & Speed Row
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      _isPlaying
                          ? _formatDuration(_position)
                          : (_duration > Duration.zero ? _formatDuration(_duration) : _formatDuration(_position)),
                      style: TextStyle(
                        color: widget.isMe ? Colors.white70 : Colors.white60,
                        fontSize: 11,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    GestureDetector(
                      onTap: _toggleSpeed,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
                        decoration: BoxDecoration(
                          color: widget.isMe
                              ? Colors.white.withValues(alpha: 0.2)
                              : const Color(0xFF00A884).withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          _playbackSpeed == 1.0 ? '1x' : (_playbackSpeed == 1.5 ? '1.5x' : '2x'),
                          style: TextStyle(
                            color: widget.isMe ? Colors.white : const Color(0xFF00A884),
                            fontSize: 10,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),

          const SizedBox(width: 6),

          // Small Mic Badge on right
          Container(
            width: 22,
            height: 22,
            decoration: BoxDecoration(
              color: widget.isMe
                  ? Colors.white.withValues(alpha: 0.15)
                  : const Color(0xFF00A884).withValues(alpha: 0.15),
              shape: BoxShape.circle,
            ),
            child: Icon(
              Icons.mic_rounded,
              size: 13,
              color: widget.isMe ? Colors.white70 : const Color(0xFF00A884),
            ),
          ),
        ],
      ),
    );
  }

  String _formatDuration(Duration d) {
    final m = d.inMinutes.remainder(60).toString();
    final s = d.inSeconds.remainder(60).toString().padLeft(2, '0');
    return '$m:$s';
  }
}

/// WhatsApp-style Media Download Pill matching reference design:
/// Grey capsule pill with a white down arrow and bold white KB/MB size text.
class _MediaDownloadPill extends StatefulWidget {
  final int? fileSize;
  final String? mediaUrl;
  final bool isDownloading;
  final VoidCallback? onTap;

  const _MediaDownloadPill({
    this.fileSize,
    this.mediaUrl,
    this.isDownloading = false,
    this.onTap,
  });

  @override
  State<_MediaDownloadPill> createState() => _MediaDownloadPillState();
}

class _MediaDownloadPillState extends State<_MediaDownloadPill> {
  int? _resolvedSize;

  @override
  void initState() {
    super.initState();
    _resolvedSize = widget.fileSize ?? MediaSizeHelper.getCachedSize(widget.mediaUrl);
    if (_resolvedSize == null && widget.mediaUrl != null) {
      MediaSizeHelper.resolveFileSize(widget.mediaUrl, onResolved: () {
        if (mounted) {
          setState(() {
            _resolvedSize = MediaSizeHelper.getCachedSize(widget.mediaUrl);
          });
        }
      });
    }
  }

  @override
  void didUpdateWidget(covariant _MediaDownloadPill oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.fileSize != oldWidget.fileSize || widget.mediaUrl != oldWidget.mediaUrl) {
      _resolvedSize = widget.fileSize ?? MediaSizeHelper.getCachedSize(widget.mediaUrl);
      if (_resolvedSize == null && widget.mediaUrl != null) {
        MediaSizeHelper.resolveFileSize(widget.mediaUrl, onResolved: () {
          if (mounted) {
            setState(() {
              _resolvedSize = MediaSizeHelper.getCachedSize(widget.mediaUrl);
            });
          }
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final sizeText = MediaSizeHelper.formatBytes(_resolvedSize);

    return GestureDetector(
      onTap: widget.onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
        decoration: BoxDecoration(
          color: const Color(0xB34A4A4A),
          borderRadius: BorderRadius.circular(24),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(0.3),
              blurRadius: 4,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            if (widget.isDownloading) ...[
              const SizedBox(
                width: 16,
                height: 16,
                child: CircularProgressIndicator(
                  strokeWidth: 2.2,
                  valueColor: AlwaysStoppedAnimation<Color>(Colors.white),
                ),
              ),
              if (sizeText.isNotEmpty) const SizedBox(width: 7),
            ] else ...[
              const Icon(
                Icons.arrow_downward_rounded,
                color: Colors.white,
                size: 18,
              ),
              if (sizeText.isNotEmpty) const SizedBox(width: 7),
            ],
            if (sizeText.isNotEmpty)
              Text(
                sizeText,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 13,
                  fontWeight: FontWeight.bold,
                  letterSpacing: 0.2,
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// WhatsApp-grade OpenGraph Rich Link Preview Card (Phase 10)
class _RichLinkPreviewCard extends StatefulWidget {
  final String url;
  const _RichLinkPreviewCard({required this.url});

  @override
  State<_RichLinkPreviewCard> createState() => _RichLinkPreviewCardState();
}

class _RichLinkPreviewCardState extends State<_RichLinkPreviewCard> {
  LinkPreviewData? _previewData;

  @override
  void initState() {
    super.initState();
    _loadPreview();
  }

  @override
  void didUpdateWidget(covariant _RichLinkPreviewCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.url != widget.url) {
      _loadPreview();
    }
  }

  Future<void> _loadPreview() async {
    final data = await LinkPreviewService().fetchPreview(widget.url);
    if (mounted) {
      setState(() => _previewData = data);
    }
  }

  @override
  Widget build(BuildContext context) {
    final uri = Uri.tryParse(widget.url);
    final host = _previewData?.domain.isNotEmpty == true
        ? _previewData!.domain
        : (uri?.host.replaceAll('www.', '') ?? 'Link');
    final title = _previewData?.title ?? host;
    final description = _previewData?.description;
    final imageUrl = _previewData?.imageUrl;

    return GestureDetector(
      onTap: () async {
        final targetUri = uri ?? Uri.tryParse(widget.url);
        if (targetUri != null) {
          try {
            await launchUrl(targetUri, mode: LaunchMode.externalApplication);
          } catch (_) {
            try {
              await launchUrl(targetUri, mode: LaunchMode.platformDefault);
            } catch (_) {}
          }
        }
      },
      child: Container(
        margin: const EdgeInsets.only(top: 4, bottom: 4),
        constraints: const BoxConstraints(maxWidth: 320),
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          color: const Color(0xFF1E293B),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFF00A884).withValues(alpha: 0.35)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            if (imageUrl != null && imageUrl.isNotEmpty)
              CachedNetworkImage(
                imageUrl: imageUrl,
                height: 130,
                width: double.infinity,
                fit: BoxFit.cover,
                placeholder: (_, __) => Container(
                  height: 90,
                  color: Colors.black26,
                  child: const Center(
                    child: SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF00A884)),
                    ),
                  ),
                ),
                errorWidget: (_, __, ___) => const SizedBox.shrink(),
              ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              child: Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(7),
                    decoration: BoxDecoration(
                      color: const Color(0xFF00A884).withValues(alpha: 0.15),
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.language_rounded, color: Color(0xFF00A884), size: 18),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          host.toUpperCase(),
                          style: const TextStyle(color: Color(0xFF00A884), fontSize: 10, fontWeight: FontWeight.bold),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        const SizedBox(height: 2),
                        Text(
                          title,
                          style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.bold),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        if (description != null && description.isNotEmpty) ...[
                          const SizedBox(height: 2),
                          Text(
                            description,
                            style: const TextStyle(color: Colors.white60, fontSize: 11),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(width: 4),
                  const Icon(Icons.open_in_new_rounded, color: Colors.white54, size: 16),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _InteractivePollCard extends StatefulWidget {
  final Message message;
  final bool isMe;

  const _InteractivePollCard({
    required this.message,
    required this.isMe,
  });

  @override
  State<_InteractivePollCard> createState() => _InteractivePollCardState();
}

class _InteractivePollCardState extends State<_InteractivePollCard> {
  Map<String, dynamic> _poll = {};
  List<String> _myVotes = [];
  bool _voting = false;

  @override
  void initState() {
    super.initState();
    _parseFromMessage();
  }

  @override
  void didUpdateWidget(covariant _InteractivePollCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.message.content != widget.message.content ||
        oldWidget.message.id != widget.message.id) {
      _parseFromMessage();
    }
  }

  void _parseFromMessage() {
    Map<String, dynamic> decoded = {};
    try {
      String raw = widget.message.content;
      final cached = CryptoService.instance.getCachedDecryptedContent(raw);
      if (cached != null) raw = cached;
      decoded = Map<String, dynamic>.from(jsonDecode(raw));
    } catch (_) {}

    final myUserId = Provider.of<AuthProvider>(context, listen: false).user?['id']?.toString() ?? '';
    final List<String> detectedVotes = [];
    if (decoded['myVotes'] is List) {
      detectedVotes.addAll((decoded['myVotes'] as List).map((e) => e.toString()));
    } else if (decoded['options'] is List) {
      for (final o in decoded['options'] as List) {
        if (o is Map) {
          if (o['voters'] is List) {
            final voted = (o['voters'] as List).any((v) => v is Map && v['id']?.toString() == myUserId);
            if (voted) detectedVotes.add(o['id'].toString());
          } else if (o['votes'] is List && (o['votes'] as List).contains(myUserId)) {
            detectedVotes.add(o['id'].toString());
          }
        }
      }
    }

    setState(() {
      _poll = decoded;
      if (decoded['myVotes'] is List || detectedVotes.isNotEmpty) {
        _myVotes = detectedVotes;
      }
    });
  }

  String get _pollId => (_poll['pollId'] ?? _poll['id'] ?? '').toString();

  Future<void> _castVote(String optionId) async {
    final status = (_poll['status'] ?? 'OPEN').toString().toUpperCase();
    final expiresAtStr = _poll['expiresAt']?.toString();
    final exp = expiresAtStr != null ? DateTime.tryParse(expiresAtStr) : null;
    if (status != 'OPEN' || (exp != null && !exp.isAfter(DateTime.now()))) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('This poll has closed')),
      );
      return;
    }

    final pollId = _pollId;
    if (pollId.isEmpty) return; // Legacy pre-migration poll without server pollId

    final allowMultiple = _poll['allowMultipleAnswers'] == true || _poll['allowMultiple'] == true;
    final previousVotes = List<String>.from(_myVotes);

    setState(() {
      _voting = true;
      if (_myVotes.contains(optionId)) {
        _myVotes.remove(optionId);
      } else {
        if (!allowMultiple) _myVotes.clear();
        _myVotes.add(optionId);
      }
    });

    try {
      final res = await PollService.instance.votePoll(
        pollId: pollId,
        optionId: optionId,
        action: 'TOGGLE',
      );
      if (mounted && res['poll'] is Map) {
        final serverPoll = Map<String, dynamic>.from(res['poll']);
        setState(() {
          _poll = serverPoll;
          if (serverPoll['myVotes'] is List) {
            _myVotes = (serverPoll['myVotes'] as List).map((e) => e.toString()).toList();
          }
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _myVotes = previousVotes);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _voting = false);
    }
  }

  Future<void> _promptAddOption() async {
    final pollId = _pollId;
    if (pollId.isEmpty) return;
    final ctrl = TextEditingController();
    final added = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Poll Option'),
        content: TextField(
          controller: ctrl,
          maxLength: 100,
          decoration: const InputDecoration(
            hintText: 'Enter option text...',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, ctrl.text.trim()),
            child: const Text('Add'),
          ),
        ],
      ),
    );
    ctrl.dispose();
    if (added == null || added.isEmpty) return;

    try {
      final res = await PollService.instance.addOption(pollId: pollId, optionText: added);
      if (mounted && res['poll'] is Map) {
        setState(() => _poll = Map<String, dynamic>.from(res['poll']));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final pollTheme = Provider.of<ThemeProvider>(context).currentTheme;
    final pollBg = widget.isMe
        ? (pollTheme.bubbleSender.computeLuminance() > 0.55
            ? Color.lerp(pollTheme.primaryColor, Colors.black, 0.25)!
            : pollTheme.bubbleSender)
        : (pollTheme.bubbleReceiver.computeLuminance() > 0.55
            ? const Color(0xFF1E293B)
            : pollTheme.bubbleReceiver);

    final question = (_poll['question'] ?? 'Poll').toString();
    final creatorName = (_poll['creatorName'] ?? widget.message.sender?['username'] ?? '').toString();
    final options = (_poll['options'] as List?) ?? const [];
    final allowMultiple = _poll['allowMultipleAnswers'] == true || _poll['allowMultiple'] == true;
    final isAnonymous = _poll['hideVoterIdentities'] == true;
    final allowAddingOptions = _poll['allowAddingOptions'] == true;
    final status = (_poll['status'] ?? 'OPEN').toString().toUpperCase();
    final expiresAtStr = _poll['expiresAt']?.toString();
    final exp = expiresAtStr != null ? DateTime.tryParse(expiresAtStr) : null;
    final isClosed = status != 'OPEN' || (exp != null && !exp.isAfter(DateTime.now()));
    final totalParticipants = (_poll['totalParticipants'] as num?)?.toInt() ??
        (_poll['totalVotes'] as num?)?.toInt() ??
        options.fold<int>(0, (sum, o) {
          if (o is Map) {
            return sum + ((o['voteCount'] as num?)?.toInt() ?? (o['votes'] as List?)?.length ?? 0);
          }
          return sum;
        });

    return Container(
      width: 274,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: pollBg,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.poll_rounded, color: Color(0xFF53BDEB), size: 16),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  creatorName.isNotEmpty ? creatorName : 'Poll',
                  style: const TextStyle(color: Colors.white70, fontSize: 11, fontWeight: FontWeight.w600),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              if (isAnonymous)
                const Padding(
                  padding: EdgeInsets.only(right: 6),
                  child: Icon(Icons.visibility_off, size: 14, color: Colors.white60),
                ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                decoration: BoxDecoration(
                  color: (isClosed ? Colors.orangeAccent : const Color(0xFF00A884)).withValues(alpha: 0.25),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  isClosed ? (status == 'OPEN' ? 'EXPIRED' : status) : (allowMultiple ? 'MULTI' : 'SINGLE'),
                  style: TextStyle(
                    color: isClosed ? Colors.orangeAccent : const Color(0xFF53F4C5),
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            question,
            style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 16),
          ),
          const SizedBox(height: 12),
          for (final raw in options)
            Builder(
              builder: (_) {
                final opt = Map<String, dynamic>.from(raw as Map);
                final optId = (opt['id'] ?? '').toString();
                final optText = (opt['text'] ?? opt['optionText'] ?? '').toString();
                final count = (opt['voteCount'] as num?)?.toInt() ??
                    (opt['votes'] as List?)?.length ??
                    0;
                final pctInt = (opt['percentage'] as num?)?.toInt() ??
                    (totalParticipants > 0 ? ((count / totalParticipants) * 100).round() : 0);
                final isSelected = _myVotes.contains(optId);

                return GestureDetector(
                  onTap: (_voting || isClosed) ? null : () => _castVote(optId),
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Icon(
                              allowMultiple
                                  ? (isSelected ? Icons.check_box : Icons.check_box_outline_blank)
                                  : (isSelected ? Icons.radio_button_checked : Icons.radio_button_unchecked),
                              color: isSelected ? const Color(0xFF53F4C5) : Colors.white60,
                              size: 20,
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                optText,
                                style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w500),
                              ),
                            ),
                            Text(
                              '$count ($pctInt%)',
                              style: const TextStyle(color: Colors.white70, fontSize: 12),
                            ),
                          ],
                        ),
                        const SizedBox(height: 5),
                        TweenAnimationBuilder<double>(
                          duration: const Duration(milliseconds: 280),
                          curve: Curves.easeOutCubic,
                          tween: Tween<double>(begin: 0, end: (pctInt / 100).clamp(0.0, 1.0)),
                          builder: (_, val, __) => ClipRRect(
                            borderRadius: BorderRadius.circular(4),
                            child: LinearProgressIndicator(
                              value: val,
                              minHeight: 6,
                              backgroundColor: Colors.white24,
                              color: isSelected ? const Color(0xFF53F4C5) : Colors.white,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          if (allowAddingOptions && !isClosed && options.length < 12) ...[
            TextButton.icon(
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                foregroundColor: const Color(0xFF53BDEB),
              ),
              onPressed: _promptAddOption,
              icon: const Icon(Icons.add, size: 16),
              label: const Text('Add option', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
            ),
          ],
          const SizedBox(height: 4),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                '$totalParticipants participant${totalParticipants == 1 ? '' : 's'}',
                style: const TextStyle(color: Colors.white70, fontSize: 12),
              ),
              if (_pollId.isNotEmpty)
                GestureDetector(
                  onTap: () {
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => PollVotesScreen(
                          pollId: _pollId,
                          initialPoll: _poll,
                        ),
                      ),
                    );
                  },
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Text(
                      'View votes',
                      style: TextStyle(color: Color(0xFF53BDEB), fontSize: 12, fontWeight: FontWeight.bold),
                    ),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

