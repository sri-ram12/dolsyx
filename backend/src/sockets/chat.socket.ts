import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import fs from "fs";
import path from "path";
import { createAdapter } from "@socket.io/redis-adapter";
import { createClient } from "redis";
import { prisma } from "../config/db.js";
import { encryptionService } from "../services/encryption.service.js";
import { sendPushNotification } from "../config/firebase.config.js";
import { canViewOnline, canViewLastSeen, evaluatePrivacyInMemory } from "../utils/privacy.engine.js";
import { AIService } from "../ai/ai-service.js";
import { timerToExpiresAt } from "../utils/cron.jobs.js"; // Phase 22
import * as locationService from "../services/location.service.js";
import * as pollService from "../services/poll.service.js";

const JWT_SECRET = process.env.JWT_SECRET || "dolsyx_super_secret_key_123456";

// Map to track online users: userId -> Set of socket.id (supports multiple client connections)
const onlineUsers = new Map<string, Set<string>>();
// Map to track users currently active in a call: userId -> conversationId
const activeCallUsers = new Map<string, string>();
// In-memory cache for conversation participants for <1ms zero-lag delivery
const convParticipantsCache = new Map<string, { userIds: string[]; isGroup: boolean; name: string; timestamp: number }>();
// Phase 23: Per-user per-conversation draft store keyed by `userId:conversationId`
const draftStore = new Map<string, string>();


export const invalidateConvParticipantsCache = (conversationId: string) => {
  convParticipantsCache.delete(conversationId);
  // Also invalidate disappearing timer cache
  disappearingTimerCache.delete(conversationId);
};

// Phase 22: Per-conversation disappearing timer cache (TTL: 5 minutes)
const disappearingTimerCache = new Map<string, { timer: string; timestamp: number }>();

async function getConvDisappearingTimer(conversationId: string): Promise<string> {
  const now = Date.now();
  const cached = disappearingTimerCache.get(conversationId);
  if (cached && (now - cached.timestamp < 300000)) return cached.timer;
  try {
    const conv = await prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { disappearingTimer: true },
    });
    const timer = conv?.disappearingTimer || 'OFF';
    disappearingTimerCache.set(conversationId, { timer, timestamp: now });
    return timer;
  } catch {
    return 'OFF';
  }
}

// Map to track blocked pairs for 0ms zero-lag DM delivery without blocking DB roundtrips
export const blockedPairsCache = new Map<string, { isBlocked: boolean; timestamp: number }>();

async function isUserBlocked(u1: string, u2: string): Promise<boolean> {
  const key = u1 < u2 ? `${u1}:${u2}` : `${u2}:${u1}`;
  const now = Date.now();
  const cached = blockedPairsCache.get(key);
  if (cached && (now - cached.timestamp < 120000)) {
    return cached.isBlocked;
  }
  try {
    const block = await prisma.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: u1, blockedId: u2 },
          { blockerId: u2, blockedId: u1 },
        ],
      },
      select: { id: true },
    });
    const isBlocked = !!block;
    blockedPairsCache.set(key, { isBlocked, timestamp: now });
    return isBlocked;
  } catch (e) {
    console.error("isUserBlocked lookup error:", e);
    return false;
  }
}

// Persistent Scheduled Messages Store & Dispatcher
export interface ScheduledMsg {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  scheduledFor: number; // epoch ms
  mediaUrl?: string | null | undefined;
  mediaType?: string | null | undefined;
  createdAt: number;
}
const scheduledMessagesStore = new Map<string, ScheduledMsg>();

// Durable scheduled messages ledger path
const SCHEDULED_STORE_FILE =
  process.env.VERCEL === "1"
    ? "/tmp/uploads/.scheduled_messages.json"
    : path.join(process.cwd(), "uploads", ".scheduled_messages.json");

function loadScheduledMessagesFromDisk() {
  try {
    if (fs.existsSync(SCHEDULED_STORE_FILE)) {
      const raw = fs.readFileSync(SCHEDULED_STORE_FILE, "utf-8");
      const list: ScheduledMsg[] = JSON.parse(raw);
      if (Array.isArray(list)) {
        for (const item of list) {
          scheduledMessagesStore.set(item.id, item);
        }
        console.log(`[SCHEDULED MSG] Restored ${list.length} scheduled message(s) from durable storage.`);
      }
    }
  } catch (err) {
    console.warn("[SCHEDULED MSG] Error restoring scheduled messages from disk:", err);
  }
}

let isFlushingScheduled = false;
let scheduledFlushPending = false;

async function flushScheduledMessagesToDisk() {
  if (isFlushingScheduled) {
    scheduledFlushPending = true;
    return;
  }
  isFlushingScheduled = true;
  scheduledFlushPending = false;
  try {
    const list = Array.from(scheduledMessagesStore.values());
    const dir = path.dirname(SCHEDULED_STORE_FILE);
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(SCHEDULED_STORE_FILE, JSON.stringify(list, null, 2), "utf-8");
  } catch (err) {
    console.warn("[SCHEDULED MSG] Error persisting scheduled messages to disk:", err);
  } finally {
    isFlushingScheduled = false;
    if (scheduledFlushPending) {
      setImmediate(flushScheduledMessagesToDisk);
    }
  }
}

let redisAdapterActive = false;
export const isRedisAdapterActive = (): boolean => redisAdapterActive;

export const setupRedisAdapter = async (io: Server) => {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    return;
  }
  try {
    const pubClient = createClient({ url: redisUrl });
    const subClient = pubClient.duplicate();
    pubClient.on("error", (err) => console.warn("[Redis Pub] Error:", err?.message || err));
    subClient.on("error", (err) => console.warn("[Redis Sub] Error:", err?.message || err));
    await Promise.all([pubClient.connect(), subClient.connect()]);
    io.adapter(createAdapter(pubClient, subClient));
    redisAdapterActive = true;
    console.log("🚀 [Socket.IO] Redis cluster adapter active for multi-node distribution.");
  } catch (err) {
    redisAdapterActive = false;
    console.warn("⚠️ [Socket.IO] Redis adapter connection failed, defaulting to in-memory mode:", err);
  }
};

let schedulerTickStarted = false;

async function executeScheduledMessage(io: Server, msg: ScheduledMsg) {
  const { id, conversationId, senderId, content, mediaUrl, mediaType } = msg;
  try {
    const now = Date.now();
    let cached = convParticipantsCache.get(conversationId);
    if (!cached || now - cached.timestamp > 300000) {
      const fetched = await prisma.participant.findMany({
        where: { conversationId },
        select: {
          userId: true,
          conversation: { select: { isGroup: true, name: true } },
        },
      });
      cached = {
        userIds: fetched.map((p) => p.userId),
        isGroup: fetched[0]?.conversation?.isGroup || false,
        name: fetched[0]?.conversation?.name || "",
        timestamp: now,
      };
      convParticipantsCache.set(conversationId, cached);
    }

    const participantUserIds = cached.userIds;

    // Zero-Knowledge E2EE: Persist opaque client ciphertext directly
    const createdMessage = await prisma.message.create({
      data: {
        content: content ? content.trim() : "",
        conversationId,
        senderId,
        mediaUrl: mediaUrl || null,
        mediaType: (mediaType as any) || "TEXT",
      },
      include: {
        sender: {
          select: {
            id: true,
            username: true,
            avatarUrl: true,
          },
        },
        parentMessage: true,
        receipts: true,
      },
    });

    const decryptedMessage = {
      ...createdMessage,
      content: content ? content.trim() : "",
    };

    // 🚀 Broadcast to conversation room and all participant sockets
    io.to(conversationId).emit("new_message", {
      message: decryptedMessage,
      conversationId,
    });

    participantUserIds.forEach((pId) => {
      io.to(pId).emit("new_message", {
        message: decryptedMessage,
        conversationId,
      });
    });

    // Notify sender that scheduled message was dispatched
    io.to(senderId).emit("scheduled_message_executed", {
      id,
      conversationId,
      message: decryptedMessage,
    });

    // Background receipts & conversation touch
    setImmediate(async () => {
      try {
        await prisma.conversation.update({
          where: { id: conversationId },
          data: { updatedAt: new Date() },
        });

        const otherParticipantIds = participantUserIds.filter((pId) => pId !== senderId);
        const receiptsToCreate = otherParticipantIds.map((pId) => ({
          messageId: createdMessage.id,
          userId: pId,
          status: onlineUsers.has(pId) ? "DELIVERED" : "SENT",
        }));

        if (receiptsToCreate.length > 0) {
          await prisma.messageReceipt.createMany({
            data: receiptsToCreate,
            skipDuplicates: true,
          });
        }
      } catch (_) {}
    });
  } catch (err) {
    console.error(`[SCHEDULED MSG] Error executing scheduled message ${id}:`, err);
  }
}

