import { Router } from "express";
import {
  register,
  login,
  getMe,
  sendOtp,
  verifyOtp,
  resendOtp,
  logout,
  updateProfile,
  blockUser,
  unblockUser,
  getBlockedUsers,
  loginWithoutOtp,
  deleteAccount,
  requestAccountDeletion,
  initiateGoogleAuth,
  handleGoogleCallback,
  verifyNativeGoogleToken,
  setupUsername,
  getUserSessions,
  revokeSession,
  logoutAllSessions,
  linkGoogleAccount,
  unlinkGoogleAccount,
  getTwoStepStatus,
  enableTwoStep,
  changeTwoStepPin,
  disableTwoStep,
  verifyTwoStepLogin,
  requestForgotPin,
  cancelForgotPin,
  setAccountPassword,
  changeAccountPassword,
  checkHasPassword,
  getAppearancePreferences,
  updateAppearancePreferences,
} from "../controllers/auth.controller.js";
import { authenticateToken } from "../middleware/auth.middleware.js";
import { authRateLimiter, otpRateLimiter } from "../middleware/rateLimit.middleware.js";

const router = Router();

// Standard Password & OTP Auth Routes (Protected by Sliding-Window Rate Limiters)
router.post("/register", authRateLimiter, register);
router.post("/login", authRateLimiter, login);
router.post("/login-without-otp", authRateLimiter, loginWithoutOtp);
router.post("/send-otp", otpRateLimiter, sendOtp as any);
router.post("/verify-otp", otpRateLimiter, verifyOtp as any);
router.post("/resend-otp", otpRateLimiter, resendOtp as any);
router.post("/logout", authenticateToken as any, logout as any);
router.get("/me", authenticateToken as any, getMe as any);
router.put("/profile", authenticateToken as any, updateProfile as any);
router.get("/preferences/appearance", authenticateToken as any, getAppearancePreferences as any);
router.put("/preferences/appearance", authenticateToken as any, updateAppearancePreferences as any);

// Google OAuth 2.0 / OpenID Connect Routes
router.get("/google", initiateGoogleAuth as any);
router.post("/google", verifyNativeGoogleToken as any);
router.get("/google/callback", handleGoogleCallback as any);
router.post("/google/verify-token", verifyNativeGoogleToken as any);
router.post("/username/setup", authenticateToken as any, setupUsername as any);

// Multi-Device Session Management Routes
router.get("/sessions", authenticateToken as any, getUserSessions as any);
router.delete("/sessions/:sessionId", authenticateToken as any, revokeSession as any);
router.post("/logout-all", authenticateToken as any, logoutAllSessions as any);

// Account Linking & Unlinking Routes
router.post("/link-google", authenticateToken as any, linkGoogleAccount as any);
router.post("/unlink-google", authenticateToken as any, unlinkGoogleAccount as any);

// Two-Step Verification (2SV / 2FA) Routes
router.get("/two-step/status", authenticateToken as any, getTwoStepStatus as any);
router.post("/two-step/enable", authenticateToken as any, enableTwoStep as any);
router.post("/two-step/change", authenticateToken as any, changeTwoStepPin as any);
router.post("/two-step/disable", authenticateToken as any, disableTwoStep as any);
router.post("/two-step/verify-login", authRateLimiter, verifyTwoStepLogin as any);
router.post("/two-step/forgot-pin", authRateLimiter, requestForgotPin as any);
router.post("/two-step/cancel-reset", authenticateToken as any, cancelForgotPin as any);

// Password Management & Recovery Routes
router.post("/password/set", authRateLimiter, setAccountPassword as any);
router.post("/password/change", authenticateToken as any, changeAccountPassword as any);
router.get("/password/has-password", authenticateToken as any, checkHasPassword as any);

// Account Deletion Routes (Google Play & Privacy Compliance)
router.delete("/account", authenticateToken as any, deleteAccount as any);
router.post("/request-account-deletion", requestAccountDeletion as any);

// Block management
router.post("/block/:targetUserId", authenticateToken as any, blockUser as any);
router.delete("/block/:targetUserId", authenticateToken as any, unblockUser as any);
router.get("/users/:id", authenticateToken as any, (req: any, res: any) => {
  import("../controllers/auth.controller.js")
    .then((m) => m.getUserById(req, res))
    .catch(() => res.status(500).json({ message: "Server error" }));
});
router.get("/blocks", authenticateToken as any, getBlockedUsers as any);

export default router;
