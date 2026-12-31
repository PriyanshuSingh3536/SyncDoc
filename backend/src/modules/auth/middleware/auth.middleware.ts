import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";

declare global {
  namespace Express {
    interface Request {
      user?: {
        userId: string;
        email?: string;
      };
    }
  }
}

export const requireAuth: RequestHandler = (req, res, next) => {
  const authorization = req.headers.authorization;
  const token = authorization?.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";

  const jwtSecret = process.env.JWT_SECRET;

  if (!token || !jwtSecret || jwtSecret.length < 32) {
    res.status(401).json({
      success: false,
      message: "Authentication required",
    });
    return;
  }

  try {
    const decoded = jwt.verify(token, jwtSecret);

    if (
      typeof decoded === "string" ||
      typeof decoded.userId !== "string" ||
      !/^[a-zA-Z0-9_-]{1,100}$/.test(decoded.userId)
    ) {
      throw new Error("Invalid authentication token");
    }

    req.user = {
      userId: decoded.userId,
      email: typeof decoded.email === "string"
        ? decoded.email
        : undefined,
    };

    next();
  } catch {
    res.status(401).json({
      success: false,
      message: "Invalid or expired authentication token",
    });
  }
};
