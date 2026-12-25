import { randomUUID } from "node:crypto";
import { prisma } from "../config/db.js";
import { DomainError, verifyChatParticipationAndBlocks } from "./location.service.js";

export const MAX_POLL_QUESTION_LENGTH = 255;
export const MAX_POLL_OPTIONS = 12;
export const MIN_POLL_OPTIONS = 2;
export const MAX_POLL_OPTION_LENGTH = 100;
export const POLL_EDIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

export interface SerializedPollOption {
  id: string;
  text: string;
  position: number;
  addedBy: string | null;
  voteCount: number;
  percentage: number;
  voters?: Array<{
    id: string;
    username: string;
    avatarUrl: string | null;
    votedAt: string;
  }>;
}

export interface SerializedPoll {
  id: string;
  pollId: string;
  chatId: string;
  creatorId: string;
  creatorName?: string;
  creatorAvatar?: string | null;
  messageId: string | null;
  question: string;
  allowMultipleAnswers: boolean;
  hideVoterIdentities: boolean;
  allowAddingOptions: boolean;
  expiresAt: string | null;
  closedAt: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  canEditQuestion: boolean;
  totalVotes: number;
  totalParticipants: number;
  options: SerializedPollOption[];
  myVotes?: string[];
}

export function serializePoll(poll: any, viewerUserId?: string): SerializedPoll {
  const nowMs = Date.now();
  const expiresAtMs = poll.expiresAt ? new Date(poll.expiresAt).getTime() : null;
  const effectiveStatus =
    poll.status === "OPEN" && expiresAtMs !== null && nowMs >= expiresAtMs
      ? "EXPIRED"
      : poll.status;

  const hideIdentities = Boolean(poll.hideVoterIdentities);
  const allVotes: any[] = Array.isArray(poll.votes) ? poll.votes : [];
  const optionsList: any[] = [...(poll.options || [])].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0)
  );

  const uniqueVoters = new Set<string>();
  const votesByOption = new Map<string, any[]>();
  const myVotes: string[] = [];

  for (const v of allVotes) {
    uniqueVoters.add(v.userId);
    const list = votesByOption.get(v.optionId) ?? [];
    list.push(v);
    votesByOption.set(v.optionId, list);
    if (viewerUserId && v.userId === viewerUserId) {
      myVotes.push(v.optionId);
    }
  }

  const totalVotes = allVotes.length;
  const totalParticipants = uniqueVoters.size;
  const denom = totalParticipants > 0 ? totalParticipants : totalVotes;

  const serializedOptions: SerializedPollOption[] = optionsList.map((opt) => {
    const optVotes = votesByOption.get(opt.id) ?? [];
    const voteCount = optVotes.length;
    const percentage = denom > 0 ? Math.round((voteCount / denom) * 100) : 0;

    const base: SerializedPollOption = {
      id: opt.id,
      text: opt.optionText,
      position: opt.position,
      addedBy: opt.addedBy ?? null,
      voteCount,
      percentage,
    };

    if (!hideIdentities) {
      base.voters = optVotes.map((v) => ({
        id: v.user?.id ?? v.userId,
        username: v.user?.username ?? "User",
        avatarUrl: v.user?.avatarUrl ?? null,
        votedAt: v.updatedAt
          ? new Date(v.updatedAt).toISOString()
          : new Date(v.createdAt).toISOString(),
      }));
    }

    return base;
  });

  const createdAtMs = poll.createdAt ? new Date(poll.createdAt).getTime() : nowMs;
  const canEditQuestion =
    effectiveStatus === "OPEN" && nowMs - createdAtMs <= POLL_EDIT_WINDOW_MS;

  const result: SerializedPoll = {
    id: poll.id,
    pollId: poll.id,
    chatId: poll.chatId,
    creatorId: poll.creatorId,
    creatorName: poll.creator?.username ?? undefined,
    creatorAvatar: poll.creator?.avatarUrl ?? null,
    messageId: poll.messageId ?? null,
    question: poll.question,
    allowMultipleAnswers: Boolean(poll.allowMultipleAnswers),
    hideVoterIdentities: hideIdentities,
    allowAddingOptions: Boolean(poll.allowAddingOptions),
    expiresAt: poll.expiresAt ? new Date(poll.expiresAt).toISOString() : null,
    closedAt: poll.closedAt ? new Date(poll.closedAt).toISOString() : null,
    status: effectiveStatus,
    createdAt: new Date(createdAtMs).toISOString(),
    updatedAt: poll.updatedAt
      ? new Date(poll.updatedAt).toISOString()
      : new Date(createdAtMs).toISOString(),
    canEditQuestion,
    totalVotes,
    totalParticipants,
    options: serializedOptions,
  };

  if (viewerUserId) {
    result.myVotes = myVotes;
  }

  return result;
}

