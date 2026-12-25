import { randomUUID } from "node:crypto";
import { prisma } from "../config/db.js";

export class DomainError extends Error {
  statusCode: number;
  code: string;
  constructor(message: string, statusCode = 400, code = "BAD_REQUEST") {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

interface CachedLiveLocation {
  sessionId: string;
  userId: string;
  chatId: string;
  messageId: string | null;
  expiresAtMs: number;
  lastLatitude: number | null;
  lastLongitude: number | null;
  lastUpdatedAtMs: number;
  participantIds: string[];
}

// In-memory hot cache to avoid redundant DB round-trips on high-frequency updates
const liveSessionCache = new Map<string, CachedLiveLocation>();

export const clearLocationCache = () => {
  liveSessionCache.clear();
};

export const haversineMeters = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const validateCoordinates = (
  latitude: unknown,
  longitude: unknown,
  accuracy?: unknown,
  speed?: unknown,
  heading?: unknown
) => {
  const lat = typeof latitude === "number" ? latitude : Number(latitude);
  const lng = typeof longitude === "number" ? longitude : Number(longitude);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new DomainError("Invalid latitude: must be between -90 and 90", 400, "INVALID_COORDS");
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new DomainError("Invalid longitude: must be between -180 and 180", 400, "INVALID_COORDS");
  }

  let validAccuracy: number | null = null;
  if (accuracy !== undefined && accuracy !== null && accuracy !== "") {
    const acc = Number(accuracy);
    if (!Number.isFinite(acc) || acc < 0) {
      throw new DomainError("Invalid accuracy value", 400, "INVALID_ACCURACY");
    }
    validAccuracy = acc;
  }

  let validSpeed: number | null = null;
  if (speed !== undefined && speed !== null && speed !== "") {
    const spd = Number(speed);
    if (Number.isFinite(spd) && spd >= 0) {
      validSpeed = spd;
    }
  }

  let validHeading: number | null = null;
  if (heading !== undefined && heading !== null && heading !== "") {
    const hdg = Number(heading);
    if (Number.isFinite(hdg) && hdg >= 0 && hdg <= 360) {
      validHeading = hdg;
    }
  }

  return {
    latitude: lat,
    longitude: lng,
    accuracy: validAccuracy,
    speed: validSpeed,
    heading: validHeading,
  };
};

export const verifyChatParticipationAndBlocks = async (chatId: string, userId: string) => {
  if (!chatId || typeof chatId !== "string") {
    throw new DomainError("Chat ID is required", 400, "MISSING_CHAT_ID");
  }

  const participants = await prisma.participant.findMany({
    where: { conversationId: chatId },
    select: {
      userId: true,
      role: true,
      conversation: { select: { id: true, isGroup: true, name: true } },
    },
  });

  if (participants.length === 0) {
    throw new DomainError("Conversation not found", 404, "CHAT_NOT_FOUND");
  }

  const me = participants.find((p) => p.userId === userId);
  if (!me) {
    throw new DomainError("Forbidden: you are not a participant in this chat", 403, "NOT_PARTICIPANT");
  }

  const isGroup = Boolean(participants[0]?.conversation?.isGroup);
  const participantIds = participants.map((p) => p.userId);

  if (!isGroup) {
    const otherIds = participantIds.filter((id) => id !== userId);
    if (otherIds.length > 0) {
      const blocked = await prisma.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: userId, blockedId: { in: otherIds } },
            { blockerId: { in: otherIds }, blockedId: userId },
          ],
        },
        select: { id: true },
      });
      if (blocked) {
        throw new DomainError("Action unavailable because a participant is blocked", 403, "USER_BLOCKED");
      }
    }
  }

  return {
    isGroup,
    role: me.role,
    participantIds,
  };
};

export const serializeLocationSession = (session: any) => {
  const nowMs = Date.now();
  const expiresAtMs = session.expiresAt ? new Date(session.expiresAt).getTime() : 0;
  const remainingMs = Math.max(0, expiresAtMs - nowMs);
  const effectiveStatus =
    session.status === "ACTIVE" && expiresAtMs <= nowMs ? "EXPIRED" : session.status;

  return {
    id: session.id,
    sessionId: session.id,
    userId: session.userId,
    chatId: session.chatId,
    messageId: session.messageId,
    caption: session.caption ?? null,
    startedAt: session.startedAt ? new Date(session.startedAt).toISOString() : null,
    expiresAt: session.expiresAt ? new Date(session.expiresAt).toISOString() : null,
    stoppedAt: session.stoppedAt ? new Date(session.stoppedAt).toISOString() : null,
    status: effectiveStatus,
    latitude: session.lastLatitude ?? null,
    longitude: session.lastLongitude ?? null,
    accuracy: session.lastAccuracy ?? null,
    speed: session.lastSpeed ?? null,
    heading: session.lastHeading ?? null,
    lastUpdatedAt: session.lastUpdatedAt ? new Date(session.lastUpdatedAt).toISOString() : null,
    remainingMs,
    user: session.user
      ? {
          id: session.user.id,
          username: session.user.username,
          avatarUrl: session.user.avatarUrl ?? null,
        }
      : undefined,
  };
};

