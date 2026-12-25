import { Router } from "express";
import { authenticateToken } from "../middleware/auth.middleware.js";
import {
  createPollRest,
  voteOnPollRest,
  addPollOptionRest,
  editPollQuestionRest,
  closePollRest,
  deletePollRest,
  getPollDetailsRest,
} from "../controllers/poll.controller.js";

const router = Router();
router.use(authenticateToken);

router.post("/", createPollRest as any);
router.get("/:pollId", getPollDetailsRest as any);
router.post("/:pollId/vote", voteOnPollRest as any);
router.post("/:pollId/options", addPollOptionRest as any);
router.patch("/:pollId/question", editPollQuestionRest as any);
router.post("/:pollId/close", closePollRest as any);
router.delete("/:pollId", deletePollRest as any);

export default router;
