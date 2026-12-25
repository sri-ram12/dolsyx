import type { Response } from "express";
import type { AuthRequest } from "../middleware/auth.middleware.js";
import * as locationService from "../services/location.service.js";
import { DomainError } from "../services/location.service.js";

function emitToChat(req: AuthRequest, chatId: string, participantIds: string[], event: string, payload: any) {
  const io = req.app?.get("io");
  if (!io) return;
  io.to(chatId).emit(event, payload);
  for (const pid of participantIds) {
    io.to(pid).except(chatId).emit(event, payload);
  }
}

function handleError(res: Response, err: unknown) {
  if (err instanceof DomainError) {
    res.status(err.statusCode).json({ message: err.message, code: err.code });
    return;
  }
  console.error("[LocationController] Error:", err);
  res.status(500).json({ message: "Internal server error" });
}

export const sendCurrentLocationRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { chatId, latitude, longitude, accuracy, title, requestId, parentMessageId } = req.body;
    const result = await locationService.sendCurrentLocation({
      userId,
      chatId,
      latitude,
      longitude,
      accuracy,
      title,
      requestId,
      parentMessageId,
    });

    emitToChat(req, chatId, result.participantIds, "new_message", {
      message: result.message,
      conversationId: chatId,
    });

    if (result.updatedRequest) {
      emitToChat(req, chatId, result.participantIds, "location:request:accepted", {
        chatId,
        request: result.updatedRequest,
        message: result.message,
      });
    }

    res.status(201).json(result);
  } catch (err) {
    handleError(res, err);
  }
};

export const startLiveLocationRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const {
      chatId,
      durationMinutes,
      latitude,
      longitude,
      accuracy,
      speed,
      heading,
      caption,
      requestId,
    } = req.body;

    const result = await locationService.startLiveLocation({
      userId,
      chatId,
      durationMinutes: Number(durationMinutes ?? 15),
      latitude,
      longitude,
      accuracy,
      speed,
      heading,
      caption,
      requestId,
    });

    emitToChat(req, chatId, result.participantIds, "new_message", {
      message: result.message,
      conversationId: chatId,
    });
    emitToChat(req, chatId, result.participantIds, "location:start", {
      chatId,
      session: result.session,
      message: result.message,
    });
    for (const stoppedId of result.stoppedPreviousIds) {
      emitToChat(req, chatId, result.participantIds, "location:stop", {
        chatId,
        sessionId: stoppedId,
        userId,
      });
    }
    if (result.updatedRequest) {
      emitToChat(req, chatId, result.participantIds, "location:request:accepted", {
        chatId,
        request: result.updatedRequest,
        session: result.session,
      });
    }

    res.status(201).json(result);
  } catch (err) {
    handleError(res, err);
  }
};

export const updateLiveLocationRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const sessionId = (req.params["sessionId"] as string) || req.body.sessionId;
    const { latitude, longitude, accuracy, speed, heading, timestamp } = req.body;

    const result = await locationService.updateLiveLocation({
      userId,
      sessionId,
      latitude,
      longitude,
      accuracy,
      speed,
      heading,
      timestamp,
    });

    if (result.expired) {
      emitToChat(req, result.session.chatId, result.participantIds, "location:expired", {
        chatId: result.session.chatId,
        sessionId: result.session.id,
        messageId: result.session.messageId,
        userId,
        session: result.session,
      });
      res.status(410).json({ message: "Live location session expired", expired: true, session: result.session });
      return;
    }

    emitToChat(req, result.session.chatId, result.participantIds, "location:update", {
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

    res.status(200).json({ session: result.session });
  } catch (err) {
    handleError(res, err);
  }
};

export const stopLiveLocationRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const sessionId = (req.params["sessionId"] as string) || req.body?.sessionId;
    const messageId = req.body?.messageId;

    const result = await locationService.stopLiveLocation({
      userId,
      sessionId,
      messageId,
    });

    emitToChat(req, result.session.chatId, result.participantIds, "location:stop", {
      chatId: result.session.chatId,
      conversationId: result.session.chatId,
      sessionId: result.session.id,
      messageId: result.session.messageId,
      userId,
      session: result.session,
    });

    res.status(200).json(result);
  } catch (err) {
    handleError(res, err);
  }
};