export async function sendCurrentLocation(params: {
  userId: string;
  chatId: string;
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  title?: string | null;
  requestId?: string | null;
  parentMessageId?: string | null;
}) {
  const { userId, chatId, title, requestId, parentMessageId } = params;
  const coords = validateCoordinates(params.latitude, params.longitude, params.accuracy);
  const { participantIds } = await verifyChatParticipationAndBlocks(chatId, userId);

  const cleanTitle =
    typeof title === "string" && title.trim().length > 0
      ? title.trim().slice(0, 120)
      : "Current Location";

  const now = new Date();
  const payloadContent = JSON.stringify({
    mediaType: "LOCATION",
    isLiveLocation: false,
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy: coords.accuracy,
    locationTitle: cleanTitle,
    timestamp: now.toISOString(),
  });

  const result = await prisma.$transaction(async (tx) => {
    const message = await tx.message.create({
      data: {
        content: payloadContent,
        conversationId: chatId,
        senderId: userId,
        parentMessageId: parentMessageId || null,
        mediaType: "LOCATION",
        latitude: coords.latitude,
        longitude: coords.longitude,
        locationTitle: cleanTitle,
        isLiveLocation: false,
        isLiveEnded: false,
      },
      include: {
        sender: { select: { id: true, username: true, avatarUrl: true } },
        receipts: true,
        reactions: true,
        parentMessage: true,
      },
    });

    const otherIds = participantIds.filter((id) => id !== userId);
    if (otherIds.length > 0) {
      await tx.messageReceipt.createMany({
        data: otherIds.map((uid) => ({
          messageId: message.id,
          userId: uid,
          status: "SENT",
        })),
        skipDuplicates: true,
      });
    }

    let updatedRequest: any = null;
    if (requestId) {
      const reqRecord = await tx.locationRequest.findUnique({ where: { id: requestId } });
      if (reqRecord && reqRecord.chatId === chatId && reqRecord.requesterId !== userId) {
        updatedRequest = await tx.locationRequest.update({
          where: { id: requestId },
          data: {
            status: "ACCEPTED",
            respondedAt: now,
            responseType: "CURRENT",
          },
        });
        if (reqRecord.messageId) {
          await syncLocationRequestMessageContent(tx, reqRecord.messageId, updatedRequest);
        }
      }
    }

    await tx.conversation.update({
      where: { id: chatId },
      data: { updatedAt: now },
    });

    return { message, updatedRequest };
  });

  return {
    message: result.message,
    updatedRequest: result.updatedRequest,
    participantIds,
  };
}

export async function startLiveLocation(params: {
  userId: string;
  chatId: string;
  durationMinutes: number;
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  speed?: number | null;
  heading?: number | null;
  caption?: string | null;
  requestId?: string | null;
}) {
  const { userId, chatId, caption, requestId } = params;
  const coords = validateCoordinates(
    params.latitude,
    params.longitude,
    params.accuracy,
    params.speed,
    params.heading
  );

  const durationMins = Number(params.durationMinutes);
  if (!Number.isFinite(durationMins) || durationMins < 1 || durationMins > 480) {
    throw new DomainError(
      "Duration must be between 1 and 480 minutes (15m, 1h, or 8h)",
      400,
      "INVALID_DURATION"
    );
  }

  const { participantIds } = await verifyChatParticipationAndBlocks(chatId, userId);

  const now = new Date();
  const expiresAt = new Date(now.getTime() + durationMins * 60_000);
  const cleanCaption =
    typeof caption === "string" && caption.trim().length > 0
      ? caption.trim().slice(0, 140)
      : null;

  const sessionId = randomUUID();
  const payloadContent = JSON.stringify({
    mediaType: "LOCATION",
    isLiveLocation: true,
    sessionId,
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy: coords.accuracy,
    speed: coords.speed,
    heading: coords.heading,
    locationTitle: cleanCaption || "Live Location",
    caption: cleanCaption,
    status: "ACTIVE",
    startedAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
    lastUpdatedAt: now.toISOString(),
  });

  const txResult = await prisma.$transaction(async (tx) => {
    // End any prior active live session by this user in the same chat
    const existingActive = await tx.locationSharing.findMany({
      where: { userId, chatId, status: "ACTIVE" },
      select: { id: true, messageId: true },
    });

    if (existingActive.length > 0) {
      await tx.locationSharing.updateMany({
        where: { id: { in: existingActive.map((s) => s.id) } },
        data: { status: "STOPPED", stoppedAt: now },
      });
      const oldMsgIds = existingActive
        .map((s) => s.messageId)
        .filter((id): id is string => Boolean(id));
      if (oldMsgIds.length > 0) {
        await tx.message.updateMany({
          where: { id: { in: oldMsgIds } },
          data: { isLiveEnded: true },
        });
      }
    }

    const message = await tx.message.create({
      data: {
        content: payloadContent,
        conversationId: chatId,
        senderId: userId,
        mediaType: "LOCATION",
        latitude: coords.latitude,
        longitude: coords.longitude,
        locationTitle: cleanCaption || "Live Location",
        isLiveLocation: true,
        liveExpiresAt: expiresAt,
        isLiveEnded: false,
      },
      include: {
        sender: { select: { id: true, username: true, avatarUrl: true } },
        receipts: true,
        reactions: true,
        parentMessage: true,
      },
    });

    const session = await tx.locationSharing.create({
      data: {
        id: sessionId,
        userId,
        chatId,
        messageId: message.id,
        caption: cleanCaption,
        startedAt: now,
        expiresAt,
        status: "ACTIVE",
        lastLatitude: coords.latitude,
        lastLongitude: coords.longitude,
        lastAccuracy: coords.accuracy,
        lastSpeed: coords.speed,
        lastHeading: coords.heading,
        lastUpdatedAt: now,
      },
      include: {
        user: { select: { id: true, username: true, avatarUrl: true } },
      },
    });

    await tx.locationUpdate.create({
      data: {
        sessionId: session.id,
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
        speed: coords.speed,
        heading: coords.heading,
        timestamp: now,
      },
    });

    const otherIds = participantIds.filter((id) => id !== userId);
    if (otherIds.length > 0) {
      await tx.messageReceipt.createMany({
        data: otherIds.map((uid) => ({
          messageId: message.id,
          userId: uid,
          status: "SENT",
        })),
        skipDuplicates: true,
      });
    }

    let updatedRequest: any = null;
    if (requestId) {
      const reqRecord = await tx.locationRequest.findUnique({ where: { id: requestId } });
      if (reqRecord && reqRecord.chatId === chatId && reqRecord.requesterId !== userId) {
        updatedRequest = await tx.locationRequest.update({
          where: { id: requestId },
          data: {
            status: "ACCEPTED",
            respondedAt: now,
            responseType: "LIVE",
            sessionId: session.id,
          },
        });
        if (reqRecord.messageId) {
          await syncLocationRequestMessageContent(tx, reqRecord.messageId, updatedRequest);
        }
      }
    }

    await tx.conversation.update({
      where: { id: chatId },
      data: { updatedAt: now },
    });

    return { message, session, existingStoppedIds: existingActive.map((s) => s.id), updatedRequest };
  });

  liveSessionCache.set(txResult.session.id, {
    sessionId: txResult.session.id,
    userId,
    chatId,
    messageId: txResult.message.id,
    expiresAtMs: expiresAt.getTime(),
    lastLatitude: coords.latitude,
    lastLongitude: coords.longitude,
    lastUpdatedAtMs: now.getTime(),
    participantIds,
  });

  for (const oldId of txResult.existingStoppedIds) {
    liveSessionCache.delete(oldId);
  }

  return {
    session: serializeLocationSession(txResult.session),
    message: {
      ...txResult.message,
      locationSharing: serializeLocationSession(txResult.session),
    },
    stoppedPreviousIds: txResult.existingStoppedIds,
    updatedRequest: txResult.updatedRequest,
    participantIds,
  };
}

