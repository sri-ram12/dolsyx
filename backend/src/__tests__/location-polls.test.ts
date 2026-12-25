import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../config/db.js";
import {
  DomainError,
  validateCoordinates,
  haversineMeters,
  serializeLocationSession,
  verifyChatParticipationAndBlocks,
  updateLiveLocation,
  respondToLocationRequest,
  clearLocationCache,
} from "../services/location.service.js";
import {
  MAX_POLL_QUESTION_LENGTH,
  MAX_POLL_OPTIONS,
  MAX_POLL_OPTION_LENGTH,
  POLL_EDIT_WINDOW_MS,
  validatePollInput,
  serializePoll,
  voteOnPoll,
  addPollOption,
  editPollQuestion,
  closePoll,
} from "../services/poll.service.js";

describe("DOLSYX Live Location Sharing & Interactive Polls Backend Tests", () => {
  const originals: Record<string, any> = {};

  beforeEach(() => {
    clearLocationCache();
    originals.participantFindMany = prisma.participant.findMany;
    originals.userBlockFindFirst = prisma.userBlock.findFirst;
    originals.locationSharingFindUnique = prisma.locationSharing.findUnique;
    originals.locationSharingUpdate = prisma.locationSharing.update;
    originals.locationRequestFindUnique = prisma.locationRequest.findUnique;
    originals.pollFindUnique = prisma.poll.findUnique;
    originals.transaction = prisma.$transaction;
  });

  afterEach(() => {
    (prisma.participant as any).findMany = originals.participantFindMany;
    (prisma.userBlock as any).findFirst = originals.userBlockFindFirst;
    (prisma.locationSharing as any).findUnique = originals.locationSharingFindUnique;
    (prisma.locationSharing as any).update = originals.locationSharingUpdate;
    (prisma.locationRequest as any).findUnique = originals.locationRequestFindUnique;
    (prisma.poll as any).findUnique = originals.pollFindUnique;
    (prisma as any).$transaction = originals.transaction;
  });

  // ── LOCATION TESTS ──────────────────────────────────────────────────────────

  test("1. Coordinate Validation: accepts valid GPS telemetry and rejects out-of-range/NaN coordinates", () => {
    const valid = validateCoordinates(17.385, 78.4867, 12.5, 4.2, 180);
    assert.equal(valid.latitude, 17.385);
    assert.equal(valid.longitude, 78.4867);
    assert.equal(valid.accuracy, 12.5);
    assert.equal(valid.speed, 4.2);
    assert.equal(valid.heading, 180);

    assert.throws(() => validateCoordinates(95, 78), DomainError);
    assert.throws(() => validateCoordinates(17, -185), DomainError);
    assert.throws(() => validateCoordinates(Number.NaN, 78), DomainError);
    assert.throws(() => validateCoordinates(17, 78, -5), DomainError);
  });

  test("2. Haversine Stationary Distance Check: accurately measures movement in meters", () => {
    const dSame = haversineMeters(17.385, 78.4867, 17.385, 78.4867);
    assert.equal(dSame, 0);

    // ~111m per 0.001 degree latitude
    const dMoved = haversineMeters(17.385, 78.4867, 17.386, 78.4867);
    assert.ok(dMoved > 100 && dMoved < 120);
  });

  test("3. Location Session Serialization: enforces server expiry authority", () => {
    const active = serializeLocationSession({
      id: "sess_1",
      userId: "user_a",
      chatId: "chat_1",
      messageId: "msg_1",
      status: "ACTIVE",
      startedAt: new Date(Date.now() - 60_000),
      expiresAt: new Date(Date.now() + 600_000),
      lastLatitude: 17.385,
      lastLongitude: 78.4867,
      lastUpdatedAt: new Date(),
    });
    assert.equal(active.status, "ACTIVE");
    assert.ok(active.remainingMs > 500_000);

    const overdue = serializeLocationSession({
      id: "sess_2",
      userId: "user_a",
      chatId: "chat_1",
      messageId: "msg_2",
      status: "ACTIVE",
      startedAt: new Date(Date.now() - 900_000),
      expiresAt: new Date(Date.now() - 1_000),
      lastLatitude: 17.385,
      lastLongitude: 78.4867,
    });
    assert.equal(overdue.status, "EXPIRED");
    assert.equal(overdue.remainingMs, 0);
  });

  test("4. Chat Membership & Block Security: blocks non-participants and blocked users", async () => {
    (prisma.participant as any).findMany = async () => [
      { userId: "user_a", role: "MEMBER", conversation: { id: "chat_1", isGroup: false, name: null } },
      { userId: "user_b", role: "MEMBER", conversation: { id: "chat_1", isGroup: false, name: null } },
    ];
    (prisma.userBlock as any).findFirst = async () => null;

    const ok = await verifyChatParticipationAndBlocks("chat_1", "user_a");
    assert.deepEqual(ok.participantIds, ["user_a", "user_b"]);

    // Non-participant attacker rejected
    await assert.rejects(
      () => verifyChatParticipationAndBlocks("chat_1", "attacker_z"),
      (err: any) => err instanceof DomainError && err.statusCode === 403
    );

    // Blocked user rejected
    (prisma.userBlock as any).findFirst = async () => ({ id: "block_1" });
    await assert.rejects(
      () => verifyChatParticipationAndBlocks("chat_1", "user_a"),
      (err: any) => err instanceof DomainError && err.code === "USER_BLOCKED"
    );
  });

  test("5. Live Location Ownership & Expiry Enforcement: rejects non-owner and stops overdue sessions", async () => {
    (prisma.participant as any).findMany = async () => [
      { userId: "user_a", role: "MEMBER", conversation: { id: "chat_1", isGroup: false, name: null } },
      { userId: "user_b", role: "MEMBER", conversation: { id: "chat_1", isGroup: false, name: null } },
    ];
    (prisma.userBlock as any).findFirst = async () => null;

    (prisma.locationSharing as any).findUnique = async () => ({
      id: "sess_live",
      userId: "user_a",
      chatId: "chat_1",
      messageId: "msg_live",
      status: "ACTIVE",
      expiresAt: new Date(Date.now() - 5000), // expired
      lastLatitude: 17.3,
      lastLongitude: 78.4,
    });

    // Non-owner cannot update user_a's session
    await assert.rejects(
      () => updateLiveLocation({ userId: "user_b", sessionId: "sess_live", latitude: 17.31, longitude: 78.41 }),
      (err: any) => err instanceof DomainError && err.statusCode === 403 && err.code === "NOT_OWNER"
    );

    // Owner update past expiry marks EXPIRED server-side
    let markedStatus = "";
    (prisma as any).$transaction = async (fn: any) => {
      const tx = {
        locationSharing: {
          update: async ({ data }: any) => {
            markedStatus = data.status;
            return {
              id: "sess_live",
              userId: "user_a",
              chatId: "chat_1",
              messageId: "msg_live",
              status: data.status,
              stoppedAt: data.stoppedAt,
              expiresAt: new Date(Date.now() - 5000),
              user: { id: "user_a", username: "Alice", avatarUrl: null },
            };
          },
        },
        message: { update: async () => ({}) },
      };
      return fn(tx);
    };

    const res = await updateLiveLocation({
      userId: "user_a",
      sessionId: "sess_live",
      latitude: 17.31,
      longitude: 78.41,
    });
    assert.equal(res.expired, true);
    assert.equal(markedStatus, "EXPIRED");
  });

  test("6. Location Request Consent: rejects requester answering own request & rejects missing coords", async () => {
    (prisma.participant as any).findMany = async () => [
      { userId: "user_a", role: "MEMBER", conversation: { id: "chat_1", isGroup: false, name: null } },
      { userId: "user_b", role: "MEMBER", conversation: { id: "chat_1", isGroup: false, name: null } },
    ];
    (prisma.userBlock as any).findFirst = async () => null;
    (prisma.locationRequest as any).findUnique = async () => ({
      id: "req_1",
      chatId: "chat_1",
      requesterId: "user_a",
      targetUserId: "user_b",
      status: "PENDING",
    });

    await assert.rejects(
      () => respondToLocationRequest({ userId: "user_a", requestId: "req_1", action: "DECLINE" }),
      (err: any) => err instanceof DomainError && err.statusCode === 403
    );

    await assert.rejects(
      () => respondToLocationRequest({ userId: "user_b", requestId: "req_1", action: "ACCEPT_CURRENT" }),
      (err: any) => err instanceof DomainError && err.code === "INVALID_COORDS"
    );
  });

  // ── POLL TESTS ──────────────────────────────────────────────────────────────

  test("7. Poll Input Validation: enforces 255-char question, 12 options max (rejects 13th), 100-char option max", () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `Option ${i + 1}`);
    const valid = validatePollInput({ question: "Where for dinner?", options: twelve });
    assert.equal(valid.options.length, MAX_POLL_OPTIONS);

    const thirteen = [...twelve, "Option 13"];
    assert.throws(
      () => validatePollInput({ question: "Too many", options: thirteen }),
      (err: any) => err instanceof DomainError && err.code === "TOO_MANY_OPTIONS"
    );

    assert.throws(
      () => validatePollInput({ question: "Only one", options: ["Solo"] }),
      (err: any) => err instanceof DomainError && err.code === "TOO_FEW_OPTIONS"
    );

    assert.throws(
      () => validatePollInput({ question: "Q".repeat(MAX_POLL_QUESTION_LENGTH + 1), options: ["A", "B"] }),
      (err: any) => err instanceof DomainError && err.code === "QUESTION_TOO_LONG"
    );

    assert.throws(
      () => validatePollInput({ question: "Valid Q", options: ["A", "X".repeat(MAX_POLL_OPTION_LENGTH + 1)] }),
      (err: any) => err instanceof DomainError && err.code === "OPTION_TOO_LONG"
    );
  });

  test("8. Anonymous Poll Guarantee: hideVoterIdentities strictly strips voter profiles while computing accurate percentages", () => {
    const basePoll = {
      id: "poll_anon",
      chatId: "chat_1",
      creatorId: "user_a",
      messageId: "msg_p1",
      question: "Anonymous Vote?",
      allowMultipleAnswers: false,
      hideVoterIdentities: true,
      allowAddingOptions: false,
      status: "OPEN",
      expiresAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      creator: { id: "user_a", username: "Alice", avatarUrl: null },
      options: [
        { id: "opt_1", optionText: "Yes", position: 0, addedBy: "user_a" },
        { id: "opt_2", optionText: "No", position: 1, addedBy: "user_a" },
      ],
      votes: [
        { id: "v1", optionId: "opt_1", userId: "user_a", createdAt: new Date(), user: { id: "user_a", username: "Alice", avatarUrl: null } },
        { id: "v2", optionId: "opt_1", userId: "user_b", createdAt: new Date(), user: { id: "user_b", username: "Bob", avatarUrl: null } },
        { id: "v3", optionId: "opt_2", userId: "user_c", createdAt: new Date(), user: { id: "user_c", username: "Carol", avatarUrl: null } },
      ],
    };

    const anonSerialized = serializePoll(basePoll, "user_b");
    assert.equal(anonSerialized.totalParticipants, 3);
    assert.equal(anonSerialized.options[0]!.voteCount, 2);
    assert.equal(anonSerialized.options[0]!.percentage, 67);
    assert.equal(anonSerialized.options[0]!.voters, undefined, "Voters array MUST be omitted when anonymous");
    assert.deepEqual(anonSerialized.myVotes, ["opt_1"]);

    const publicSerialized = serializePoll({ ...basePoll, hideVoterIdentities: false }, "user_b");
    assert.equal(publicSerialized.options[0]!.voters?.length, 2);
    assert.equal(publicSerialized.options[0]!.voters?.[0]?.username, "Alice");
  });

  test("9. Single-Vote Mode Enforcement & Edit 15-min Window + 13th Option Guard", async () => {
    (prisma.participant as any).findMany = async () => [
      { userId: "user_a", role: "MEMBER", conversation: { id: "chat_1", isGroup: true, name: "Team" } },
      { userId: "user_b", role: "MEMBER", conversation: { id: "chat_1", isGroup: true, name: "Team" } },
    ];
    (prisma.userBlock as any).findFirst = async () => null;

    // Single vote rejects selecting 2 options at once
    (prisma.poll as any).findUnique = async () => ({ id: "poll_1", chatId: "chat_1", status: "OPEN", expiresAt: null });
    (prisma as any).$transaction = async (fn: any) =>
      fn({
        poll: {
          findUnique: async () => ({
            id: "poll_1",
            chatId: "chat_1",
            status: "OPEN",
            allowMultipleAnswers: false,
            expiresAt: null,
            options: [{ id: "o1" }, { id: "o2" }],
          }),
        },
      });

    await assert.rejects(
      () => voteOnPoll({ userId: "user_a", pollId: "poll_1", optionIds: ["o1", "o2"] }),
      (err: any) => err instanceof DomainError && err.code === "SINGLE_VOTE_ONLY"
    );

    // Edit question rejected after 15 minutes
    (prisma.poll as any).findUnique = async () => ({
      id: "poll_1",
      chatId: "chat_1",
      creatorId: "user_a",
      status: "OPEN",
      createdAt: new Date(Date.now() - POLL_EDIT_WINDOW_MS - 10_000),
      expiresAt: null,
    });
    await assert.rejects(
      () => editPollQuestion({ userId: "user_a", pollId: "poll_1", question: "Late edit?" }),
      (err: any) => err instanceof DomainError && err.code === "EDIT_WINDOW_EXPIRED"
    );

    // Adding 13th option rejected
    (prisma.poll as any).findUnique = async () => ({ id: "poll_1", chatId: "chat_1" });
    (prisma as any).$transaction = async (fn: any) =>
      fn({
        poll: {
          findUnique: async () => ({
            id: "poll_1",
            chatId: "chat_1",
            creatorId: "user_a",
            status: "OPEN",
            allowAddingOptions: true,
            expiresAt: null,
            options: Array.from({ length: 12 }, (_, i) => ({ id: `o${i}`, position: i })),
          }),
        },
      });
    await assert.rejects(
      () => addPollOption({ userId: "user_b", pollId: "poll_1", optionText: "13th" }),
      (err: any) => err instanceof DomainError && err.code === "TOO_MANY_OPTIONS"
    );

    // Only creator can close poll
    (prisma.poll as any).findUnique = async () => ({
      id: "poll_1",
      chatId: "chat_1",
      creatorId: "user_a",
      status: "OPEN",
    });
    await assert.rejects(
      () => closePoll({ userId: "user_b", pollId: "poll_1" }),
      (err: any) => err instanceof DomainError && err.code === "NOT_CREATOR"
    );
  });
});
