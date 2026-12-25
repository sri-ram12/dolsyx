import type { Response } from "express";
import type { AuthRequest } from "../middleware/auth.middleware.js";
import * as pollService from "../services/poll.service.js";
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
  console.error("[PollController] Error:", err);
  res.status(500).json({ message: "Internal server error" });
}

export const createPollRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const {
      chatId,
      conversationId,
      question,
      options,
      allowMultipleAnswers,
      hideVoterIdentities,
      allowAddingOptions,
      expiresAt,
    } = req.body;

    const targetChatId = chatId || conversationId;
    const result = await pollService.createPoll({
      userId,
      chatId: targetChatId,
      question,
      options,
      allowMultipleAnswers,
      hideVoterIdentities,
      allowAddingOptions,
      expiresAt,
    });

    emitToChat(req, targetChatId, result.participantIds, "new_message", {
      message: result.message,
      conversationId: targetChatId,
    });
    emitToChat(req, targetChatId, result.participantIds, "poll:create", {
      chatId: targetChatId,
      conversationId: targetChatId,
      poll: result.publicPoll,
      message: result.message,
    });

    res.status(201).json({ poll: result.poll, message: result.message });
  } catch (err) {
    handleError(res, err);
  }
};

export const voteOnPollRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const pollId = req.params["pollId"] as string;
    const { optionId, optionIds, action } = req.body;

    const result = await pollService.voteOnPoll({
      userId,
      pollId,
      optionId,
      optionIds,
      action,
    });

    const broadcastPayload = {
      chatId: result.chatId,
      conversationId: result.chatId,
      pollId: result.publicPoll.id,
      messageId: result.publicPoll.messageId,
      poll: result.publicPoll,
    };

    emitToChat(req, result.chatId, result.participantIds, "poll:vote:update", broadcastPayload);
    emitToChat(req, result.chatId, result.participantIds, "poll:results", broadcastPayload);

    res.status(200).json({ poll: result.poll });
  } catch (err) {
    handleError(res, err);
  }
};

export const addPollOptionRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const pollId = req.params["pollId"] as string;
    const { optionText } = req.body;

    const result = await pollService.addPollOption({
      userId,
      pollId,
      optionText,
    });

    emitToChat(req, result.chatId, result.participantIds, "poll:option:add", {
      chatId: result.chatId,
      conversationId: result.chatId,
      pollId,
      messageId: result.publicPoll.messageId,
      option: result.newOption,
      poll: result.publicPoll,
    });
    emitToChat(req, result.chatId, result.participantIds, "poll:results", {
      chatId: result.chatId,
      conversationId: result.chatId,
      pollId,
      messageId: result.publicPoll.messageId,
      poll: result.publicPoll,
    });

    res.status(201).json({ option: result.newOption, poll: result.poll });
  } catch (err) {
    handleError(res, err);
  }
};

export const editPollQuestionRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const pollId = req.params["pollId"] as string;
    const { question } = req.body;

    const result = await pollService.editPollQuestion({
      userId,
      pollId,
      question,
    });

    emitToChat(req, result.chatId, result.participantIds, "poll:results", {
      chatId: result.chatId,
      conversationId: result.chatId,
      pollId,
      messageId: result.publicPoll.messageId,
      poll: result.publicPoll,
    });

    res.status(200).json({ poll: result.poll });
  } catch (err) {
    handleError(res, err);
  }
};

export const closePollRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const pollId = req.params["pollId"] as string;

    const result = await pollService.closePoll({ userId, pollId });

    emitToChat(req, result.chatId, result.participantIds, "poll:close", {
      chatId: result.chatId,
      conversationId: result.chatId,
      pollId,
      messageId: result.publicPoll.messageId,
      poll: result.publicPoll,
    });

    res.status(200).json({ poll: result.poll });
  } catch (err) {
    handleError(res, err);
  }
};

export const deletePollRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const pollId = req.params["pollId"] as string;
    const scope = req.query["scope"] === "ME" || req.body?.scope === "ME" ? "ME" : "EVERYONE";

    const result = await pollService.deletePoll({ userId, pollId, scope });

    if (result.scope === "EVERYONE") {
      emitToChat(req, result.chatId, result.participantIds, "poll:delete", {
        chatId: result.chatId,
        conversationId: result.chatId,
        pollId,
        messageId: result.messageId,
      });
      if (result.messageId) {
        emitToChat(req, result.chatId, result.participantIds, "message_deleted", {
          conversationId: result.chatId,
          messageId: result.messageId,
        });
      }
    }

    res.status(200).json({ deleted: true, ...result });
  } catch (err) {
    handleError(res, err);
  }
};

export const getPollDetailsRest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const pollId = req.params["pollId"] as string;
    const poll = await pollService.getPollDetails({ userId, pollId });
    res.status(200).json({ poll });
  } catch (err) {
    handleError(res, err);
  }
};