export async function updateLiveLocation(params: {
  userId: string;
  sessionId: string;
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  speed?: number | null;
  heading?: number | null;
  timestamp?: string | number | null;
}) {
  const { userId, sessionId } = params;
  if (!sessionId) {
    throw new DomainError("Session ID is required", 400, "MISSING_SESSION_ID");
  }

  const coords = validateCoordinates(
    params.latitude,
    params.longitude,
    params.accuracy,
    params.speed,
    params.heading
  );

  const now = new Date();
  const nowMs = now.getTime();

  const session = await prisma.locationSharing.findUnique({
    where: { id: sessionId },
    include: {
      user: { select: { id: true, username: true, avatarUrl: true } },
    },
  });

  if (!session) {
    throw new DomainError("Live location session not found", 404, "SESSION_NOT_FOUND");
  }
  if (session.userId !== userId) {
    throw new DomainError("Forbidden: you do not own this location session", 403, "NOT_OWNER");
  }

  // Verify user is still a participant of the chat (handles removed group members / blocks)
  const { participantIds } = await verifyChatParticipationAndBlocks(session.chatId, userId);

  if (session.status !== "ACTIVE") {
    throw new DomainError(`Live location session is already ${session.status.toLowerCase()}`, 400, "SESSION_INACTIVE");
  }

  // Backend is authoritative for expiry
  if (nowMs >= new Date(session.expiresAt).getTime()) {
    const expired = await prisma.$transaction(async (tx) => {
      const s = await tx.locationSharing.update({
        where: { id: sessionId },
        data: { status: "EXPIRED", stoppedAt: now },
        include: { user: { select: { id: true, username: true, avatarUrl: true } } },
      });
      if (s.messageId) {
        await tx.message.update({
          where: { id: s.messageId },
          data: { isLiveEnded: true },
        });
      }
      return s;
    });
    liveSessionCache.delete(sessionId);
    return {
      expired: true as const,
      session: serializeLocationSession(expired),
      participantIds,
    };
  }

  // Stationary / throttle check: skip redundant LocationUpdate breadcrumb if moved < 2m within 3s
  const cached = liveSessionCache.get(sessionId);
  const prevLat = cached?.lastLatitude ?? session.lastLatitude;
  const prevLng = cached?.lastLongitude ?? session.lastLongitude;
  const prevTimeMs = cached?.lastUpdatedAtMs ?? (session.lastUpdatedAt ? session.lastUpdatedAt.getTime() : 0);

  const movedMeters =
    prevLat !== null && prevLng !== null
      ? haversineMeters(prevLat, prevLng, coords.latitude, coords.longitude)
      : Infinity;
  const elapsedMs = nowMs - prevTimeMs;
  const isStationaryJitter = movedMeters < 2.0 && elapsedMs < 3000;

  const updated = await prisma.$transaction(async (tx) => {
    const s = await tx.locationSharing.update({
      where: { id: sessionId },
      data: {
        lastLatitude: coords.latitude,
        lastLongitude: coords.longitude,
        lastAccuracy: coords.accuracy,
        lastSpeed: coords.speed,
        lastHeading: coords.heading,
        lastUpdatedAt: now,
      },
      include: {
        user: { select: { id: true, username: true, avatarUrl: true } },
      },
    });

    if (s.messageId) {
      await tx.message.update({
        where: { id: s.messageId },
        data: {
          latitude: coords.latitude,
          longitude: coords.longitude,
        },
      });
    }

    if (!isStationaryJitter) {
      await tx.locationUpdate.create({
        data: {
          sessionId,
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
          speed: coords.speed,
          heading: coords.heading,
          timestamp: now,
        },
      });
    }

    return s;
  });

  liveSessionCache.set(sessionId, {
    sessionId,
    userId,
    chatId: session.chatId,
    messageId: session.messageId,
    expiresAtMs: new Date(session.expiresAt).getTime(),
    lastLatitude: coords.latitude,
    lastLongitude: coords.longitude,
    lastUpdatedAtMs: nowMs,
    participantIds,
  });

  return {
    expired: false as const,
    skippedBreadcrumb: isStationaryJitter,
    session: serializeLocationSession(updated),
    participantIds,
  };
}