export const initChatSocket = (io: Server) => {
  setupRedisAdapter(io);
  loadScheduledMessagesFromDisk();

  if (!schedulerTickStarted && process.env.VERCEL !== "1") {
    schedulerTickStarted = true;
    const schedulerTimer = setInterval(async () => {
      const now = Date.now();
      for (const [id, msg] of scheduledMessagesStore.entries()) {
        if (msg.scheduledFor <= now) {
          scheduledMessagesStore.delete(id);
          flushScheduledMessagesToDisk();
          try {
            await executeScheduledMessage(io, msg);
          } catch (e) {
            console.error(`[SCHEDULED MSG] Error executing ${id}:`, e);
          }
        }
      }
    }, 3000);
    if (schedulerTimer.unref) {
      schedulerTimer.unref();
    }
  }

  // Authentication middleware for Socket.io
  io.use((socket: any, next) => {
    // Check if this is a temporary QR pairing socket connection
    const pairingId = socket.handshake.auth?.pairingId;
    if (pairingId && typeof pairingId === "string" && pairingId.startsWith("dolsyx_pair_")) {
      socket.isPairing = true;
      socket.pairingId = pairingId;
      return next();
    }

    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.split(" ")[1];

    if (!token) {
      return next(new Error("Authentication error: Token missing"));
    }

    try {
      const decoded = jwt.verify(token, JWT_SECRET) as {
        id?: string;
        userId?: string;
        username?: string;
        name?: string;
        phone?: string;
      };
      socket.userId = decoded.id || decoded.userId;
      socket.username = decoded.username || decoded.name || decoded.phone || "User";
      next();
    } catch (err) {
      next(new Error("Authentication error: Invalid token"));
    }
  });

  io.on("connection", (socket: any) => {
    // Handle QR Pairing socket connection
    if (socket.isPairing) {
      const room = `pairing_${socket.pairingId}`;
      socket.join(room);
      socket.join(socket.pairingId); // Also join direct pairing ID room
      console.log(`[Socket] Client joined pairing room: ${room}`);
      socket.on("disconnect", () => {
        console.log(`[Socket] Pairing client left room: ${room}`);
      });
      return;
    }

    const userId = socket.userId;
    const username = socket.username;

    console.log(`User connected to socket: ${username} (${userId})`);

    // Add to online users tracking
    if (!onlineUsers.has(userId)) {
      onlineUsers.set(userId, new Set());
    }
    onlineUsers.get(userId)!.add(socket.id);

    // Join personal room to receive real-time direct notifications/messages
    socket.join(userId);

    // ── Real-time AI Assistant Streaming over WebSockets ──────────────────
    let activeAiCancel: (() => void) | null = null;

    socket.on("ai_stream_request", async (data: { prompt: string; conversationId?: string; preset?: string }) => {
      if (!data || !data.prompt) {
        socket.emit("ai_stream_error", { error: "Prompt is required" });
        return;
      }

      if (activeAiCancel) {
        activeAiCancel();
        activeAiCancel = null;
      }

      activeAiCancel = AIService.stream(
        data.prompt,
        {
          userId,
          username,
          conversationId: data.conversationId,
          enableTools: true,
        },
        {
          onToken: (token: string) => {
            socket.emit("ai_stream_token", { token, conversationId: data.conversationId });
          },
          onToolCall: (toolName: string, args: any) => {
            socket.emit("ai_stream_tool", { toolName, args, conversationId: data.conversationId });
          },
          onComplete: (fullText: string, metadata?: any) => {
            socket.emit("ai_stream_complete", { fullText, metadata });
            activeAiCancel = null;
          },
          onError: (err: Error) => {
            socket.emit("ai_stream_error", { error: err.message });
            activeAiCancel = null;
          },
        }
      );
    });

    socket.on("ai_stream_cancel", () => {
      if (activeAiCancel) {
        activeAiCancel();
        activeAiCancel = null;
      }
    });

    // Auto-deliver pending messages to this connected user
    setImmediate(async () => {
      try {
        const undelivered = await prisma.messageReceipt.findMany({
          where: {
            userId,
            status: "SENT",
          },
          select: {
            messageId: true,
            message: { select: { conversationId: true } },
          },
        });

        if (undelivered.length > 0) {
          const msgIds = undelivered.map((r) => r.messageId);
          await prisma.messageReceipt.updateMany({
            where: {
              messageId: { in: msgIds },
              userId,
              status: "SENT",
            },
            data: { status: "DELIVERED" },
          });

          const byConv = new Map<string, string[]>();
          undelivered.forEach((r) => {
            const cId = r.message?.conversationId;
            if (cId) {
              const l = byConv.get(cId) || [];
              l.push(r.messageId);
              byConv.set(cId, l);
            }
          });

          byConv.forEach((ids, cId) => {
            io.to(cId).emit("messages_delivered", {
              conversationId: cId,
              messageIds: ids,
              userId,
            });
          });
        }
      } catch (err) {
        console.error("Auto delivery error on connect:", err);
      }
    });

    // Fetch privacy settings and relevant contacts via parallel batch + sub-millisecond in-memory privacy check
    (async () => {
      try {
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: {
            avatarUrl: true,
            lastSeenPrivacy: true,
            lastSeenPrivacyExceptList: true,
            onlinePrivacy: true,
          }
        });
        if (!user) return;
        if (user.avatarUrl) {
          socket.avatarUrl = user.avatarUrl;
        }

        // Parallel batch fetch: contacts, blocks, and related conversation participants
        const [relatedParticipants, contacts, blocks] = await Promise.all([
          prisma.participant.findMany({
            where: {
              conversation: {
                participants: {
                  some: { userId }
                }
              },
              userId: { not: userId }
            },
            select: { userId: true },
            distinct: ['userId']
          }),
          prisma.contact.findMany({
            where: { userId },
            select: { contactId: true }
          }),
          prisma.userBlock.findMany({
            where: {
              OR: [
                { blockerId: userId },
                { blockedId: userId }
              ]
            },
            select: { blockerId: true, blockedId: true }
          })
        ]);

        const contactSet = new Set(contacts.map(c => c.contactId));
        const blockedSet = new Set(blocks.map(b => b.blockerId === userId ? b.blockedId : b.blockerId));

        // Filter onlineUsers to only include relevant contacts
        const contactIds = new Set(relatedParticipants.map(p => p.userId));
        const onlineContacts = Array.from(onlineUsers.keys()).filter(id => contactIds.has(id));

        // Filter out contacts who have Ghost Mode (onlinePrivacy NOBODY) or whose privacy restricts this user
        let permittedOnlineContacts: string[] = [];
        if (onlineContacts.length > 0) {
          const candidateUsers = await prisma.user.findMany({
            where: { id: { in: onlineContacts } },
            select: {
              id: true,
              onlinePrivacy: true,
              lastSeenPrivacy: true,
              lastSeenPrivacyExceptList: true,
            },
          });

          permittedOnlineContacts = candidateUsers
            .filter((cand) => {
              const isBlocked = blockedSet.has(cand.id);
              const isContact = contactSet.has(cand.id);
              const candPrivacy = {
                id: cand.id,
                lastSeenPrivacy: cand.lastSeenPrivacy,
                lastSeenPrivacyExceptList: cand.lastSeenPrivacyExceptList,
                onlinePrivacy: cand.onlinePrivacy,
              };
              const evalResult = evaluatePrivacyInMemory(userId, candPrivacy, isBlocked, isContact);
              return evalResult.canOnlineStatus;
            })
            .map((c) => c.id);
        }

        // Send restricted list of online contacts to connected client
        socket.emit("online_users_list", permittedOnlineContacts);

        const targetUserPrivacy = {
          id: userId,
          lastSeenPrivacy: user.lastSeenPrivacy,
          lastSeenPrivacyExceptList: user.lastSeenPrivacyExceptList,
          onlinePrivacy: user.onlinePrivacy,
        };

        const payload = {
          userId,
          status: "online",
        };

        // Broadcast user online status change ONLY to permitted contacts if user is NOT in Ghost Mode (onlinePrivacy !== NOBODY)
        if (user.onlinePrivacy !== "NOBODY") {
          for (const p of relatedParticipants) {
            const isBlocked = blockedSet.has(p.userId);
            const isContactOfTarget = contactSet.has(p.userId);
            const evalResult = evaluatePrivacyInMemory(p.userId, targetUserPrivacy, isBlocked, isContactOfTarget);
            if (evalResult.canOnlineStatus) {
              io.to(p.userId).emit("user_status_change", payload);
            }
          }
        }
      } catch (err) {
        console.error("Error in connection privacy logic:", err);
      }
    })();

    // Join a conversation room (for targeting typing status broadcasts)
    socket.on("join_conversation", (conversationId: string) => {
      socket.join(conversationId);
      console.log(`Socket ${socket.id} joined conversation: ${conversationId}`);
    });

    // Leave a conversation room
    socket.on("leave_conversation", (conversationId: string) => {
      socket.leave(conversationId);
      console.log(`Socket ${socket.id} left conversation: ${conversationId}`);
    });

    // ==========================================
    // SCHEDULED MESSAGES EVENTS
    // ==========================================
    socket.on("schedule_message", async (data: {
      conversationId: string;
      content: string;
      scheduledFor: number;
      mediaUrl?: string;
      mediaType?: string;
    }, callback?: Function) => {
      const { conversationId, content, scheduledFor, mediaUrl, mediaType } = data || {};
      if (!conversationId || (!content && !mediaUrl) || !scheduledFor) {
        if (callback) callback({ success: false, error: "Invalid parameters" });
        return;
      }

      const scheduledMsg: ScheduledMsg = {
        id: `sched_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
        conversationId,
        senderId: userId,
        content: content || "",
        scheduledFor,
        mediaUrl,
        mediaType: mediaType || "TEXT",
        createdAt: Date.now(),
      };

      scheduledMessagesStore.set(scheduledMsg.id, scheduledMsg);
      flushScheduledMessagesToDisk();
      console.log(`[SCHEDULED MSG] Scheduled for ${new Date(scheduledFor).toISOString()}: ${scheduledMsg.id}`);

      const userScheduled = Array.from(scheduledMessagesStore.values()).filter(
        (m) => m.conversationId === conversationId && m.senderId === userId
      );

      socket.emit("scheduled_messages_updated", {
        conversationId,
        scheduledMessages: userScheduled,
      });

      if (callback) callback({ success: true, scheduledMessage: scheduledMsg, scheduledMessages: userScheduled });
    });

    socket.on("get_scheduled_messages", (data: { conversationId: string }, callback?: Function) => {
      const { conversationId } = data || {};
      const userScheduled = Array.from(scheduledMessagesStore.values()).filter(
        (m) => m.conversationId === conversationId && m.senderId === userId
      );
      socket.emit("scheduled_messages_updated", {
        conversationId,
        scheduledMessages: userScheduled,
      });
      if (callback) callback({ success: true, scheduledMessages: userScheduled });
    });

    socket.on("cancel_scheduled_message", (data: { id: string; conversationId: string }, callback?: Function) => {
      const { id, conversationId } = data || {};
      const msg = scheduledMessagesStore.get(id);
      if (msg && msg.senderId === userId) {
        scheduledMessagesStore.delete(id);
        flushScheduledMessagesToDisk();
      }
      const userScheduled = Array.from(scheduledMessagesStore.values()).filter(
        (m) => m.conversationId === conversationId && m.senderId === userId
      );
      socket.emit("scheduled_messages_updated", {
        conversationId,
        scheduledMessages: userScheduled,
      });
      if (callback) callback({ success: true, scheduledMessages: userScheduled });
    });

    socket.on("send_scheduled_message_now", async (data: { id: string }, callback?: Function) => {
      const { id } = data || {};
      const msg = scheduledMessagesStore.get(id);
      if (msg && msg.senderId === userId) {
        scheduledMessagesStore.delete(id);
        flushScheduledMessagesToDisk();
        await executeScheduledMessage(io, msg);
        if (callback) callback({ success: true });
      } else {
        if (callback) callback({ success: false, error: "Not found" });
      }
    });

    // Handle real-time messaging with SUB-0.2MS ZERO-LAG DELIVERY
    const socketTempMessageCache = new Map<string, { messageId: string; createdAt: string; ts: number }>();

    socket.on("send_message", async (data: {
      id?: string;
      tempId?: string;
      conversationId: string;
      content: string;
      parentMessageId?: string;
      mediaUrl?: string;
      mediaType?: string;
      isForwarded?: boolean;
      isViewOnce?: boolean;
      latitude?: number;
      longitude?: number;
      locationTitle?: string;
      isLiveLocation?: boolean;
      liveExpiresAt?: string | Date;
    }, callback?: (response: any) => void) => {
      try {
        const {
          id: clientMessageId,
          tempId,
          conversationId,
          content,
          parentMessageId,
          mediaUrl,
          mediaType,
          isForwarded,
          isViewOnce,
          latitude,
          longitude,
          locationTitle,
          isLiveLocation,
          liveExpiresAt
        } = data;

        const effectiveTempId = tempId || clientMessageId;

        // Allow empty content for media & location messages
        if (!mediaUrl && !latitude && (!content || !content.trim())) return;

        // Idempotency guard: if the same tempId arrives again over a flaky socket, re-ACK without creating a duplicate DB row
        if (effectiveTempId && typeof effectiveTempId === "string") {
          const dedupKey = `${conversationId}:${effectiveTempId}`;
          const prevSent = socketTempMessageCache.get(dedupKey);
          if (prevSent && Date.now() - prevSent.ts < 300_000) {
            socket.emit("message_sent", {
              tempId: effectiveTempId,
              messageId: prevSent.messageId,
              conversationId,
            });
            if (typeof callback === "function") {
              try {
                callback({
                  status: "ok",
                  tempId: effectiveTempId,
                  messageId: prevSent.messageId,
                  conversationId,
                  createdAt: prevSent.createdAt,
                });
              } catch (_) {}
            }
            return;
          }
        }

        // Fast participant lookup via in-memory cache
        const now = Date.now();
        let cached = convParticipantsCache.get(conversationId);
        if (!cached || now - cached.timestamp > 300000) {
          const fetched = await prisma.participant.findMany({
            where: { conversationId },
            select: {
              userId: true,
              conversation: { select: { isGroup: true, name: true } },
            },
          });
          cached = {
            userIds: fetched.map((p) => p.userId),
            isGroup: fetched[0]?.conversation?.isGroup || false,
            name: fetched[0]?.conversation?.name || "",
            timestamp: now,
          };
          convParticipantsCache.set(conversationId, cached);
        }

        // Fast in-memory block check for direct messages
        if (!cached.isGroup) {
          const otherUserId = cached.userIds.find((pId) => pId !== userId);
          if (otherUserId) {
            const blocked = await isUserBlocked(userId, otherUserId);
            if (blocked) {
              socket.emit("message_error", { conversationId, error: "blocked" });
              return;
            }
          }
        }

        // ⚡️ 0.2MS SUB-MILLISECOND IMMEDIATE BROADCAST (ZERO-KNOWLEDGE OPAQUE CIPHERTEXT)
        const messageId = (clientMessageId && !clientMessageId.startsWith("temp"))
          ? clientMessageId
          : `msg_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        if (effectiveTempId && typeof effectiveTempId === "string") {
          socketTempMessageCache.set(`${conversationId}:${effectiveTempId}`, {
            messageId,
            createdAt: new Date().toISOString(),
            ts: Date.now(),
          });
          if (socketTempMessageCache.size > 200) {
            const oldestKey = socketTempMessageCache.keys().next().value;
            if (oldestKey) socketTempMessageCache.delete(oldestKey);
          }
        }
        const instantMessage: any = {
          id: messageId,
          content: content ? content.trim() : "",
          conversationId,
          senderId: userId,
          parentMessageId: parentMessageId || null,
          mediaUrl: mediaUrl || null,
          mediaType: mediaType || (latitude ? "LOCATION" : "TEXT"),
          isForwarded: isForwarded || false,
          isViewOnce: isViewOnce || false,
          latitude: latitude ?? null,
          longitude: longitude ?? null,
          locationTitle: locationTitle || null,
          isLiveLocation: isLiveLocation || false,
          liveExpiresAt: liveExpiresAt ? new Date(liveExpiresAt).toISOString() : null,
          createdAt: new Date().toISOString(),
          sender: {
            id: userId,
            username,
            avatarUrl: socket.avatarUrl || null,
          },
        };

        const participantUserIds = cached.userIds;
        const otherParticipantIds = participantUserIds.filter((pId) => pId !== userId);
        const onlineRecipients = otherParticipantIds.filter((pId) => onlineUsers.has(pId));
        const initialReceipts = otherParticipantIds.map((pId) => ({
          userId: pId,
          status: onlineUsers.has(pId) ? "DELIVERED" : "SENT",
        }));
        instantMessage.receipts = initialReceipts;

        // 🚀 SUB-0.2MS IMMEDIATE BROADCAST (ZERO WAIT)
        io.to(conversationId).emit("new_message", {
          message: instantMessage,
          conversationId,
          tempId: effectiveTempId,
        });

        // Acknowledge back to sender immediately so client status turns to sent
        socket.emit("message_sent", {
          tempId: effectiveTempId,
          messageId,
          conversationId,
        });

        if (typeof callback === "function") {
          try {
            callback({
              status: "ok",
              tempId: effectiveTempId,
              messageId,
              conversationId,
              createdAt: instantMessage.createdAt,
            });
          } catch (cbErr) {
            console.error("Error invoking send_message callback:", cbErr);
          }
        }

        if (onlineRecipients.length > 0) {
          io.to(conversationId).emit("messages_delivered", {
            conversationId,
            messageIds: [messageId],
            userId: onlineRecipients[0],
          });
        }

        // Deliver to participant devices NOT currently active in this conversation room
        participantUserIds.forEach((pId) => {
          if (pId !== userId) {
            io.to(pId).except(conversationId).emit("new_message", {
              message: instantMessage,
              conversationId,
            });
          }
        });

        // Asynchronous DB Persistence & Push Notifications (Non-blocking)
        setImmediate(async () => {
          try {
            // Zero-Knowledge E2EE: Persist opaque client ciphertext directly to DB
            const dbMessage = await prisma.message.create({
              data: {
                id: messageId,
                content: content ? content.trim() : "",
                conversationId,
                senderId: userId,
                parentMessageId: parentMessageId || null,
                mediaUrl: mediaUrl || null,
                mediaType: (mediaType as any) || (latitude ? "LOCATION" : "TEXT"),
                isForwarded: isForwarded || false,
                // Phase 26: cap forward hop count at 5 (WhatsApp limit)
                forwardCount: isForwarded ? Math.min(((data as any).forwardCount ?? 0) + 1, 5) : 0,
                isViewOnce: isViewOnce || false,
                latitude: latitude ?? null,
                longitude: longitude ?? null,
                locationTitle: locationTitle || null,
                isLiveLocation: isLiveLocation || false,
                liveExpiresAt: liveExpiresAt ? new Date(liveExpiresAt) : null,
                // Phase 22: set expiresAt from conversation disappearing timer
                expiresAt: timerToExpiresAt(await getConvDisappearingTimer(conversationId)),
              },
            });

            await prisma.conversation.update({
              where: { id: conversationId },
              data: { updatedAt: new Date() },
            });

            // Deliveries & FCM Push
            const otherParticipantIds = participantUserIds.filter((pId) => pId !== userId);
            const receiptsToCreate = otherParticipantIds.map((pId) => ({
              messageId: dbMessage.id,
              userId: pId,
              status: onlineUsers.has(pId) ? "DELIVERED" : "SENT",
            }));

            if (receiptsToCreate.length > 0) {
              await prisma.messageReceipt.createMany({
                data: receiptsToCreate,
                skipDuplicates: true,
              });
            }

            // Push notifications for offline recipients (Zero extra sender query)
            const offlineParticipantIds = otherParticipantIds.filter((pId) => !onlineUsers.has(pId));
            if (offlineParticipantIds.length > 0) {
              const recipientUsers = await prisma.user.findMany({
                where: { id: { in: offlineParticipantIds } },
                select: { fcmToken: true },
              });
              const pushTitle = cached?.isGroup ? `${cached.name}` : `${username}`;
              const isMedia = mediaUrl || (mediaType && mediaType !== "TEXT");
              const pushBody = isMedia
                ? `Sent ${mediaType || "media"}`
                : "New message";

              for (const u of recipientUsers) {
                if (u.fcmToken) {
                  sendPushNotification(u.fcmToken, pushTitle, pushBody, {
                    type: "MESSAGE_SYNC",
                    conversationId,
                    messageId: dbMessage.id,
                    senderId: userId,
                    senderName: username,
                    content: dbMessage.content,
                    iv: (dbMessage as any).iv || "",
                    mediaType: dbMessage.mediaType || "TEXT",
                    mediaUrl: dbMessage.mediaUrl || "",
                    createdAt: dbMessage.createdAt.toISOString(),
                  });
                }
              }
            }

            // WhatsApp Meta AI In-Chat Mentions (@ai / @dolsyx)
            const cleanContent = content ? content.trim() : "";
            const isAiMention = /(^|\s)@(ai|dolsyx)\b/i.test(cleanContent);
            if (isAiMention) {
              const prompt = cleanContent.replace(/@(ai|dolsyx)/gi, "").trim();
              if (prompt.length > 0) {
                // Show AI typing indicator in conversation room
                io.to(conversationId).emit("typing_start", {
                  conversationId,
                  userId: "dolsyx_ai_bot",
                  username: "DOLSYX AI",
                });

                // Generate AI response asynchronously without blocking socket pipeline
                setImmediate(async () => {
                  try {
                    const aiResult = await AIService.chat(prompt, {
                      userId,
                      username,
                      conversationId,
                      enableTools: true,
                    });

                    // Stop typing indicator
                    io.to(conversationId).emit("typing_stop", {
                      conversationId,
                      userId: "dolsyx_ai_bot",
                    });

                    const replyText = aiResult?.text?.trim();
                    if (replyText) {
                      let aiBotUser = await prisma.user.findFirst({
                        where: { username: "DOLSYX AI" },
                        select: { id: true, username: true, avatarUrl: true },
                      });

                      if (!aiBotUser) {
                        aiBotUser = await prisma.user.create({
                          data: {
                            username: "DOLSYX AI",
                            email: "ai@dolsyx.internal",
                            phoneNumber: "+00000000000",
                            avatarUrl: "https://dolsyx.vercel.app/dolsyx-logo.png",
                            bio: "DOLSYX Meta AI Assistant",
                          },
                          select: { id: true, username: true, avatarUrl: true },
                        });
                      }

                      // Persist AI response
                      const aiDbMsg = await prisma.message.create({
                        data: {
                          content: replyText,
                          conversationId,
                          senderId: aiBotUser.id,
                          mediaType: "TEXT",
                        },
                        include: {
                          sender: {
                            select: {
                              id: true,
                              username: true,
                              avatarUrl: true,
                            },
                          },
                          parentMessage: true,
                          receipts: true,
                        },
                      });

                      // Broadcast AI response to conversation room and participants
                      io.to(conversationId).emit("new_message", {
                        message: aiDbMsg,
                        conversationId,
                      });

                      participantUserIds.forEach((pId) => {
                        io.to(pId).emit("new_message", {
                          message: aiDbMsg,
                          conversationId,
                        });
                      });
                    }
                  } catch (aiErr) {
                    console.error("[In-Chat AI] Error in AI mention reply:", aiErr);
                    io.to(conversationId).emit("typing_stop", {
                      conversationId,
                      userId: "dolsyx_ai_bot",
                    });
                  }
                });
              }
            }
          } catch (bgErr) {
            console.error("Background task error in send_message:", bgErr);
          }
        });
      } catch (error) {
        console.error("Socket send_message error:", error);
      }
    });

    // Handle reactions
    socket.on("add_reaction", async (data: { messageId: string; conversationId: string; emoji: string }) => {
      try {
        const { messageId, conversationId, emoji } = data;
        if (!messageId || !conversationId || !emoji) return;

        // Atomic upsert reaction (only one per user per message in 1 DB roundtrip)
        await prisma.messageReaction.upsert({
          where: { messageId_userId: { messageId, userId } },
          update: { emoji },
          create: { messageId, userId, emoji },
        });

        // Broadcast to conversation room safely
        io.to(conversationId).emit("reaction_added", {
          messageId,
          conversationId,
          userId,
          emoji
        });
      } catch (error) {
        console.error("Socket add_reaction error:", error);
      }
    });

    socket.on("remove_reaction", async (data: { messageId: string; conversationId: string }) => {
      try {
        const { messageId, conversationId } = data;
        if (!messageId || !conversationId) return;

        await prisma.messageReaction.deleteMany({
          where: { messageId, userId }
        });

        // Broadcast removal
        io.to(conversationId).emit("reaction_removed", {
          messageId,
          conversationId,
          userId
        });
      } catch (error) {
        console.error("Socket remove_reaction error:", error);
      }
    });

    // ─── Phase 22: Set Disappearing Timer ────────────────────────────────────────
    // Emitted by client when user changes disappearing timer in chat settings.
    socket.on("set_disappearing_timer", async (data: {
      conversationId: string;
      timer: string; // OFF | 24H | 7D | 90D
    }) => {
      try {
        const { conversationId, timer } = data;
        if (!conversationId || !["OFF", "24H", "7D", "90D"].includes(timer)) return;

        // Verify sender is participant
        const participant = await prisma.participant.findUnique({
          where: { userId_conversationId: { userId, conversationId } },
        });
        if (!participant) return;

        await prisma.conversation.update({
          where: { id: conversationId },
          data: { disappearingTimer: timer },
        });

        // Invalidate in-memory caches
        disappearingTimerCache.delete(conversationId);

        // Broadcast the updated timer to all conversation members
        io.to(conversationId).emit("disappearing_timer_updated", {
          conversationId,
          timer,
          updatedByUserId: userId,
          updatedByUsername: username,
        });
      } catch (error) {
        console.error("Socket set_disappearing_timer error:", error);
      }
    });

    // ─── Phase 23: Draft Message Save / Get ──────────────────────────────────────
    // Lightweight in-memory draft store keyed by `userId:conversationId`.
    // Survives socket disconnects within the same server process.
    // On multi-instance setups the client always sends its latest draft on focus.
    socket.on("save_draft", (data: { conversationId: string; text: string }) => {
      try {
        if (!data.conversationId) return;
        const key = `${userId}:${data.conversationId}`;
        if (data.text && data.text.trim().length > 0) {
          draftStore.set(key, data.text);
        } else {
          draftStore.delete(key);
        }
      } catch (error) {
        console.error("Socket save_draft error:", error);
      }
    });

    socket.on("get_draft", (data: { conversationId: string }, callback?: (res: any) => void) => {
      try {
        if (!data.conversationId || typeof callback !== "function") return;
        const key = `${userId}:${data.conversationId}`;
        callback({ draft: draftStore.get(key) || "" });
      } catch (error) {
        console.error("Socket get_draft error:", error);
      }
    });

    // ─── Phase 24: Schedule Message ───────────────────────────────────────────────
    socket.on("schedule_message", async (data: {
      conversationId: string;
      content: string;
      mediaUrl?: string;
      mediaType?: string;
      scheduledAt: string; // ISO UTC string
    }, callback?: (res: any) => void) => {
      try {
        const { conversationId, content, mediaUrl, mediaType, scheduledAt } = data;
        if (!conversationId || !content || !scheduledAt) {
          if (callback) callback({ success: false, error: "Missing required fields" });
          return;
        }

        const scheduledDate = new Date(scheduledAt);
        if (isNaN(scheduledDate.getTime()) || scheduledDate <= new Date()) {
          if (callback) callback({ success: false, error: "scheduledAt must be a future date" });
          return;
        }

        const scheduled = await prisma.scheduledMessage.create({
          data: {
            conversationId,
            senderId: userId,
            content,
            mediaUrl: mediaUrl || null,
            mediaType: (mediaType as any) || "TEXT",
            scheduledAt: scheduledDate,
          },
        });

        if (callback) callback({ success: true, scheduledMessageId: scheduled.id, scheduledAt: scheduled.scheduledAt.toISOString() });

        // Notify sender's device about the new scheduled message (for display in scheduled list)
        socket.emit("scheduled_message_created", {
          id: scheduled.id,
          conversationId,
          content,
          scheduledAt: scheduled.scheduledAt.toISOString(),
          status: "PENDING",
        });
      } catch (error) {
        console.error("Socket schedule_message error:", error);
        if (callback) callback({ success: false, error: "Internal error" });
      }
    });

    socket.on("cancel_scheduled_message", async (data: {
      scheduledMessageId: string;
    }, callback?: (res: any) => void) => {
      try {
        const { scheduledMessageId } = data;
        if (!scheduledMessageId) { if (callback) callback({ success: false }); return; }

        const updated = await prisma.scheduledMessage.updateMany({
          where: { id: scheduledMessageId, senderId: userId, status: "PENDING" },
          data: { status: "CANCELLED" },
        });

        if (callback) callback({ success: updated.count > 0 });
      } catch (error) {
        console.error("Socket cancel_scheduled_message error:", error);
        if (callback) callback({ success: false });
      }
    });

    const emitChatBroadcast = (chatId: string, participantIds: string[], event: string, payload: any) => {
      io.to(chatId).emit(event, payload);
      for (const pid of participantIds) {
        io.to(pid).except(chatId).emit(event, payload);
      }
    };

    // ─── Interactive Polls (Validated, Transactional, Anonymous-Safe) ─────────
    socket.on("poll:create", async (data: any, ack?: (res: any) => void) => {
      try {
        const chatId = data?.chatId || data?.conversationId;
        const result = await pollService.createPoll({
          userId,
          chatId,
          question: data?.question,
          options: data?.options,
          allowMultipleAnswers: Boolean(data?.allowMultipleAnswers),
          hideVoterIdentities: Boolean(data?.hideVoterIdentities),
          allowAddingOptions: Boolean(data?.allowAddingOptions),
          expiresAt: data?.expiresAt ?? null,
        });

        emitChatBroadcast(chatId, result.participantIds, "new_message", {
          message: result.message,
          conversationId: chatId,
        });
        emitChatBroadcast(chatId, result.participantIds, "poll:create", {
          chatId,
          conversationId: chatId,
          poll: result.publicPoll,
          message: result.message,
        });
        ack?.({ ok: true, poll: result.poll, message: result.message });
      } catch (err: any) {
        ack?.({ ok: false, message: err?.message || "Failed to create poll" });
      }
    });

    socket.on("poll:vote", async (data: any, ack?: (res: any) => void) => {
      try {
        const result = await pollService.voteOnPoll({
          userId,
          pollId: data?.pollId,
          optionId: data?.optionId,
          optionIds: data?.optionIds,
          action: data?.action,
        });

        const broadcastPayload = {
          chatId: result.chatId,
          conversationId: result.chatId,
          pollId: result.publicPoll.id,
          messageId: result.publicPoll.messageId,
          poll: result.publicPoll,
        };
        emitChatBroadcast(result.chatId, result.participantIds, "poll:vote:update", broadcastPayload);
        emitChatBroadcast(result.chatId, result.participantIds, "poll:results", broadcastPayload);
        ack?.({ ok: true, poll: result.poll });
      } catch (err: any) {
        ack?.({ ok: false, message: err?.message || "Failed to record vote" });
      }
    });

    socket.on("poll:option:add", async (data: any, ack?: (res: any) => void) => {
      try {
        const result = await pollService.addPollOption({
          userId,
          pollId: data?.pollId,
          optionText: data?.optionText,
        });
        const payload = {
          chatId: result.chatId,
          conversationId: result.chatId,
          pollId: data?.pollId,
          messageId: result.publicPoll.messageId,
          option: result.newOption,
          poll: result.publicPoll,
        };
        emitChatBroadcast(result.chatId, result.participantIds, "poll:option:add", payload);
        emitChatBroadcast(result.chatId, result.participantIds, "poll:results", payload);
        ack?.({ ok: true, option: result.newOption, poll: result.poll });
      } catch (err: any) {
        ack?.({ ok: false, message: err?.message || "Failed to add option" });
      }
    });

    socket.on("poll:edit", async (data: any, ack?: (res: any) => void) => {
      try {
        const result = await pollService.editPollQuestion({
          userId,
          pollId: data?.pollId,
          question: data?.question,
        });
        emitChatBroadcast(result.chatId, result.participantIds, "poll:results", {
          chatId: result.chatId,
          conversationId: result.chatId,
          pollId: data?.pollId,
          messageId: result.publicPoll.messageId,
          poll: result.publicPoll,
        });
        ack?.({ ok: true, poll: result.poll });
      } catch (err: any) {
        ack?.({ ok: false, message: err?.message || "Failed to edit poll" });
      }
    });

    socket.on("poll:close", async (data: any, ack?: (res: any) => void) => {
      try {
        const result = await pollService.closePoll({
          userId,
          pollId: data?.pollId,
        });
        emitChatBroadcast(result.chatId, result.participantIds, "poll:close", {
          chatId: result.chatId,
          conversationId: result.chatId,
          pollId: data?.pollId,
          messageId: result.publicPoll.messageId,
          poll: result.publicPoll,
        });
        ack?.({ ok: true, poll: result.poll });
      } catch (err: any) {
        ack?.({ ok: false, message: err?.message || "Failed to close poll" });
      }
    });

    socket.on("poll:delete", async (data: any, ack?: (res: any) => void) => {
      try {
        const scope = data?.scope === "ME" ? "ME" : "EVERYONE";
        const result = await pollService.deletePoll({
          userId,
          pollId: data?.pollId,
          scope,
        });
        if (result.scope === "EVERYONE") {
          emitChatBroadcast(result.chatId, result.participantIds, "poll:delete", {
            chatId: result.chatId,
            conversationId: result.chatId,
            pollId: data?.pollId,
            messageId: result.messageId,
          });
          if (result.messageId) {
            emitChatBroadcast(result.chatId, result.participantIds, "message_deleted", {
              conversationId: result.chatId,
              messageId: result.messageId,
            });
          }
        }
        ack?.({ ok: true, ...result });
      } catch (err: any) {
        ack?.({ ok: false, message: err?.message || "Failed to delete poll" });
      }
    });

    socket.on("poll:results", async (data: any, ack?: (res: any) => void) => {
      try {
        const poll = await pollService.getPollDetails({
          userId,
          pollId: data?.pollId,
        });
        ack?.({ ok: true, poll });
      } catch (err: any) {
        ack?.({ ok: false, message: err?.message || "Failed to load poll results" });
      }
    });

    // Handle marking messages as read
    socket.on("mark_read", async (data: { conversationId: string }) => {
      try {
        const { conversationId } = data;
        if (!conversationId) return;

        // Respect Read Receipts privacy for broadcasting
        const user = await prisma.user.findUnique({ where: { id: userId }, select: { readReceipts: true } });

        // Find messages sent by others that don't have a READ receipt for this user
        const messagesToRead = await prisma.message.findMany({
          where: {
            conversationId,
            senderId: { not: userId },
            receipts: {
              none: {
                userId,
                status: "READ",
              },
            },
          },
          select: { id: true },
        });

        if (messagesToRead.length > 0) {
          const messageIds = messagesToRead.map((m) => m.id);

          // Use updateMany since receipts are created during send_message.
          // For safety, we will just update existing receipts to READ.
          await prisma.messageReceipt.updateMany({
            where: {
              messageId: { in: messageIds },
              userId,
            },
            data: {
              status: "READ",
            },
          });
          
          // Legacy messages that might not have a receipt at all:
          // We can find any messages that still don't have a receipt and create them.
          const updatedReceipts = await prisma.messageReceipt.findMany({
            where: { messageId: { in: messageIds }, userId },
            select: { messageId: true }
          });
          const updatedMessageIds = new Set(updatedReceipts.map(r => r.messageId));
          const missingReceiptMessageIds = messageIds.filter(id => !updatedMessageIds.has(id));
          
          if (missingReceiptMessageIds.length > 0) {
            await prisma.messageReceipt.createMany({
              data: missingReceiptMessageIds.map((mId) => ({
                messageId: mId,
                userId,
                status: "READ",
              })),
              skipDuplicates: true,
            });
          }

          // Broadcast to everyone in the conversation room ONLY if they have read receipts enabled
          if (user?.readReceipts !== false) {
            io.to(conversationId).emit("messages_read", {
              conversationId,
              userId, // The user who read the messages
            });
          }
          
          // ALWAYS emit to the user's personal room so their other logged-in devices sync the unread count drop
          io.to(userId).emit("messages_read", {
            conversationId,
            userId,
          });
        }
      } catch (error) {
        console.error("Socket mark_read error:", error);
      }
    });

    // Handle marking messages as delivered when recipient client receives them (WhatsApp double grey checkmark)
    socket.on("mark_delivered", async (data: { conversationId: string; messageIds?: string[] }) => {
      try {
        const { conversationId, messageIds } = data;
        if (!conversationId) return;

        const whereCondition: any = {
          conversationId,
          senderId: { not: userId },
          receipts: {
            some: {
              userId,
              status: "SENT",
            },
          },
        };
        if (messageIds && messageIds.length > 0) {
          whereCondition.id = { in: messageIds };
        }

        const messagesToDeliver = await prisma.message.findMany({
          where: whereCondition,
          select: { id: true },
        });

        if (messagesToDeliver.length > 0) {
          const ids = messagesToDeliver.map((m) => m.id);
          await prisma.messageReceipt.updateMany({
            where: {
              messageId: { in: ids },
              userId,
              status: "SENT",
            },
            data: { status: "DELIVERED" },
          });

          io.to(conversationId).emit("messages_delivered", {
            conversationId,
            messageIds: ids,
            userId,
          });
        }
      } catch (error) {
        console.error("Socket mark_delivered error:", error);
      }
    });

    // Handle edit message
    socket.on("edit_message", async (data: { messageId: string; content: string }) => {
      try {
        const { messageId, content } = data;
        if (!content || !content.trim()) return;

        // Verify message ownership
        const existing = await prisma.message.findUnique({
          where: { id: messageId },
        });

        if (!existing || existing.senderId !== userId) return;

        // Zero-Knowledge E2EE: Update message with opaque client ciphertext
        const updatedMessage = await prisma.message.update({
          where: { id: messageId },
          data: {
            content: content ? content.trim() : "",
            isEdited: true,
          },
          include: {
            sender: {
              select: {
                id: true,
                username: true,
                avatarUrl: true,
              },
            },
            parentMessage: {
              include: {
                sender: {
                  select: {
                    id: true,
                    username: true,
                  },
                },
              },
            },
          },
        });

        // Broadcast edit to all participants (direct ciphertext)
        const decryptedMessage = {
          ...updatedMessage,
          content: content ? content.trim() : "",
          parentMessage: updatedMessage.parentMessage || null,
        };

        // Find conversation participants
        const participants = await prisma.participant.findMany({
          where: { conversationId: existing.conversationId },
          select: { userId: true },
        });

        // Broadcast edit to all participants
        participants.forEach((participant) => {
          io.to(participant.userId).emit("message_edited", {
            message: decryptedMessage,
            conversationId: existing.conversationId,
          });
        });
      } catch (error) {
        console.error("Socket edit_message error:", error);
      }
    });

    // Handle delete message (Delete for me vs. Delete for everyone)
    socket.on("delete_message", async (data: { messageId: string; deleteType: "everyone" | "me" }) => {
      try {
        const { messageId, deleteType } = data;

        const existing = await prisma.message.findUnique({
          where: { id: messageId },
          include: {
            sender: true,
          },
        });

        if (!existing) return;

        if (deleteType === "everyone") {
          // Verify message ownership: only the sender can delete for everyone
          if (existing.senderId !== userId) return;

          // Soft delete: mark message as deleted but keep it in DB
          // so others can see the placeholder "This message was deleted"
          await prisma.message.update({
            where: { id: messageId },
            data: {
              isDeleted: true,
              content: "This message was deleted",
              mediaUrl: null, // clear media
              mediaType: "TEXT",
            },
          });

          // Find conversation participants
          const participants = await prisma.participant.findMany({
            where: { conversationId: existing.conversationId },
            select: { userId: true },
          });

          const deletePayload = {
            messageId,
            conversationId: existing.conversationId,
            isDeleted: true,
            content: "This message was deleted",
          };

          // Broadcast message_deleted to participants and conversation room (do NOT emit message_edited)
          participants.forEach((participant) => {
            io.to(participant.userId).emit("message_deleted", deletePayload);
          });
          io.to(existing.conversationId).emit("message_deleted", deletePayload);
        } else if (deleteType === "me") {
          // Delete for me: Create a record in DeletedMessage
          await prisma.deletedMessage.upsert({
            where: {
              messageId_userId: {
                messageId,
                userId,
              },
            },
            update: {},
            create: {
              messageId,
              userId,
            },
          });

          // Emit to the current user's socket room only
          io.to(userId).emit("message_deleted_for_me", {
            messageId,
            conversationId: existing.conversationId,
          });
        }
      } catch (error) {
        console.error("Socket delete_message error:", error);
      }
    });

    // Helper to save call log messages and broadcast to participants
    const saveAndBroadcastCallLog = async (
      conversationId: string,
      senderId: string,
      callType: "audio" | "video",
      logStatus: string
    ) => {
      try {
        if (!conversationId) return;

        const message = await prisma.message.create({
          data: {
            content: logStatus,
            conversationId,
            senderId,
            mediaUrl: callType,
            mediaType: "CALL_LOG",
          },
          include: {
            sender: {
              select: {
                id: true,
                username: true,
                avatarUrl: true,
              },
            },
            receipts: true,
          },
        });

        // Touch conversation timestamp
        await prisma.conversation.update({
          where: { id: conversationId },
          data: { updatedAt: new Date() },
        });

        // Find conversation participants
        const participants = await prisma.participant.findMany({
          where: { conversationId },
          select: { userId: true },
        });

        const receiptsData = [];
        for (const participant of participants) {
          if (participant.userId === senderId) continue;

          const roomSockets = io.sockets.adapter.rooms.get(conversationId);
          const userSockets = onlineUsers.get(participant.userId);

          let status = "SENT";
          if (userSockets && roomSockets) {
            const isViewing = Array.from(userSockets).some(sid => roomSockets.has(sid));
            status = isViewing ? "READ" : "DELIVERED";
          } else if (onlineUsers.has(participant.userId)) {
            status = "DELIVERED";
          }

          const receipt = await prisma.messageReceipt.create({
            data: {
              messageId: message.id,
              userId: participant.userId,
              status,
            },
          });
          receiptsData.push(receipt);
        }
        (message as any).receipts = receiptsData;

        participants.forEach((participant) => {
          io.to(participant.userId).emit("new_message", {
            message,
            conversationId,
          });
        });
      } catch (err) {
        console.error("Error saving call log message:", err);
      }
    };

    // Caller sends offer → forward to recipient as incoming call notification
    socket.on("call_offer", async (data: {
      targetUserId: string;
      offer: RTCSessionDescriptionInit;
      callType: "audio" | "video";
      conversationId: string;
      callerName: string;
      callerAvatar: string | null;
      isRenegotiation?: boolean;
    }) => {
      // Check if target user is ALREADY engaged in a DIFFERENT active call
      const existingCallConv = activeCallUsers.get(data.targetUserId);
      if (existingCallConv && existingCallConv !== data.conversationId) {
        io.to(userId).emit("call_busy", {
          targetUserId: data.targetUserId,
          conversationId: data.conversationId,
        });
        return;
      }

      activeCallUsers.set(userId, data.conversationId);
      activeCallUsers.set(data.targetUserId, data.conversationId);

      io.to(data.targetUserId).emit("call_incoming", {
        callerId: userId,
        callerName: data.callerName || username,
        callerAvatar: data.callerAvatar || null,
        callerAvatarUrl: data.callerAvatar || null,
        offer: data.offer,
        callType: data.callType,
        conversationId: data.conversationId,
      });

      if (data.isRenegotiation) return;

      // ALWAYS send FCM push notification for incoming calls to guarantee arrival on backgrounded/killed/locked devices
      try {
        const recipientUser = await prisma.user.findUnique({
          where: { id: data.targetUserId },
          select: { fcmToken: true },
        });
        if (recipientUser?.fcmToken) {
          const callTypeString = data.callType === "video" ? "Video Call" : "Audio Call";
          sendPushNotification(
            recipientUser.fcmToken,
            `Incoming ${callTypeString}`,
            `${data.callerName || username} is calling you`,
            {
              conversationId: data.conversationId,
              callType: data.callType,
              callerId: userId,
              callerName: data.callerName || username,
              callerAvatarUrl: data.callerAvatar || "",
              type: "CALL",
            }
          );
        }
      } catch (e) {
        console.error("Failed to send call push notification:", e);
      }
    });

    // Receiver requests SDP offer if launched without initial offer (e.g. from background push notification)
    socket.on("request_call_offer", (data: { callerId: string; conversationId: string }) => {
      io.to(data.callerId).emit("request_call_offer", {
        requesterId: userId,
        conversationId: data.conversationId,
      });
    });

    // Receiver accepts the call → send SDP answer back to caller
    socket.on("call_answer", (data: { callerId: string; answer: RTCSessionDescriptionInit }) => {
      io.to(data.callerId).emit("call_answered", {
        answer: data.answer,
        answererId: userId,
      });
      // Notify receiver's other devices that the call was answered elsewhere
      socket.broadcast.to(userId).emit("call_ended", { status: "answered_elsewhere" });
    });

    // Receiver rejects the call
    socket.on("call_reject", (data: { callerId: string; conversationId: string; callType: "audio" | "video" }) => {
      activeCallUsers.delete(userId);
      if (data.callerId && activeCallUsers.get(data.callerId) === data.conversationId) {
        activeCallUsers.delete(data.callerId);
      }

      io.to(data.callerId).emit("call_rejected", { rejecterId: userId });
      io.to(data.callerId).emit("call_ended", { status: "rejected", endedBy: userId });
      io.to(userId).emit("call_ended", { status: "rejected", endedBy: userId });
      if (data.conversationId) {
        io.to(data.conversationId).emit("call_ended", { status: "rejected", endedBy: userId });
        saveAndBroadcastCallLog(data.conversationId, data.callerId, data.callType, "declined");
      }
    });

    // Either side ends the active call
    socket.on("call_end", (data: {
      peerId: string;
      conversationId: string;
      callType: "audio" | "video";
      status: "missed" | "connected";
      duration?: number;
      callerId?: string;
    }) => {
      activeCallUsers.delete(userId);
      if (data.peerId && activeCallUsers.get(data.peerId) === data.conversationId) {
        activeCallUsers.delete(data.peerId);
      }
      if (data.callerId && activeCallUsers.get(data.callerId) === data.conversationId) {
        activeCallUsers.delete(data.callerId);
      }

      if (data.peerId) {
        io.to(data.peerId).emit("call_ended", { endedBy: userId });
      }
      io.to(userId).emit("call_ended", { endedBy: userId });
      if (data.conversationId) {
        io.to(data.conversationId).emit("call_ended", { endedBy: userId });
        const originalCallerId = data.callerId || (data.status === "missed" ? userId : (userId === data.peerId ? userId : data.peerId));
        const logContent = data.status === "connected" ? `connected:${data.duration || 0}` : "missed";
        saveAndBroadcastCallLog(data.conversationId, originalCallerId, data.callType, logContent);
      }
    });

    // Exchange ICE candidates for NAT traversal
    socket.on("ice_candidate", (data: { targetUserId: string; candidate: RTCIceCandidateInit }) => {
      io.to(data.targetUserId).emit("ice_candidate", {
        candidate: data.candidate,
        fromUserId: userId,
      });
    });

    // Mesh Group Call: Notify an existing participant to connect to a newly added user
    socket.on("user_added_to_call", (data: { targetUserId: string; newUserId: string; newUserName: string; conversationId: string; callType: "audio" | "video" }) => {
      io.to(data.targetUserId).emit("user_added_to_call", {
        newUserId: data.newUserId,
        newUserName: data.newUserName,
        conversationId: data.conversationId,
        callType: data.callType,
      });
    });

    // Screen Share Request Signaling (Accept / Decline flow)
    socket.on("screen_share_request", (data: { targetUserId: string; conversationId: string; senderName: string }) => {
      io.to(data.targetUserId).emit("screen_share_request", {
        senderId: userId,
        senderName: data.senderName || username,
        conversationId: data.conversationId,
      });
    });

    socket.on("screen_share_accept", (data: { targetUserId: string; conversationId: string }) => {
      io.to(data.targetUserId).emit("screen_share_accept", {
        accepterId: userId,
        conversationId: data.conversationId,
      });
    });

    socket.on("screen_share_decline", (data: { targetUserId: string; conversationId: string }) => {
      io.to(data.targetUserId).emit("screen_share_decline", {
        declinerId: userId,
        conversationId: data.conversationId,
      });
    });

    // Handle View Once Media Opened
    socket.on("view_once_opened", async (data: { messageId: string; conversationId: string }) => {
      try {
        const { messageId, conversationId } = data;
        const updatedMsg = await prisma.message.update({
          where: { id: messageId },
          data: {
            isViewed: true,
            viewedAt: new Date(),
            mediaUrl: null, // Wipe media URL once opened
          },
        });

        const participants = await prisma.participant.findMany({
          where: { conversationId },
          select: { userId: true },
        });

        io.to(conversationId).emit("view_once_opened", {
          messageId,
          conversationId,
          viewerId: userId,
        });

        participants.forEach((p) => {
          io.to(p.userId).emit("view_once_opened", {
            messageId,
            conversationId,
            viewerId: userId,
          });
        });
      } catch (err) {
        console.error("Error in view_once_opened socket handler:", err);
      }
    });

    // ─── WhatsApp-Level Live Location Sharing & Requests ─────────────────────
    const emitLocBroadcast = (chatId: string, participantIds: string[], event: string, payload: any) => {
      io.to(chatId).emit(event, payload);
      for (const pid of participantIds) {
        io.to(pid).except(chatId).emit(event, payload);
      }
    };

    socket.on("location:start", async (data: any, ack?: (res: any) => void) => {
      try {
        const chatId = data?.chatId || data?.conversationId;
        const result = await locationService.startLiveLocation({
          userId,
          chatId,
          durationMinutes: Number(data?.durationMinutes ?? 15),
          latitude: data?.latitude,
          longitude: data?.longitude,
          accuracy: data?.accuracy,
          speed: data?.speed,
          heading: data?.heading,
          caption: data?.caption,
          requestId: data?.requestId,
        });

        emitLocBroadcast(chatId, result.participantIds, "new_message", {
          message: result.message,
          conversationId: chatId,
        });
        emitLocBroadcast(chatId, result.participantIds, "location:start", {
          chatId,
          conversationId: chatId,
          session: result.session,
          message: result.message,
        });
        for (const oldId of result.stoppedPreviousIds) {
          emitLocBroadcast(chatId, result.participantIds, "location:stop", {
            chatId,
            conversationId: chatId,
            sessionId: oldId,
            userId,
          });
        }
        if (result.updatedRequest) {
          emitLocBroadcast(chatId, result.participantIds, "location:request:accepted", {
            chatId,
            request: result.updatedRequest,
            session: result.session,
          });
        }
        ack?.({ ok: true, session: result.session, message: result.message });
      } catch (err: any) {
        ack?.({ ok: false, message: err?.message || "Failed to start live location" });
      }
    });

    socket.on("location:update", async (data: any, ack?: (res: any) => void) => {
      try {
        const result = await locationService.updateLiveLocation({
          userId,
          sessionId: data?.sessionId,
          latitude: data?.latitude,
          longitude: data?.longitude,
          accuracy: data?.accuracy,
          speed: data?.speed,
          heading: data?.heading,
          timestamp: data?.timestamp,
        });

        if (result.expired) {
          emitLocBroadcast(result.session.chatId, result.participantIds, "location:expired", {
            chatId: result.session.chatId,
            conversationId: result.session.chatId,
            sessionId: result.session.id,
            messageId: result.session.messageId,
            userId,
            session: result.session,
          });
          ack?.({ ok: false, expired: true, session: result.session });
          return;
        }

        emitLocBroadcast(result.session.chatId, result.participantIds, "location:update", {
          chatId: result.session.chatId,
          conversationId: result.session.chatId,
          sessionId: result.session.id,
          messageId: result.session.messageId,
          userId,
          latitude: result.session.latitude,
          longitude: result.session.longitude,
          accuracy: result.session.accuracy,
          speed: result.session.speed,
          heading: result.session.heading,
          timestamp: result.session.lastUpdatedAt,
          remainingMs: result.session.remainingMs,
          session: result.session,
        });
        ack?.({ ok: true, session: result.session });
      } catch (err: any) {
        ack?.({ ok: false, message: err?.message || "Failed to update live location" });
      }
    });

    socket.on("location:stop", async (data: any, ack?: (res: any) => void) => {
      try {
        const result = await locationService.stopLiveLocation({
          userId,
          sessionId: data?.sessionId,
          messageId: data?.messageId,
        });
        emitLocBroadcast(result.session.chatId, result.participantIds, "location:stop", {
          chatId: result.session.chatId,
          conversationId: result.session.chatId,
          sessionId: result.session.id,
          messageId: result.session.messageId,
          userId,
          session: result.session,
        });
        ack?.({ ok: true, session: result.session });
      } catch (err: any) {
        ack?.({ ok: false, message: err?.message || "Failed to stop live location" });
      }
    });

    socket.on("location:request", async (data: any, ack?: (res: any) => void) => {
      try {
        const chatId = data?.chatId || data?.conversationId;
        const result = await locationService.createLocationRequest({
          userId,
          chatId,
          targetUserId: data?.targetUserId,
          note: data?.note,
        });
        emitLocBroadcast(chatId, result.participantIds, "new_message", {
          message: result.message,
          conversationId: chatId,
        });
        emitLocBroadcast(chatId, result.participantIds, "location:request", {
          chatId,
          conversationId: chatId,
          request: result.request,
          message: result.message,
        });
        ack?.({ ok: true, request: result.request, message: result.message });
      } catch (err: any) {
        ack?.({ ok: false, message: err?.message || "Failed to request location" });
      }
    });

    socket.on("location:request:respond", async (data: any, ack?: (res: any) => void) => {
      try {
        const result = await locationService.respondToLocationRequest({
          userId,
          requestId: data?.requestId,
          action: data?.action,
          latitude: data?.latitude,
          longitude: data?.longitude,
          accuracy: data?.accuracy,
          speed: data?.speed,
          heading: data?.heading,
          durationMinutes: data?.durationMinutes,
          caption: data?.caption,
        });
        const chatId = result.request?.chatId;
        if (chatId) {
          if (result.status === "REJECTED") {
            emitLocBroadcast(chatId, result.participantIds, "location:request:rejected", {
              chatId,
              conversationId: chatId,
              request: result.request,
            });
          } else {
            if ("message" in result && result.message) {
              emitLocBroadcast(chatId, result.participantIds, "new_message", {
                message: result.message,
                conversationId: chatId,
              });
            }
            emitLocBroadcast(chatId, result.participantIds, "location:request:accepted", {
              chatId,
              conversationId: chatId,
              request: result.request,
              session: "session" in result ? result.session : undefined,
              message: "message" in result ? result.message : undefined,
            });
            if ("session" in result && result.session) {
              emitLocBroadcast(chatId, result.participantIds, "location:start", {
                chatId,
                conversationId: chatId,
                session: result.session,
                message: "message" in result ? result.message : undefined,
              });
            }
          }
        }
        ack?.({ ok: true, ...result });
      } catch (err: any) {
        ack?.({ ok: false, message: err?.message || "Failed to respond to location request" });
      }
    });

    socket.on("location:status", async (data: any, ack?: (res: any) => void) => {
      try {
        const chatId = data?.chatId || data?.conversationId;
        const statusData = await locationService.getActiveLocationsForChat({ userId, chatId });
        socket.emit("location:status", { chatId, ...statusData });
        ack?.({ ok: true, chatId, ...statusData });
      } catch (err: any) {
        ack?.({ ok: false, message: err?.message || "Failed to load active locations" });
      }
    });

    // Pin / Unpin Contact
    socket.on("pin_contact", async (data: { conversationId: string; pin: boolean }) => {
      try {
        const { conversationId, pin } = data;
        if (pin) {
          const pinnedCount = await prisma.participant.count({
            where: { userId, isPinned: true },
          });
          if (pinnedCount >= 3) {
            socket.emit("error_message", { message: "Maximum 3 pinned chats allowed." });
            return;
          }
        }
        await prisma.participant.update({
          where: { userId_conversationId: { userId, conversationId } },
          data: { isPinned: pin, pinnedAt: pin ? new Date() : null },
        });
        socket.emit("contact_pinned_updated", { conversationId, isPinned: pin });
      } catch (err) {
        console.error("Error toggling pinned contact:", err);
      }
    });

    // Pin / Unpin Message
    socket.on("pin_message", async (data: { conversationId: string; messageId: string; durationHours?: number }) => {
      try {
        const { conversationId, messageId, durationHours } = data;
        let expiresAt: Date | null = null;
        if (durationHours && durationHours > 0) {
          expiresAt = new Date(Date.now() + durationHours * 3600 * 1000);
        }

        const pinned = await prisma.pinnedMessage.upsert({
          where: { conversationId_messageId: { conversationId, messageId } },
          create: {
            conversationId,
            messageId,
            pinnedById: userId,
            expiresAt,
          },
          update: {
            pinnedById: userId,
            expiresAt,
          },
          include: {
            message: true,
          },
        });

        const participants = await prisma.participant.findMany({
          where: { conversationId },
          select: { userId: true },
        });

        participants.forEach((p) => {
          io.to(p.userId).emit("message_pinned", {
            conversationId,
            pinnedMessage: pinned,
          });
        });
      } catch (err) {
        console.error("Error pinning message:", err);
      }
    });

    socket.on("unpin_message", async (data: { conversationId: string; messageId: string }) => {
      try {
        const { conversationId, messageId } = data;
        await prisma.pinnedMessage.deleteMany({
          where: { conversationId, messageId },
        });

        const participants = await prisma.participant.findMany({
          where: { conversationId },
          select: { userId: true },
        });

        participants.forEach((p) => {
          io.to(p.userId).emit("message_unpinned", {
            conversationId,
            messageId,
          });
        });
      } catch (err) {
        console.error("Error unpinning message:", err);
      }
    });

    // Handle typing indicator
    socket.on("typing", async (data: { conversationId: string; isTyping: boolean }) => {
      const { conversationId, isTyping } = data;
      if (!conversationId) return;

      const payload = {
        conversationId,
        userId,
        username,
        isTyping,
      };

      // 1. Broadcast to conversation room (for users currently inside the chat room)
      socket.to(conversationId).emit("user_typing", payload);

      // 2. Broadcast directly to each conversation participant's personal room (for users in ChatListScreen or reconnecting)
      try {
        let cached = convParticipantsCache.get(conversationId);
        if (!cached || Date.now() - cached.timestamp > 300000) {
          const fetched = await prisma.participant.findMany({
            where: { conversationId },
            select: { userId: true },
          });
          cached = {
            userIds: fetched.map((p) => p.userId),
            isGroup: false,
            name: "",
            timestamp: Date.now(),
          };
          convParticipantsCache.set(conversationId, cached);
        }
        for (const pId of cached.userIds) {
          if (pId !== userId) {
            io.to(pId).emit("user_typing", payload);
          }
        }
      } catch (_) {}
    });

    // Handle client disconnect
    socket.on("disconnect", () => {
      console.log(`User disconnected from socket: ${username} (${userId})`);
      const ongoingConvId = activeCallUsers.get(userId);
      if (ongoingConvId) {
        // Grace period (12s) to allow seamless PiP mode, app switching, and socket reconnects
        setTimeout(() => {
          const sockets = onlineUsers.get(userId);
          if (!sockets || sockets.size === 0) {
            const currentCallConv = activeCallUsers.get(userId);
            if (currentCallConv === ongoingConvId) {
              activeCallUsers.delete(userId);
              for (const [peerUserId, convId] of activeCallUsers.entries()) {
                if (convId === ongoingConvId && peerUserId !== userId) {
                  activeCallUsers.delete(peerUserId);
                  io.to(peerUserId).emit("call_ended", {
                    endedBy: userId,
                    status: "disconnected",
                    reason: "User closed app or disconnected",
                  });
                }
              }
              io.to(ongoingConvId).emit("call_ended", {
                endedBy: userId,
                status: "disconnected",
                reason: "User closed app or disconnected",
              });
            }
          }
        }, 12000);
      }

      const userSockets = onlineUsers.get(userId);
      if (userSockets) {
        userSockets.delete(socket.id);
        if (userSockets.size === 0) {
          onlineUsers.delete(userId);

          const lastSeenTime = new Date();

          // Update lastSeen in database and batch-fetch privacy context in parallel (non-blocking)
          Promise.all([
            prisma.user.update({
              where: { id: userId },
              data: { lastSeen: lastSeenTime },
              select: {
                lastSeenPrivacy: true,
                lastSeenPrivacyExceptList: true,
                onlinePrivacy: true,
              },
            }),
            prisma.participant.findMany({
              where: {
                conversation: {
                  participants: { some: { userId } }
                },
                userId: { not: userId }
              },
              select: { userId: true },
              distinct: ['userId']
            }),
            prisma.contact.findMany({
              where: { userId },
              select: { contactId: true }
            }),
            prisma.userBlock.findMany({
              where: {
                OR: [
                  { blockerId: userId },
                  { blockedId: userId }
                ]
              },
              select: { blockerId: true, blockedId: true }
            })
          ]).then(([user, relatedParticipants, contacts, blocks]) => {
            if (!user) return;
            const contactSet = new Set(contacts.map(c => c.contactId));
            const blockedSet = new Set(blocks.map(b => b.blockerId === userId ? b.blockedId : b.blockerId));

            const targetUserPrivacy = {
              id: userId,
              lastSeenPrivacy: user.lastSeenPrivacy,
              lastSeenPrivacyExceptList: user.lastSeenPrivacyExceptList,
              onlinePrivacy: user.onlinePrivacy,
            };

            for (const p of relatedParticipants) {
              const isBlocked = blockedSet.has(p.userId);
              const isContactOfTarget = contactSet.has(p.userId);
              const evalResult = evaluatePrivacyInMemory(p.userId, targetUserPrivacy, isBlocked, isContactOfTarget);

              if (evalResult.canOnlineStatus || evalResult.canLastSeen) {
                const payload: any = {
                  userId,
                  status: "offline",
                };
                if (evalResult.canLastSeen) {
                  payload.lastSeen = lastSeenTime;
                }
                io.to(p.userId).emit("user_status_change", payload);
              }
            }
          }).catch(err => {
            console.error("Error updating user lastSeen on socket disconnect:", err);
          });
        }
      }
    });
  });
};