const POLL_INCLUDE = {
  creator: { select: { id: true, username: true, avatarUrl: true } },
  options: { orderBy: { position: "asc" as const } },
  votes: {
    include: {
      user: { select: { id: true, username: true, avatarUrl: true } },
    },
    orderBy: { createdAt: "asc" as const },
  },
};

export function validatePollInput(params: {
  question: unknown;
  options: unknown;
  expiresAt?: unknown;
}) {
  const question = typeof params.question === "string" ? params.question.trim() : "";
  if (!question) {
    throw new DomainError("Poll question is required", 400, "EMPTY_QUESTION");
  }
  if (question.length > MAX_POLL_QUESTION_LENGTH) {
    throw new DomainError(
      `Poll question cannot exceed ${MAX_POLL_QUESTION_LENGTH} characters`,
      400,
      "QUESTION_TOO_LONG"
    );
  }

  if (!Array.isArray(params.options)) {
    throw new DomainError("Poll options must be an array", 400, "INVALID_OPTIONS");
  }

  const cleanedOptions = params.options
    .map((o) => (typeof o === "string" ? o.trim() : String((o as any)?.text ?? "").trim()))
    .filter((o) => o.length > 0);

  if (cleanedOptions.length < MIN_POLL_OPTIONS) {
    throw new DomainError(
      `Poll must have at least ${MIN_POLL_OPTIONS} options`,
      400,
      "TOO_FEW_OPTIONS"
    );
  }
  if (cleanedOptions.length > MAX_POLL_OPTIONS) {
    throw new DomainError(
      `Poll cannot exceed ${MAX_POLL_OPTIONS} options`,
      400,
      "TOO_MANY_OPTIONS"
    );
  }

  for (const opt of cleanedOptions) {
    if (opt.length > MAX_POLL_OPTION_LENGTH) {
      throw new DomainError(
        `Poll option "${opt.slice(0, 20)}..." exceeds ${MAX_POLL_OPTION_LENGTH} characters`,
        400,
        "OPTION_TOO_LONG"
      );
    }
  }

  let parsedExpiresAt: Date | null = null;
  if (params.expiresAt !== undefined && params.expiresAt !== null && params.expiresAt !== "") {
    const dt = new Date(String(params.expiresAt));
    if (Number.isNaN(dt.getTime())) {
      throw new DomainError("Invalid poll expiry date", 400, "INVALID_EXPIRY");
    }
    if (dt.getTime() <= Date.now()) {
      throw new DomainError("Poll closing date must be in the future", 400, "PAST_EXPIRY");
    }
    parsedExpiresAt = dt;
  }

  return {
    question,
    options: cleanedOptions,
    expiresAt: parsedExpiresAt,
  };
}

function buildPollMessageContentJson(serialized: SerializedPoll): string {
  // Always strip per-user `myVotes` when persisting shared Message.content snapshot;
  // and preserve hideVoterIdentities guarantees (serialized.options already omits `voters` when hidden).
  const shared: SerializedPoll = { ...serialized };
  delete shared.myVotes;
  return JSON.stringify({
    mediaType: "POLL",
    ...shared,
  });
}