export async function stopLiveLocation(params: {
  userId: string;
  sessionId?: string;
  messageId?: string;
}) {
  const { userId, sessionId, messageId } = params;
  if (!sessionId && !messageId) {
    throw new DomainError("sessionId or messageId is required", 400, "MISSING_IDENTIFIER");
  }

  const session = await prisma.locationSharing.findFirst({
    where: sessionId ? { id: sessionId } : { messageId: messageId! },
    include: {
      user: { select: { id: true, username: true, avatarUrl: true } },
    },
  });

  if (!session) {
    // Fallback for legacy Message rows created before LocationSharing table
    if (messageId) {
      const legacyMsg = await prisma.message.findUnique({ where: { id: messageId } });
      if (!legacyMsg) {
        throw new DomainError("Location session not found", 404, "SESSION_NOT_FOUND");
      }
      if (legacyMsg.senderId !== userId) {
        throw new DomainError("Forbidden: you do not own this location session", 403, "NOT_OWNER");
      }
      await prisma.message.update({
        where: { id: messageId },
        data: { isLiveEnded: true },
      });
      const { participantIds } = await verifyChatParticipationAndBlocks(legacyMsg.conversationId, userId);
      return {
        session: {
          id: messageId,
          sessionId: messageId,
          userId,
          chatId: legacyMsg.conversationId,
          messageId,
          status: "STOPPED",
          latitude: legacyMsg.latitude,
          longitude: legacyMsg.longitude,
          remainingMs: 0,
        },
        participantIds,
      };
    }
    throw new DomainError("Live location session not found", 404, "SESSION_NOT_FOUND");
  }

  if (session.userId !== userId) {
    throw new DomainError("Forbidden: you do not own this location session", 403, "NOT_OWNER");
  }

  const { participantIds } = await verifyChatParticipationAndBlocks(session.chatId, userId);
  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const s = await tx.locationSharing.update({
      where: { id: session.id },
      data: {
        status: session.status === "EXPIRED" ? "EXPIRED" : "STOPPED",
        stoppedAt: session.stoppedAt ?? now,
      },
      include: {
        user: { select: { id: true, username: true, avatarUrl: true } },
      },
    });

    if (s.messageId) {
      await tx.message.update({
        where: { id: s.messageId },
        data: { isLiveEnded: true },
      });
    }
    return s;
  });

  liveSessionCache.delete(session.id);

  return {
    session: serializeLocationSession(updated),
    participantIds,
  };
}

export async function stopAllLiveLocationsForUser(userId: string) {
  const active = await prisma.locationSharing.findMany({
    where: { userId, status: "ACTIVE" },
    select: { id: true, chatId: true, messageId: true },
  });

  if (active.length === 0) return [];

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.locationSharing.updateMany({
      where: { id: { in: active.map((a) => a.id) } },
      data: { status: "STOPPED", stoppedAt: now },
    });
    const msgIds = active.map((a) => a.messageId).filter((m): m is string => Boolean(m));
    if (msgIds.length > 0) {
      await tx.message.updateMany({
        where: { id: { in: msgIds } },
        data: { isLiveEnded: true },
      });
    }
  });

  for (const a of active) {
    liveSessionCache.delete(a.id);
  }

  return active;
}

