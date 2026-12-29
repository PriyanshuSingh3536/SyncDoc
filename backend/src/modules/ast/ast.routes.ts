import { Router } from "express";
import {
  createASTDocument,
  getASTDocument,
  getAllASTDocuments,
  updateASTDocument,
  updateASTDocumentTitle,
  deleteASTDocument,
} from "./services/ast-document.service.js";
import {
  createASTDocumentSchema,
  updateASTDocumentSchema,
  updateASTDocumentTitleSchema,
} from "./ast.validation.js";

const router = Router();

// Get all documents, newest updated first.
router.get("/", async (_req, res) => {
  try {
    const documents = await getAllASTDocuments();

    res.status(200).json({
      success: true,
      data: documents,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch documents";

    res.status(500).json({
      success: false,
      message,
    });
  }
});

// Create a new document.
router.post("/", async (req, res) => {
  const validation = createASTDocumentSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Invalid document data",
      errors: validation.error.issues,
    });
    return;
  }

  try {
    const document = await createASTDocument(validation.data);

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

// Update only the document title.
// Collaborative document content is managed by Yjs.
router.patch("/:documentId/title", async (req, res) => {
  const validation = updateASTDocumentTitleSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Invalid document title",
      errors: validation.error.issues,
    });
    return;
  }

  try {
    const document = await updateASTDocumentTitle(
      req.params.documentId,
      validation.data.title
    );

    res.status(200).json({
      success: true,
      data: document,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update document title";

    const status = message === "Document not found" ? 404 : 400;

    res.status(status).json({
      success: false,
      message,
    });
  }
});

// Update a document.
router.put("/:documentId", async (req, res) => {
  const validation = updateASTDocumentSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Invalid document update data",
      errors: validation.error.issues,
    });
    return;
  }

  try {
    const document = await updateASTDocument(
      req.params.documentId,
      validation.data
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
