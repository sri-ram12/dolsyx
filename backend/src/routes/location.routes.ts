import { Router } from "express";
import { authenticateToken } from "../middleware/auth.middleware.js";
import {
  sendCurrentLocationRest,
  startLiveLocationRest,
  updateLiveLocationRest,
  stopLiveLocationRest,
  stopAllLiveLocationsRest,
  getChatLiveLocationsRest,
  getLocationSessionRest,
  getLocationSessionTrailRest,
  createLocationRequestRest,
  respondLocationRequestRest,
  reverseGeocodeRest,
  getNearbyPlacesRest,
  searchPlacesRest,
} from "../controllers/location.controller.js";

const router = Router();
router.use(authenticateToken);

router.post("/current", sendCurrentLocationRest as any);
router.post("/live/start", startLiveLocationRest as any);
router.post("/live/:sessionId/update", updateLiveLocationRest as any);
router.post("/live/:sessionId/stop", stopLiveLocationRest as any);
router.post("/live/stop", stopLiveLocationRest as any);
router.post("/live/stop-all", stopAllLiveLocationsRest as any);
router.get("/chat/:chatId", getChatLiveLocationsRest as any);
router.get("/session/:sessionId", getLocationSessionRest as any);
router.get("/session/:sessionId/trail", getLocationSessionTrailRest as any);
router.get("/places/reverse", reverseGeocodeRest as any);
router.get("/places/nearby", getNearbyPlacesRest as any);
router.get("/places/search", searchPlacesRest as any);
router.post("/request", createLocationRequestRest as any);
router.post("/request/:requestId/respond", respondLocationRequestRest as any);

export default router;