export const stopAllLiveLocationsRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const stopped = await locationService.stopAllLiveLocationsForUser(userId);
    const io = req.app?.get("io");
    if (io) {
      for (const s of stopped) {
        io.to(s.chatId).emit("location:stop", {
          chatId: s.chatId,
          conversationId: s.chatId,
          sessionId: s.id,
          messageId: s.messageId,
          userId,
        });
      }
    }
    res.status(200).json({ stoppedCount: stopped.length, sessions: stopped });
  } catch (err) {
    handleError(res, err);
  }
};

export const getChatLiveLocationsRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const chatId = req.params["chatId"] as string;
    const data = await locationService.getActiveLocationsForChat({ userId, chatId });
    res.status(200).json(data);
  } catch (err) {
    handleError(res, err);
  }
};

export const getLocationSessionRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const sessionId = req.params["sessionId"] as string;
    const session = await locationService.getLocationSessionById({ userId, sessionId });
    res.status(200).json({ session });
  } catch (err) {
    handleError(res, err);
  }
};

export const createLocationRequestRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { chatId, targetUserId, note } = req.body;
    const result = await locationService.createLocationRequest({
      userId,
      chatId,
      targetUserId,
      note,
    });

    emitToChat(req, chatId, result.participantIds, "new_message", {
      message: result.message,
      conversationId: chatId,
    });
    emitToChat(req, chatId, result.participantIds, "location:request", {
      chatId,
      request: result.request,
      message: result.message,
    });

    res.status(201).json(result);
  } catch (err) {
    handleError(res, err);
  }
};

export const respondLocationRequestRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const requestId = req.params["requestId"] as string;
    const {
      action,
      latitude,
      longitude,
      accuracy,
      speed,
      heading,
      durationMinutes,
      caption,
    } = req.body;

    const result = await locationService.respondToLocationRequest({
      userId,
      requestId,
      action,
      latitude,
      longitude,
      accuracy,
      speed,
      heading,
      durationMinutes,
      caption,
    });

    const chatId = result.request?.chatId;
    if (chatId) {
      if (result.status === "REJECTED") {
        emitToChat(req, chatId, result.participantIds, "location:request:rejected", {
          chatId,
          request: result.request,
        });
      } else {
        if ("message" in result && result.message) {
          emitToChat(req, chatId, result.participantIds, "new_message", {
            message: result.message,
            conversationId: chatId,
          });
        }
        emitToChat(req, chatId, result.participantIds, "location:request:accepted", {
          chatId,
          request: result.request,
          session: "session" in result ? result.session : undefined,
          message: "message" in result ? result.message : undefined,
        });
        if ("session" in result && result.session) {
          emitToChat(req, chatId, result.participantIds, "location:start", {
            chatId,
            session: result.session,
            message: "message" in result ? result.message : undefined,
          });
        }
      }
    }

    res.status(200).json(result);
  } catch (err) {
    handleError(res, err);
  }
};

export const getLocationSessionTrailRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const sessionId = req.params["sessionId"] as string;
    const trail = await locationService.getLocationSessionTrail({ userId, sessionId });
    res.status(200).json({ trail });
  } catch (err) {
    handleError(res, err);
  }
};

export const reverseGeocodeRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const lat = Number(req.query["lat"]);
    const lng = Number(req.query["lng"]);
    const address = await locationService.reverseGeocodeCoords(lat, lng);
    res.status(200).json(address);
  } catch (err) {
    handleError(res, err);
  }
};

export const getNearbyPlacesRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const lat = Number(req.query["lat"]);
    const lng = Number(req.query["lng"]);
    const radius = req.query["radius"] ? Number(req.query["radius"]) : 1200;
    const places = await locationService.getNearbyPlaces(lat, lng, radius);
    res.status(200).json({ places });
  } catch (err) {
    handleError(res, err);
  }
};

export const searchPlacesRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const q = String(req.query["q"] || "");
    const lat = req.query["lat"] !== undefined ? Number(req.query["lat"]) : undefined;
    const lng = req.query["lng"] !== undefined ? Number(req.query["lng"]) : undefined;
    const places = await locationService.searchPlaces(
      q,
      lat !== undefined && Number.isFinite(lat) ? lat : undefined,
      lng !== undefined && Number.isFinite(lng) ? lng : undefined
    );
    res.status(200).json({ places });
  } catch (err) {
    handleError(res, err);
  }
};
