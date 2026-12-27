import { OAuth2Client } from "google-auth-library";
import jwt, { type SignOptions } from "jsonwebtoken";
import User from "../models/user.model.js";

interface GoogleUserResult {
  token: string;
  user: {
    id: string;
    name: string;
    email: string;
    profilePicture: string;
    authProvider: string;
  };
}

export const authenticateWithGoogle = async (
  idToken: string
): Promise<GoogleUserResult> => {
  if (!idToken || typeof idToken !== "string") {
    throw new Error("Google ID token is required");
  }

  const googleClientId = process.env.GOOGLE_CLIENT_ID;

  if (!googleClientId) {
    throw new Error("GOOGLE_CLIENT_ID is not configured");
  }

  const googleClient = new OAuth2Client(googleClientId);

  // 1. Verify the token with Google.
  const ticket = await googleClient.verifyIdToken({
    idToken,
    audience: googleClientId,
  });

  const payload = ticket.getPayload();

  if (
    !payload ||
    !payload.sub ||
    !payload.email ||
    payload.email_verified !== true
  ) {
    throw new Error("Google account verification failed");
  }

  // 2. Find an existing Google account.
  let user = await User.findOne({ googleId: payload.sub });

  // 3. Prevent automatic linking to an existing email/password account.
  if (!user) {
    const existingEmail = await User.findOne({
      email: payload.email.toLowerCase(),
    });

    if (existingEmail) {
      throw new Error(
        "An account with this email already exists. Please use email login."
      );
    }

    // 4. Create a new SyncDoc user.
    user = await User.create({
      name: payload.name || payload.email.split("@")[0],
      email: payload.email.toLowerCase(),
      googleId: payload.sub,
      profilePicture: payload.picture || "",
      authProvider: "google",
    });
  }

  // 5. Generate a SyncDoc authentication token.
  const jwtSecret = process.env.JWT_SECRET;

  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters");
  }

  const expiresIn =
    (process.env.JWT_EXPIRES_IN || "1d") as SignOptions["expiresIn"];

  const token = jwt.sign(
    {
      userId: user._id.toString(),
      email: user.email,
    },
    jwtSecret,
    {
      expiresIn,
    }
  );

  return {
    token,
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      profilePicture: user.profilePicture || "",
      authProvider: user.authProvider,
    },
  };
};
