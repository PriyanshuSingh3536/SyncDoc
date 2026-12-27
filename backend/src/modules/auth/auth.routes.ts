
import { Router, type Request, type Response } from "express";
import { authenticateWithGoogle } from "./services/google-auth.service.js";

const router = Router();

router.post(
  "/google",
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { idToken } = req.body as { idToken?: string };

      if (!idToken || typeof idToken !== "string") {
        res.status(400).json({
          success: false,
          message: "Google ID token is required",
        });
        return;
      }

      const result = await authenticateWithGoogle(idToken);

      res.status(200).json({
        success: true,
        message: "Google authentication successful",
        data: result,
      });
    } catch (error) {
      console.error("Google authentication failed:", error);

      res.status(401).json({
        success: false,
        message: "Google authentication failed. Please try again.",
      });
    }
  }
);

export default router;