export async function getActiveLocationsForChat(params: { userId: string; chatId: string }) {
  const { userId, chatId } = params;
  await verifyChatParticipationAndBlocks(chatId, userId);

  const now = new Date();
  // Expire overdue active sessions cleanly on read
  const overdue = await prisma.locationSharing.findMany({
    where: { chatId, status: "ACTIVE", expiresAt: { lte: now } },
    select: { id: true, messageId: true },
  });

  if (overdue.length > 0) {
    await prisma.$transaction(async (tx) => {
      await tx.locationSharing.updateMany({
        where: { id: { in: overdue.map((o) => o.id) } },
        data: { status: "EXPIRED", stoppedAt: now },
      });
      const msgIds = overdue.map((o) => o.messageId).filter((m): m is string => Boolean(m));
      if (msgIds.length > 0) {
        await tx.message.updateMany({
          where: { id: { in: msgIds } },
          data: { isLiveEnded: true },
        });
      }
    });
    for (const o of overdue) liveSessionCache.delete(o.id);
  }

  const [activeSessions, pendingRequests] = await Promise.all([
    prisma.locationSharing.findMany({
      where: { chatId, status: "ACTIVE", expiresAt: { gt: now } },
      include: {
        user: { select: { id: true, username: true, avatarUrl: true } },
      },
      orderBy: { lastUpdatedAt: "desc" },
    }),
    prisma.locationRequest.findMany({
      where: { chatId, status: "PENDING" },
      include: {
        requester: { select: { id: true, username: true, avatarUrl: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  return {
    sessions: activeSessions.map(serializeLocationSession),
    requests: pendingRequests,
  };
}

export async function getLocationSessionById(params: { userId: string; sessionId: string }) {
  const { userId, sessionId } = params;
  const session = await prisma.locationSharing.findUnique({
    where: { id: sessionId },
    include: {
      user: { select: { id: true, username: true, avatarUrl: true } },
    },
  });
  if (!session) {
    throw new DomainError("Live location session not found", 404, "SESSION_NOT_FOUND");
  }
  await verifyChatParticipationAndBlocks(session.chatId, userId);

  if (session.status === "ACTIVE" && new Date(session.expiresAt).getTime() <= Date.now()) {
    const expired = await prisma.locationSharing.update({
      where: { id: session.id },
      data: { status: "EXPIRED", stoppedAt: new Date() },
      include: { user: { select: { id: true, username: true, avatarUrl: true } } },
    });
    if (expired.messageId) {
      await prisma.message.update({
        where: { id: expired.messageId },
        data: { isLiveEnded: true },
      }).catch(() => {});
    }
    return serializeLocationSession(expired);
  }

  return serializeLocationSession(session);
}

export async function createLocationRequest(params: {
  userId: string;
  chatId: string;
  targetUserId?: string | null;
  note?: string | null;
}) {
  const { userId, chatId, targetUserId, note } = params;
  const { participantIds } = await verifyChatParticipationAndBlocks(chatId, userId);

  if (targetUserId && !participantIds.includes(targetUserId)) {
    throw new DomainError("Target user is not a participant in this chat", 400, "INVALID_TARGET");
  }
  if (targetUserId && targetUserId === userId) {
    throw new DomainError("You cannot request location from yourself", 400, "INVALID_TARGET");
  }

  const cleanNote =
    typeof note === "string" && note.trim().length > 0 ? note.trim().slice(0, 140) : null;
  const requestId = randomUUID();
  const now = new Date();

  const requester = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true, avatarUrl: true },
  });

  const payloadContent = JSON.stringify({
    mediaType: "LOCATION_REQUEST",
    requestId,
    chatId,
    requesterId: userId,
    requesterName: requester?.username || "User",
    requesterAvatar: requester?.avatarUrl || null,
    targetUserId: targetUserId || null,
    note: cleanNote,
    status: "PENDING",
    createdAt: now.toISOString(),
  });

  const result = await prisma.$transaction(async (tx) => {
    const message = await tx.message.create({
      data: {
        content: payloadContent,
        conversationId: chatId,
        senderId: userId,
        mediaType: "LOCATION_REQUEST",
        locationTitle: cleanNote || "Requested your location",
      },
      include: {
        sender: { select: { id: true, username: true, avatarUrl: true } },
        receipts: true,
        reactions: true,
        parentMessage: true,
      },
    });

    const request = await tx.locationRequest.create({
      data: {
        id: requestId,
        chatId,
        requesterId: userId,
        targetUserId: targetUserId || null,
        messageId: message.id,
        note: cleanNote,
        status: "PENDING",
      },
      include: {
        requester: { select: { id: true, username: true, avatarUrl: true } },
        targetUser: { select: { id: true, username: true, avatarUrl: true } },
      },
    });

    const otherIds = participantIds.filter((id) => id !== userId);
    if (otherIds.length > 0) {
      await tx.messageReceipt.createMany({
        data: otherIds.map((uid) => ({
          messageId: message.id,
          userId: uid,
          status: "SENT",
        })),
        skipDuplicates: true,
      });
    }

    await tx.conversation.update({
      where: { id: chatId },
      data: { updatedAt: now },
    });

    return { message, request };
  });

  return {
    request: result.request,
    message: {
      ...result.message,
      locationRequest: result.request,
    },
    participantIds,
  };
}

export async function respondToLocationRequest(params: {
  userId: string;
  requestId: string;
  action: "ACCEPT_CURRENT" | "ACCEPT_LIVE" | "DECLINE";
  latitude?: number;
  longitude?: number;
  accuracy?: number | null;
  speed?: number | null;
  heading?: number | null;
  durationMinutes?: number;
  caption?: string | null;
}) {
  const { userId, requestId, action } = params;

  const reqRecord = await prisma.locationRequest.findUnique({
    where: { id: requestId },
    include: {
      requester: { select: { id: true, username: true, avatarUrl: true } },
    },
  });

  if (!reqRecord) {
    throw new DomainError("Location request not found", 404, "REQUEST_NOT_FOUND");
  }

  const { participantIds } = await verifyChatParticipationAndBlocks(reqRecord.chatId, userId);

  if (reqRecord.requesterId === userId) {
    throw new DomainError("Requester cannot respond to their own request", 403, "FORBIDDEN");
  }
  if (reqRecord.targetUserId && reqRecord.targetUserId !== userId) {
    throw new DomainError("This location request was addressed to another user", 403, "FORBIDDEN");
  }
  if (reqRecord.status !== "PENDING") {
    throw new DomainError(`Location request already ${reqRecord.status.toLowerCase()}`, 400, "ALREADY_RESPONDED");
  }

  const now = new Date();

  if (action === "DECLINE") {
    const updated = await prisma.$transaction(async (tx) => {
      const r = await tx.locationRequest.update({
        where: { id: requestId },
        data: { status: "REJECTED", respondedAt: now },
        include: {
          requester: { select: { id: true, username: true, avatarUrl: true } },
        },
      });
      if (r.messageId) {
        await syncLocationRequestMessageContent(tx, r.messageId, r);
      }
      return r;
    });

    return {
      status: "REJECTED" as const,
      request: updated,
      participantIds,
    };
  }

  if (action === "ACCEPT_CURRENT") {
    if (params.latitude === undefined || params.longitude === undefined) {
      throw new DomainError("Coordinates are required to share current location", 400, "INVALID_COORDS");
    }
    const sent = await sendCurrentLocation({
      userId,
      chatId: reqRecord.chatId,
      latitude: params.latitude,
      longitude: params.longitude,
      accuracy: params.accuracy ?? null,
      title: params.caption || "Shared Location",
      requestId,
    });
    return {
      status: "ACCEPTED" as const,
      responseType: "CURRENT" as const,
      request: sent.updatedRequest,
      message: sent.message,
      participantIds,
    };
  }

  if (action === "ACCEPT_LIVE") {
    if (params.latitude === undefined || params.longitude === undefined) {
      throw new DomainError("Coordinates are required to start live location", 400, "INVALID_COORDS");
    }
    const started = await startLiveLocation({
      userId,
      chatId: reqRecord.chatId,
      durationMinutes: params.durationMinutes ?? 15,
      latitude: params.latitude,
      longitude: params.longitude,
      accuracy: params.accuracy ?? null,
      speed: params.speed ?? null,
      heading: params.heading ?? null,
      caption: params.caption ?? null,
      requestId,
    });
    return {
      status: "ACCEPTED" as const,
      responseType: "LIVE" as const,
      request: started.updatedRequest,
      session: started.session,
      message: started.message,
      stoppedPreviousIds: started.stoppedPreviousIds,
      participantIds,
    };
  }

  throw new DomainError("Invalid action", 400, "INVALID_ACTION");
}

async function syncLocationRequestMessageContent(tx: any, messageId: string, reqRecord: any) {
  try {
    const msg = await tx.message.findUnique({ where: { id: messageId }, select: { content: true } });
    if (!msg) return;
    let parsed: Record<string, any> = {};
    try {
      parsed = JSON.parse(msg.content);
    } catch {
      parsed = { mediaType: "LOCATION_REQUEST" };
    }
    parsed.status = reqRecord.status;
    parsed.responseType = reqRecord.responseType ?? null;
    parsed.respondedAt = reqRecord.respondedAt
      ? new Date(reqRecord.respondedAt).toISOString()
      : new Date().toISOString();
    parsed.sessionId = reqRecord.sessionId ?? null;
    await tx.message.update({
      where: { id: messageId },
      data: { content: JSON.stringify(parsed) },
    });
  } catch {
    // Non-blocking sync
  }
}

export async function expireOverdueAndPruneLocations() {
  const now = new Date();
  const expiredSessions = await prisma.locationSharing.findMany({
    where: { status: "ACTIVE", expiresAt: { lte: now } },
    include: { user: { select: { id: true, username: true, avatarUrl: true } } },
    take: 200,
  });

  if (expiredSessions.length > 0) {
    const expiredIds = expiredSessions.map((s) => s.id);
    const msgIds = expiredSessions
      .map((s) => s.messageId)
      .filter((id): id is string => Boolean(id));

    await prisma.$transaction(async (tx) => {
      await tx.locationSharing.updateMany({
        where: { id: { in: expiredIds } },
        data: { status: "EXPIRED", stoppedAt: now },
      });
      if (msgIds.length > 0) {
        await tx.message.updateMany({
          where: { id: { in: msgIds } },
          data: { isLiveEnded: true },
        });
      }
    });

    for (const id of expiredIds) liveSessionCache.delete(id);
  }

  // Retention policy: prune precise LocationUpdate points older than 1 hour on stopped/expired sessions,
  // and any raw breadcrumb points older than 24 hours.
  const oneHourAgo = new Date(now.getTime() - 60 * 60_000);
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60_000);

  const pruned = await prisma.locationUpdate.deleteMany({
    where: {
      OR: [
        { timestamp: { lt: oneDayAgo } },
        {
          timestamp: { lt: oneHourAgo },
          session: { status: { in: ["STOPPED", "EXPIRED"] } },
        },
      ],
    },
  });

  return {
    expiredSessions: expiredSessions.map(serializeLocationSession),
    prunedUpdateCount: pruned.count,
  };
}

// ─── Places, Reverse Geocoding & Movement Trail Helpers ──────────────────────

export interface PlaceSuggestion {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  category: string;
  distanceMeters: number | null;
}

const reverseCache = new Map<string, { value: any; expiresAt: number }>();
const nearbyCache = new Map<string, { value: PlaceSuggestion[]; expiresAt: number }>();
const searchCache = new Map<string, { value: PlaceSuggestion[]; expiresAt: number }>();

export async function getLocationSessionTrail(params: { userId: string; sessionId: string }) {
  const { userId, sessionId } = params;
  const session = await prisma.locationSharing.findUnique({
    where: { id: sessionId },
    select: { id: true, chatId: true },
  });
  if (!session) {
    throw new DomainError("Live location session not found", 404, "SESSION_NOT_FOUND");
  }
  await verifyChatParticipationAndBlocks(session.chatId, userId);

  const updates = await prisma.locationUpdate.findMany({
    where: { sessionId },
    orderBy: { timestamp: "asc" },
    take: 150,
    select: {
      latitude: true,
      longitude: true,
      accuracy: true,
      speed: true,
      heading: true,
      timestamp: true,
    },
  });

  return updates.map((u) => ({
    latitude: u.latitude,
    longitude: u.longitude,
    accuracy: u.accuracy,
    speed: u.speed,
    heading: u.heading,
    timestamp: u.timestamp.toISOString(),
  }));
}

export async function reverseGeocodeCoords(latitude: number, longitude: number) {
  const coords = validateCoordinates(latitude, longitude);
  const cacheKey = `${coords.latitude.toFixed(4)},${coords.longitude.toFixed(4)}`;
  const cached = reverseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const googleKey = process.env.GOOGLE_MAPS_API_KEY;
  if (googleKey) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${coords.latitude},${coords.longitude}&key=${encodeURIComponent(googleKey)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const data: any = await res.json();
        const first = data?.results?.[0];
        if (first) {
          const components: any[] = first.address_components || [];
          const pick = (t: string) => components.find((c) => c.types?.includes(t))?.long_name || "";
          const value = {
            displayName: first.formatted_address,
            title: pick("premise") || pick("neighborhood") || pick("sublocality_level_1") || pick("route") || "Selected Location",
            subtitle: first.formatted_address,
            road: pick("route"),
            area: pick("sublocality_level_1") || pick("neighborhood"),
            city: pick("locality") || pick("administrative_area_level_2"),
          };
          reverseCache.set(cacheKey, { value, expiresAt: Date.now() + 10 * 60_000 });
          return value;
        }
      }
    } catch {
      // Fallback to OpenStreetMap Nominatim cleanly
    }
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${coords.latitude}&lon=${coords.longitude}&zoom=18&addressdetails=1`;
    const res = await fetch(url, {
      headers: { "User-Agent": "DOLSYX-Messaging/1.0 (https://dolsyx.vercel.app)" },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data: any = await res.json();
      const addr = data?.address || {};
      const areaParts = [
        data?.name,
        addr.road,
        addr.neighbourhood || addr.suburb || addr.quarter,
        addr.village || addr.town || addr.city || addr.county,
      ].filter((p, idx, arr) => Boolean(p) && arr.indexOf(p) === idx);

      const title =
        data?.name ||
        addr.neighbourhood ||
        addr.suburb ||
        addr.road ||
        addr.village ||
        addr.city ||
        "Pinned Location";
      const subtitle =
        areaParts.join(", ") ||
        data?.display_name ||
        `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`;

      const value = {
        displayName: data?.display_name || subtitle,
        title: String(title),
        subtitle,
        road: addr.road || "",
        area: addr.neighbourhood || addr.suburb || addr.quarter || "",
        city: addr.city || addr.town || addr.village || "",
      };
      reverseCache.set(cacheKey, { value, expiresAt: Date.now() + 10 * 60_000 });
      return value;
    }
  } catch {
    // Non-blocking fallback
  }

  return {
    displayName: `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`,
    title: "Pinned Location",
    subtitle: `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`,
    road: "",
    area: "",
    city: "",
  };
}

export async function getNearbyPlaces(
  latitude: number,
  longitude: number,
  radiusMeters = 1200
): Promise<PlaceSuggestion[]> {
  const coords = validateCoordinates(latitude, longitude);
  const clampedRadius = Math.min(Math.max(Number(radiusMeters) || 1200, 200), 5000);
  const cacheKey = `${coords.latitude.toFixed(3)},${coords.longitude.toFixed(3)},${clampedRadius}`;
  const cached = nearbyCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const googleKey = process.env.GOOGLE_MAPS_API_KEY;
  if (googleKey) {
    try {
      const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${coords.latitude},${coords.longitude}&radius=${clampedRadius}&key=${encodeURIComponent(googleKey)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (res.ok) {
        const data: any = await res.json();
        const places: PlaceSuggestion[] = (data?.results || []).slice(0, 20).map((r: any) => {
          const pLat = r.geometry?.location?.lat;
          const pLng = r.geometry?.location?.lng;
          return {
            id: String(r.place_id || randomUUID()),
            name: String(r.name || "Place"),
            address: String(r.vicinity || r.formatted_address || ""),
            latitude: Number(pLat),
            longitude: Number(pLng),
            category: String((r.types && r.types[0]) || "place"),
            distanceMeters:
              typeof pLat === "number" && typeof pLng === "number"
                ? Math.round(haversineMeters(coords.latitude, coords.longitude, pLat, pLng))
                : null,
          };
        });
        if (places.length > 0) {
          places.sort((a, b) => (a.distanceMeters ?? 99999) - (b.distanceMeters ?? 99999));
          nearbyCache.set(cacheKey, { value: places, expiresAt: Date.now() + 5 * 60_000 });
          return places;
        }
      }
    } catch {
      // Fallback to Overpass below
    }
  }

  try {
    const query = `[out:json][timeout:6];(node(around:${clampedRadius},${coords.latitude},${coords.longitude})["name"]["amenity"];node(around:${clampedRadius},${coords.latitude},${coords.longitude})["name"]["shop"];node(around:${clampedRadius},${coords.latitude},${coords.longitude})["name"]["tourism"];node(around:${clampedRadius},${coords.latitude},${coords.longitude})["name"]["highway"="bus_stop"];way(around:${clampedRadius},${coords.latitude},${coords.longitude})["name"]["amenity"];);out center 25;`;
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(6500),
    });
    if (res.ok) {
      const data: any = await res.json();
      const seen = new Set<string>();
      const list: PlaceSuggestion[] = [];
      for (const el of data?.elements || []) {
        const pLat = el.lat ?? el.center?.lat;
        const pLng = el.lon ?? el.center?.lon;
        const name = el.tags?.name;
        if (!name || typeof pLat !== "number" || typeof pLng !== "number") continue;
        const dedup = `${name.toLowerCase()}_${pLat.toFixed(4)}`;
        if (seen.has(dedup)) continue;
        seen.add(dedup);
        const tags = el.tags || {};
        const category =
          tags.amenity || tags.shop || tags.tourism || (tags.highway === "bus_stop" ? "bus_stop" : "place");
        const addrParts = [tags["addr:street"], tags["addr:suburb"] || tags["addr:city"]].filter(Boolean);
        list.push({
          id: `osm_${el.type}_${el.id}`,
          name: String(name),
          address: addrParts.join(", ") || String(category).replace(/_/g, " "),
          latitude: pLat,
          longitude: pLng,
          category: String(category),
          distanceMeters: Math.round(haversineMeters(coords.latitude, coords.longitude, pLat, pLng)),
        });
      }
      list.sort((a, b) => (a.distanceMeters ?? 99999) - (b.distanceMeters ?? 99999));
      const trimmed = list.slice(0, 20);
      nearbyCache.set(cacheKey, { value: trimmed, expiresAt: Date.now() + 5 * 60_000 });
      return trimmed;
    }
  } catch {
    // Non-blocking fallback
  }

  return [];
}

export async function searchPlaces(
  query: string,
  nearLat?: number,
  nearLng?: number
): Promise<PlaceSuggestion[]> {
  const clean = typeof query === "string" ? query.trim() : "";
  if (!clean || clean.length < 2) return [];

  const cacheKey = `${clean.toLowerCase()}_${nearLat?.toFixed(2) ?? ""}_${nearLng?.toFixed(2) ?? ""}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const googleKey = process.env.GOOGLE_MAPS_API_KEY;
  if (googleKey) {
    try {
      const bias =
        typeof nearLat === "number" && typeof nearLng === "number"
          ? `&location=${nearLat},${nearLng}&radius=50000`
          : "";
      const url = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(clean)}${bias}&key=${encodeURIComponent(googleKey)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const data: any = await res.json();
        const places: PlaceSuggestion[] = (data?.results || []).slice(0, 10).map((r: any) => {
          const pLat = r.geometry?.location?.lat;
          const pLng = r.geometry?.location?.lng;
          return {
            id: String(r.place_id || randomUUID()),
            name: String(r.name || clean),
            address: String(r.formatted_address || ""),
            latitude: Number(pLat),
            longitude: Number(pLng),
            category: String((r.types && r.types[0]) || "place"),
            distanceMeters:
              typeof nearLat === "number" &&
              typeof nearLng === "number" &&
              typeof pLat === "number" &&
              typeof pLng === "number"
                ? Math.round(haversineMeters(nearLat, nearLng, pLat, pLng))
                : null,
          };
        });
        if (places.length > 0) {
          searchCache.set(cacheKey, { value: places, expiresAt: Date.now() + 5 * 60_000 });
          return places;
        }
      }
    } catch {
      // Fallback to Photon
    }
  }

  try {
    const bias =
      typeof nearLat === "number" && typeof nearLng === "number"
        ? `&lat=${nearLat}&lon=${nearLng}`
        : "";
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(clean)}&limit=10${bias}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5500) });
    if (res.ok) {
      const data: any = await res.json();
      const features: any[] = data?.features || [];
      const list: PlaceSuggestion[] = features
        .map((f, idx) => {
          const coordsArr = f?.geometry?.coordinates;
          const props = f?.properties || {};
          if (!Array.isArray(coordsArr) || coordsArr.length < 2) return null;
          const pLng = Number(coordsArr[0]);
          const pLat = Number(coordsArr[1]);
          const addr = [props.street, props.district || props.locality, props.city || props.county, props.state, props.country]
            .filter(Boolean)
            .join(", ");
          return {
            id: `photon_${props.osm_id ?? idx}`,
            name: String(props.name || props.street || props.city || clean),
            address: addr || props.country || "",
            latitude: pLat,
            longitude: pLng,
            category: String(props.osm_value || props.osm_key || "place"),
            distanceMeters:
              typeof nearLat === "number" && typeof nearLng === "number"
                ? Math.round(haversineMeters(nearLat, nearLng, pLat, pLng))
                : null,
          } satisfies PlaceSuggestion;
        })
        .filter((x): x is PlaceSuggestion => x !== null);
      searchCache.set(cacheKey, { value: list, expiresAt: Date.now() + 5 * 60_000 });
      return list;
    }
  } catch {
    // Non-blocking fallback
  }

  return [];
}