export async function createPoll(params: {
  userId: string;
  chatId: string;
  question: string;
  options: string[];
  allowMultipleAnswers?: boolean;
  hideVoterIdentities?: boolean;
  allowAddingOptions?: boolean;
  expiresAt?: string | Date | null;
}) {
  const { userId, chatId } = params;
  const validated = validatePollInput(params);
  const { participantIds } = await verifyChatParticipationAndBlocks(chatId, userId);

  const pollId = randomUUID();
  const now = new Date();
  const allowMultipleAnswers = Boolean(params.allowMultipleAnswers);
  const hideVoterIdentities = Boolean(params.hideVoterIdentities);
  const allowAddingOptions = Boolean(params.allowAddingOptions);

  const result = await prisma.$transaction(async (tx) => {
    const message = await tx.message.create({
      data: {
        content: JSON.stringify({
          mediaType: "POLL",
          pollId,
          question: validated.question,
          allowMultipleAnswers,
          hideVoterIdentities,
          allowAddingOptions,
          expiresAt: validated.expiresAt ? validated.expiresAt.toISOString() : null,
          status: "OPEN",
        }),
        conversationId: chatId,
        senderId: userId,
        mediaType: "POLL",
      },
      include: {
        sender: { select: { id: true, username: true, avatarUrl: true } },
        receipts: true,
        reactions: true,
        parentMessage: true,
      },
    });

    const createdPoll = await tx.poll.create({
      data: {
        id: pollId,
        chatId,
        creatorId: userId,
        messageId: message.id,
        question: validated.question,
        allowMultipleAnswers,
        hideVoterIdentities,
        allowAddingOptions,
        expiresAt: validated.expiresAt,
        status: "OPEN",
        options: {
          create: validated.options.map((optionText, index) => ({
            optionText,
            position: index,
            addedBy: userId,
          })),
        },
      },
      include: POLL_INCLUDE,
    });

    const publicSnapshot = serializePoll(createdPoll);
    const syncedMessage = await tx.message.update({
      where: { id: message.id },
      data: { content: buildPollMessageContentJson(publicSnapshot) },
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

    await tx.conversation.update({
      where: { id: chatId },
      data: { updatedAt: now },
    });

    return {
      poll: serializePoll(createdPoll, userId),
      publicPoll: publicSnapshot,
      message: syncedMessage,
    };
  });

  return {
    poll: result.poll,
    publicPoll: result.publicPoll,
    message: {
      ...result.message,
      poll: result.publicPoll,
    },
    participantIds,
  };
}

export async function voteOnPoll(params: {
  userId: string;
  pollId: string;
  optionId?: string;
  optionIds?: string[];
  action?: "TOGGLE" | "SET";
}) {
  const { userId, pollId } = params;
  if (!pollId) {
    throw new DomainError("Poll ID is required", 400, "MISSING_POLL_ID");
  }

  const prePoll = await prisma.poll.findUnique({
    where: { id: pollId },
    select: { id: true, chatId: true, status: true, expiresAt: true },
  });
  if (!prePoll) {
    throw new DomainError("Poll not found", 404, "POLL_NOT_FOUND");
  }

  const { participantIds } = await verifyChatParticipationAndBlocks(prePoll.chatId, userId);

  const txResult = await prisma.$transaction(async (tx) => {
    const poll = await tx.poll.findUnique({
      where: { id: pollId },
      include: { options: true },
    });
    if (!poll || poll.status === "DELETED") {
      throw new DomainError("Poll not found", 404, "POLL_NOT_FOUND");
    }

    if (poll.status !== "OPEN") {
      throw new DomainError(`Poll is ${poll.status.toLowerCase()}`, 400, "POLL_CLOSED");
    }
    if (poll.expiresAt && Date.now() >= new Date(poll.expiresAt).getTime()) {
      await tx.poll.update({
        where: { id: pollId },
        data: { status: "EXPIRED", closedAt: new Date() },
      });
      throw new DomainError("Poll has expired", 400, "POLL_EXPIRED");
    }

    const validOptionIds = new Set(poll.options.map((o) => o.id));
    const requestedIds = Array.isArray(params.optionIds)
      ? Array.from(new Set(params.optionIds.filter(Boolean)))
      : params.optionId
        ? [params.optionId]
        : [];

    for (const id of requestedIds) {
      if (!validOptionIds.has(id)) {
        throw new DomainError("Invalid poll option", 400, "INVALID_OPTION");
      }
    }

    const mode = params.action ?? (Array.isArray(params.optionIds) ? "SET" : "TOGGLE");

    if (!poll.allowMultipleAnswers) {
      if (requestedIds.length > 1) {
        throw new DomainError(
          "This poll only allows selecting a single option",
          400,
          "SINGLE_VOTE_ONLY"
        );
      }

      if (requestedIds.length === 0) {
        await tx.pollVote.deleteMany({ where: { pollId, userId } });
      } else {
        const targetId = requestedIds[0]!;
        const existingVote = await tx.pollVote.findUnique({
          where: { pollId_optionId_userId: { pollId, optionId: targetId, userId } },
        });

        await tx.pollVote.deleteMany({ where: { pollId, userId } });

        // In TOGGLE mode, clicking the already-selected option removes the vote;
        // otherwise select the new option. In SET mode, always set the requested option.
        if (mode === "SET" || !existingVote) {
          await tx.pollVote.create({
            data: { pollId, optionId: targetId, userId },
          });
        }
      }
    } else {
      if (mode === "TOGGLE" && requestedIds.length === 1) {
        const targetId = requestedIds[0]!;
        const existingVote = await tx.pollVote.findUnique({
          where: { pollId_optionId_userId: { pollId, optionId: targetId, userId } },
        });
        if (existingVote) {
          await tx.pollVote.delete({ where: { id: existingVote.id } });
        } else {
          await tx.pollVote.create({ data: { pollId, optionId: targetId, userId } });
        }
      } else {
        await tx.pollVote.deleteMany({
          where: {
            pollId,
            userId,
            optionId: { notIn: requestedIds },
          },
        });
        for (const optId of requestedIds) {
          await tx.pollVote.upsert({
            where: { pollId_optionId_userId: { pollId, optionId: optId, userId } },
            create: { pollId, optionId: optId, userId },
            update: {},
          });
        }
      }
    }

    const updatedPoll = await tx.poll.findUnique({
      where: { id: pollId },
      include: POLL_INCLUDE,
    });

    const publicSnapshot = serializePoll(updatedPoll);
    if (updatedPoll?.messageId) {
      await tx.message.update({
        where: { id: updatedPoll.messageId },
        data: { content: buildPollMessageContentJson(publicSnapshot) },
      });
    }

    return {
      poll: serializePoll(updatedPoll, userId),
      publicPoll: publicSnapshot,
    };
  });

  return {
    poll: txResult.poll,
    publicPoll: txResult.publicPoll,
    chatId: prePoll.chatId,
    participantIds,
  };
}

export async function addPollOption(params: {
  userId: string;
  pollId: string;
  optionText: string;
}) {
  const { userId, pollId } = params;
  const cleanText = typeof params.optionText === "string" ? params.optionText.trim() : "";
  if (!cleanText) {
    throw new DomainError("Option text is required", 400, "EMPTY_OPTION");
  }
  if (cleanText.length > MAX_POLL_OPTION_LENGTH) {
    throw new DomainError(
      `Option text cannot exceed ${MAX_POLL_OPTION_LENGTH} characters`,
      400,
      "OPTION_TOO_LONG"
    );
  }

  const pollMeta = await prisma.poll.findUnique({
    where: { id: pollId },
    select: { id: true, chatId: true },
  });
  if (!pollMeta) {
    throw new DomainError("Poll not found", 404, "POLL_NOT_FOUND");
  }

  const { participantIds } = await verifyChatParticipationAndBlocks(pollMeta.chatId, userId);

  const txResult = await prisma.$transaction(async (tx) => {
    const poll = await tx.poll.findUnique({
      where: { id: pollId },
      include: { options: { orderBy: { position: "asc" } } },
    });
    if (!poll || poll.status === "DELETED") {
      throw new DomainError("Poll not found", 404, "POLL_NOT_FOUND");
    }
    if (poll.status !== "OPEN" || (poll.expiresAt && Date.now() >= poll.expiresAt.getTime())) {
      throw new DomainError("Cannot add options to a closed or expired poll", 400, "POLL_CLOSED");
    }
    if (!poll.allowAddingOptions && poll.creatorId !== userId) {
      throw new DomainError("Participants are not allowed to add options to this poll", 403, "ADD_OPTION_DISABLED");
    }
    if (poll.options.length >= MAX_POLL_OPTIONS) {
      throw new DomainError(
        `Maximum ${MAX_POLL_OPTIONS} options reached`,
        400,
        "TOO_MANY_OPTIONS"
      );
    }

    const nextPos = poll.options.reduce((max, o) => Math.max(max, o.position), -1) + 1;
    const newOption = await tx.pollOption.create({
      data: {
        pollId,
        optionText: cleanText,
        position: nextPos,
        addedBy: userId,
      },
    });

    const refreshed = await tx.poll.findUnique({
      where: { id: pollId },
      include: POLL_INCLUDE,
    });

    const publicSnapshot = serializePoll(refreshed);
    if (refreshed?.messageId) {
      await tx.message.update({
        where: { id: refreshed.messageId },
        data: { content: buildPollMessageContentJson(publicSnapshot) },
      });
    }

    return {
      newOption,
      poll: serializePoll(refreshed, userId),
      publicPoll: publicSnapshot,
    };
  });

  return {
    ...txResult,
    chatId: pollMeta.chatId,
    participantIds,
  };
}

export async function editPollQuestion(params: {
  userId: string;
  pollId: string;
  question: string;
}) {
  const { userId, pollId } = params;
  const cleanQ = typeof params.question === "string" ? params.question.trim() : "";
  if (!cleanQ) {
    throw new DomainError("Poll question is required", 400, "EMPTY_QUESTION");
  }
  if (cleanQ.length > MAX_POLL_QUESTION_LENGTH) {
    throw new DomainError(
      `Poll question cannot exceed ${MAX_POLL_QUESTION_LENGTH} characters`,
      400,
      "QUESTION_TOO_LONG"
    );
  }

  const existing = await prisma.poll.findUnique({
    where: { id: pollId },
    select: { id: true, chatId: true, creatorId: true, status: true, createdAt: true, expiresAt: true },
  });
  if (!existing || existing.status === "DELETED") {
    throw new DomainError("Poll not found", 404, "POLL_NOT_FOUND");
  }
  if (existing.creatorId !== userId) {
    throw new DomainError("Only the poll creator can edit this poll", 403, "NOT_CREATOR");
  }

  const { participantIds } = await verifyChatParticipationAndBlocks(existing.chatId, userId);

  if (existing.status !== "OPEN" || (existing.expiresAt && Date.now() >= existing.expiresAt.getTime())) {
    throw new DomainError("Cannot edit a closed or expired poll", 400, "POLL_CLOSED");
  }
  if (Date.now() - new Date(existing.createdAt).getTime() > POLL_EDIT_WINDOW_MS) {
    throw new DomainError(
      "Poll question can only be edited within 15 minutes of creation",
      400,
      "EDIT_WINDOW_EXPIRED"
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const p = await tx.poll.update({
      where: { id: pollId },
      data: { question: cleanQ },
      include: POLL_INCLUDE,
    });
    const publicSnapshot = serializePoll(p);
    if (p.messageId) {
      await tx.message.update({
        where: { id: p.messageId },
        data: { content: buildPollMessageContentJson(publicSnapshot) },
      });
    }
    return {
      poll: serializePoll(p, userId),
      publicPoll: publicSnapshot,
    };
  });

  return {
    ...updated,
    chatId: existing.chatId,
    participantIds,
  };
}

export async function closePoll(params: { userId: string; pollId: string }) {
  const { userId, pollId } = params;
  const existing = await prisma.poll.findUnique({
    where: { id: pollId },
    select: { id: true, chatId: true, creatorId: true, status: true },
  });
  if (!existing || existing.status === "DELETED") {
    throw new DomainError("Poll not found", 404, "POLL_NOT_FOUND");
  }

  const { participantIds } = await verifyChatParticipationAndBlocks(existing.chatId, userId);

  if (existing.creatorId !== userId) {
    throw new DomainError("Only the poll creator can close this poll", 403, "NOT_CREATOR");
  }
  if (existing.status === "CLOSED") {
    const full = await prisma.poll.findUnique({ where: { id: pollId }, include: POLL_INCLUDE });
    const pub = serializePoll(full);
    return { poll: serializePoll(full, userId), publicPoll: pub, chatId: existing.chatId, participantIds };
  }

  const updated = await prisma.$transaction(async (tx) => {
    const p = await tx.poll.update({
      where: { id: pollId },
      data: { status: "CLOSED", closedAt: new Date() },
      include: POLL_INCLUDE,
    });
    const publicSnapshot = serializePoll(p);
    if (p.messageId) {
      await tx.message.update({
        where: { id: p.messageId },
        data: { content: buildPollMessageContentJson(publicSnapshot) },
      });
    }
    return {
      poll: serializePoll(p, userId),
      publicPoll: publicSnapshot,
    };
  });

  return {
    ...updated,
    chatId: existing.chatId,
    participantIds,
  };
}

export async function deletePoll(params: {
  userId: string;
  pollId: string;
  scope?: "EVERYONE" | "ME";
}) {
  const { userId, pollId, scope = "EVERYONE" } = params;
  const existing = await prisma.poll.findUnique({
    where: { id: pollId },
    select: { id: true, chatId: true, creatorId: true, messageId: true, status: true },
  });
  if (!existing || existing.status === "DELETED") {
    throw new DomainError("Poll not found", 404, "POLL_NOT_FOUND");
  }

  const { participantIds } = await verifyChatParticipationAndBlocks(existing.chatId, userId);

  if (scope === "ME") {
    if (existing.messageId) {
      await prisma.deletedMessage.upsert({
        where: { messageId_userId: { messageId: existing.messageId, userId } },
        create: { userId, messageId: existing.messageId },
        update: {},
      });
    }
    return {
      pollId,
      messageId: existing.messageId,
      chatId: existing.chatId,
      scope: "ME" as const,
      participantIds,
    };
  }

  if (existing.creatorId !== userId) {
    throw new DomainError("Only the poll creator can delete this poll for everyone", 403, "NOT_CREATOR");
  }

  await prisma.$transaction(async (tx) => {
    await tx.poll.update({
      where: { id: pollId },
      data: { status: "DELETED", closedAt: new Date() },
    });
    if (existing.messageId) {
      await tx.message.update({
        where: { id: existing.messageId },
        data: {
          isDeleted: true,
          content: "This message was deleted",
          mediaType: null,
        },
      });
    }
  });

  return {
    pollId,
    messageId: existing.messageId,
    chatId: existing.chatId,
    scope: "EVERYONE" as const,
    participantIds,
  };
}

export async function getPollDetails(params: { userId: string; pollId: string }) {
  const { userId, pollId } = params;
  let poll = await prisma.poll.findUnique({
    where: { id: pollId },
    include: POLL_INCLUDE,
  });

  if (!poll || poll.status === "DELETED") {
    throw new DomainError("Poll not found", 404, "POLL_NOT_FOUND");
  }

  await verifyChatParticipationAndBlocks(poll.chatId, userId);

  if (poll.status === "OPEN" && poll.expiresAt && Date.now() >= new Date(poll.expiresAt).getTime()) {
    poll = await prisma.poll.update({
      where: { id: pollId },
      data: { status: "EXPIRED", closedAt: new Date() },
      include: POLL_INCLUDE,
    });
    if (poll.messageId) {
      await prisma.message.update({
        where: { id: poll.messageId },
        data: { content: buildPollMessageContentJson(serializePoll(poll)) },
      }).catch(() => {});
    }
  }

  return serializePoll(poll, userId);
}

export async function expireOverduePolls() {
  const now = new Date();
  const overdue = await prisma.poll.findMany({
    where: { status: "OPEN", expiresAt: { lte: now } },
    include: POLL_INCLUDE,
    take: 200,
  });

  if (overdue.length === 0) return [];

  const results: Array<{ chatId: string; publicPoll: SerializedPoll }> = [];
  for (const p of overdue) {
    try {
      const updated = await prisma.poll.update({
        where: { id: p.id },
        data: { status: "EXPIRED", closedAt: now },
        include: POLL_INCLUDE,
      });
      const publicPoll = serializePoll(updated);
      if (updated.messageId) {
        await prisma.message.update({
          where: { id: updated.messageId },
          data: { content: buildPollMessageContentJson(publicPoll) },
        }).catch(() => {});
      }
      results.push({ chatId: updated.chatId, publicPoll });
    } catch {
      // Non-blocking per-poll expiry
    }
  }

  return results;
}
