import { OAuth2Client } from "google-auth-library";
import crypto from "crypto";

const DEFAULT_GOOGLE_CLIENT_ID = "135176717661-ugfua55saob2pfm6er1f8o9bunubhdsp.apps.googleusercontent.com";
const KNOWN_ANDROID_CLIENT_IDS = [
  "135176717661-acaf547doncagl7uhdc8vhk6jr2q060i.apps.googleusercontent.com",
  "135176717661-vrcs0vkjuitefe8a4ug8g3fn1ugrrcj5.apps.googleusercontent.com",
];

export interface GoogleVerifiedIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string | undefined;
  givenName?: string | undefined;
  familyName?: string | undefined;
  picture?: string | undefined;
  locale?: string | undefined;
}

export class GoogleAuthService {
  public getClientId(): string {
    const raw = (process.env.GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_CLIENT_ID)
      .split(",")[0]
      ?.trim()
      .replace(/^["']|["']$/g, "");
    return raw || DEFAULT_GOOGLE_CLIENT_ID;
  }

  public getAllowedAudiences(): string[] {
    const envIds = (process.env.GOOGLE_CLIENT_ID || "")
      .split(",")
      .map((s) => s.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
    return Array.from(new Set([...envIds, DEFAULT_GOOGLE_CLIENT_ID, ...KNOWN_ANDROID_CLIENT_IDS]));
  }

  public getClientSecret(): string {
    return process.env.GOOGLE_CLIENT_SECRET || "";
  }

  public getRedirectUri(customUri?: string): string {
    if (customUri) return customUri;
    if (process.env.GOOGLE_REDIRECT_URI) return process.env.GOOGLE_REDIRECT_URI;
    const port = process.env.PORT || "4000";
    return `http://localhost:${port}/api/auth/google/callback`;
  }

  public getClient(redirectUri?: string): OAuth2Client {
    return new OAuth2Client(
      this.getClientId(),
      this.getClientSecret(),
      this.getRedirectUri(redirectUri)
    );
  }

  /**
   * Generates PKCE verifier & challenge pair (S256)
   */
  public generatePkcePair() {
    const codeVerifier = crypto.randomBytes(32).toString("base64url");
    const codeChallenge = crypto
      .createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");

    return { codeVerifier, codeChallenge };
  }

  /**
   * Generates Google OAuth Authorization URL for web redirect
   */
  public generateAuthUrl(state: string, codeChallenge: string, redirectUri?: string): string {
    const client = this.getClient(redirectUri);
    return client.generateAuthUrl({
      access_type: "offline",
      scope: [
        "openid",
        "https://www.googleapis.com/auth/userinfo.email",
        "https://www.googleapis.com/auth/userinfo.profile",
      ],
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256" as any,
      prompt: "select_account",
    });
  }

  /**
   * Exchanges authorization code for tokens and verifies ID token
   */
  public async exchangeCodeForIdentity(
    code: string,
    codeVerifier: string,
    redirectUri?: string
  ): Promise<GoogleVerifiedIdentity> {
    const client = this.getClient(redirectUri);

    const { tokens } = await client.getToken({
      code,
      codeVerifier,
    });

    if (!tokens.id_token) {
      throw new Error("Google OAuth response missing ID token");
    }

    return this.verifyIdToken(tokens.id_token);
  }

  /**
   * Cryptographically verifies Google OIDC ID token signature, issuer, audience, and expiration
   */
  public async verifyIdToken(idToken: string): Promise<GoogleVerifiedIdentity> {
    const cleanToken = idToken.trim();
    const audiences = this.getAllowedAudiences();
    const client = this.getClient();

    let payload: any = null;
    let primaryErr: any = null;

    try {
      const ticket = await client.verifyIdToken({
        idToken: cleanToken,
        audience: audiences,
      });
      payload = ticket.getPayload();
    } catch (err: any) {
      primaryErr = err;
      console.warn("[OAuth] Primary verifyIdToken error, trying tokeninfo fallback:", err?.message || err);
    }

    // Secondary fallback: verify directly against Google's OAuth2 tokeninfo endpoint
    // (protects against transient JWKS cert fetch failures or strict local/proxy quirks on serverless)
    if (!payload) {
      try {
        const res = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(cleanToken)}`
        );
        if (res.ok) {
          const info: any = await res.json();
          if (info && !info.error && info.sub && info.email) {
            const aud = String(info.aud || "");
            const azp = String(info.azp || "");
            const matchesAudience =
              audiences.includes(aud) ||
              audiences.includes(azp) ||
              aud.startsWith("135176717661-");
            if (!matchesAudience) {
              throw new Error(`Invalid token audience: ${aud || "missing"}`);
            }
            const expSec = Number(info.exp || 0);
            if (expSec && Date.now() / 1000 > expSec + 300) {
              throw new Error("Google ID token has expired. Please try signing in again.");
            }
            payload = {
              sub: info.sub,
              email: info.email,
              email_verified: info.email_verified === true || info.email_verified === "true",
              name: info.name,
              given_name: info.given_name,
              family_name: info.family_name,
              picture: info.picture,
              locale: info.locale,
              iss: info.iss || "https://accounts.google.com",
            };
          }
        }
      } catch (fallbackErr: any) {
        if (!primaryErr) primaryErr = fallbackErr;
      }
    }

    if (!payload) {
      throw primaryErr || new Error("Invalid Google ID token payload");
    }

    // Verify mandatory claims
    if (!payload.sub) {
      throw new Error("Google ID token missing subject (sub) identifier");
    }

    if (!payload.email) {
      throw new Error("Google ID token missing email address");
    }

    // Issuer validation
    const validIssuers = ["accounts.google.com", "https://accounts.google.com"];
    if (!payload.iss || !validIssuers.includes(payload.iss)) {
      throw new Error(`Invalid ID token issuer: ${payload.iss}`);
    }

    return {
      sub: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: !!payload.email_verified,
      name: payload.name,
      givenName: payload.given_name,
      familyName: payload.family_name,
      picture: payload.picture,
      locale: payload.locale,
    };
  }
}

export const googleAuthService = new GoogleAuthService();
