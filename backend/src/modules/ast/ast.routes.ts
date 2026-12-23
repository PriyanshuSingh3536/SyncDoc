
import { Router } from "express";
import {
  createASTDocument,
  getASTDocument,
  updateASTDocument,
  deleteASTDocument,
} from "./services/ast-document.service.js";

const router = Router();

// Create a new document.
router.post("/", async (req, res) => {
  try {
    const document = await createASTDocument(req.body);

    res.status(201).json({
      success: true,
      data: document,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to create document";

    const status = message === "Document already exists" ? 409 : 400;

    res.status(status).json({
      success: false,
      message,
    });
  }
});

// Get a document by ID.
router.get("/:documentId", async (req, res) => {
  try {
    const document = await getASTDocument(req.params.documentId);

    res.status(200).json({
      success: true,
      data: document,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch document";

    const status = message === "Document not found" ? 404 : 500;

    res.status(status).json({
      success: false,
      message,
    });
  }
});

// Update a document.
router.put("/:documentId", async (req, res) => {
  try {
    const document = await updateASTDocument(
      req.params.documentId,
      req.body
    );

    res.status(200).json({
      success: true,
      data: document,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update document";

    const status = message === "Document not found" ? 404 : 400;

    res.status(status).json({
      success: false,
      message,
    });
  }
});

// Delete a document.
router.delete("/:documentId", async (req, res) => {
  try {
    const result = await deleteASTDocument(req.params.documentId);

    res.status(200).json(result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to delete document";

    const status = message === "Document not found" ? 404 : 500;

    res.status(status).json({
      success: false,
      message,
    });
  }
});

export default router;
