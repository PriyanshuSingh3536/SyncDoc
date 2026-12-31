import { Router } from "express";
import {
  createASTDocument,
  getASTDocument,
  getDocumentAccessRole,
  getAllASTDocuments,
  getSharedASTDocuments,
  inviteDocumentCollaborator,
  removeDocumentCollaborator,
  updateASTDocument,
  updateASTDocumentTitle,
  deleteASTDocument,
  createDocumentInvitation,
  acceptDocumentInvitation,
  revokeDocumentInvitation,
} from "./services/ast-document.service.js";
import {
  createASTDocumentSchema,
  updateASTDocumentSchema,
  updateASTDocumentTitleSchema,
} from "./ast.validation.js";
import { requireAuth } from "../auth/middleware/auth.middleware.js";

const router = Router();

router.use(requireAuth);

// Get documents owned by the logged-in user.
router.get("/", async (req, res) => {
  try {
    const documents = await getAllASTDocuments(req.user!.userId);
    res.status(200).json({ success: true, data: documents });
  } catch {
    res.status(500).json({
      success: false,
      message: "Failed to fetch documents",
    });
  }
});

// Get documents shared with the logged-in user.
router.get("/shared", async (req, res) => {
  try {
    const documents = await getSharedASTDocuments(req.user!.userId);
    res.status(200).json({ success: true, data: documents });
  } catch {
    res.status(500).json({
      success: false,
      message: "Failed to fetch shared documents",
    });
  }
});

// Create a document.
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
    const document = await createASTDocument(
      validation.data,
      req.user!.userId
    );

    res.status(201).json({ success: true, data: document });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Failed to create document";

    res.status(message === "Document already exists" ? 409 : 400)
      .json({ success: false, message });
  }
});


// Accept an invitation using its token.
router.post("/invitations/accept", async (req, res) => {
  try {
    const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    if (!token) {
      res.status(400).json({ success: false, message: "Invitation token is required" });
      return;
    }

    const result = await acceptDocumentInvitation(token, req.user!.userId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to accept invitation";
    res.status(400).json({ success: false, message });
  }
});

// Generate a secure invitation link.
router.post("/:documentId/invitations", async (req, res) => {
  const role = req.body?.role;

  if (!["editor", "viewer"].includes(role)) {
    res.status(400).json({ success: false, message: "Role must be editor or viewer" });
    return;
  }

  try {
    const invitation = await createDocumentInvitation(
      req.params.documentId,
      req.user!.userId,
      role
    );
    res.status(201).json({ success: true, data: invitation });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to create invitation";
    res.status(message.includes("access denied") ? 404 : 400)
      .json({ success: false, message });
  }
});

// Revoke an invitation.
router.delete("/:documentId/invitations/:token", async (req, res) => {
  try {
    const result = await revokeDocumentInvitation(
      req.params.documentId,
      req.user!.userId,
      req.params.token
    );
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to revoke invitation";
    res.status(message.includes("access denied") ? 404 : 400)
      .json({ success: false, message });
  }
});
// Invite or update a collaborator. Only the owner can invite.
router.post("/:documentId/share", async (req, res) => {
  const email = typeof req.body?.email === "string"
    ? req.body.email.trim().toLowerCase()
    : "";

  const role = req.body?.role;

  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !["editor", "viewer"].includes(role)
  ) {
    res.status(400).json({
      success: false,
      message: "A valid email and role (editor or viewer) are required",
    });
    return;
  }

  try {
    const document = await inviteDocumentCollaborator(
      req.params.documentId,
      req.user!.userId,
      email,
      role
    );

    res.status(200).json({
      success: true,
      message: "Collaborator added successfully",
      data: document,
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Failed to invite collaborator";

    const status = message === "Document not found or access denied"
      ? 404
      : message === "User must create an account before receiving an invitation"
        ? 404
        : 400;

    res.status(status).json({ success: false, message });
  }
});

// Remove a collaborator. Only the owner can remove collaborators.
router.delete("/:documentId/share/:collaboratorUserId", async (req, res) => {
  try {
    const result = await removeDocumentCollaborator(
      req.params.documentId,
      req.user!.userId,
      req.params.collaboratorUserId
    );

    res.status(200).json(result);
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Failed to remove collaborator";

    const status = message === "Document not found or access denied"
      ? 404
      : message === "Collaborator not found"
        ? 404
        : 400;

    res.status(status).json({ success: false, message });
  }
});

// Get a document accessible to the owner or an invited collaborator.
router.get("/:documentId", async (req, res) => {
  try {
    const document = await getASTDocument(
      req.params.documentId,
      req.user!.userId
    );

    const accessRole = await getDocumentAccessRole(
      req.params.documentId,
      req.user!.userId
    );

    const responseDocument = document.toObject();

    if (accessRole !== "owner") {
      responseDocument.invitations = [];
    }

    res.status(200).json({
      success: true,
      data: { ...responseDocument, accessRole },
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Failed to fetch document";

    res.status(404).json({ success: false, message });
  }
});

// Update title.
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
      validation.data.title,
      req.user!.userId
    );

    const accessRole = await getDocumentAccessRole(
      req.params.documentId,
      req.user!.userId
    );

    const responseDocument = document.toObject();

    if (accessRole !== "owner") {
      responseDocument.invitations = [];
    }

    res.status(200).json({
      success: true,
      data: { ...responseDocument, accessRole },
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Failed to update document title";

    const status = message.includes("permission") ? 403 : 404;
    res.status(status).json({ success: false, message });
  }
});

// Update document content.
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
      validation.data,
      req.user!.userId
    );

    const accessRole = await getDocumentAccessRole(
      req.params.documentId,
      req.user!.userId
    );

    const responseDocument = document.toObject();

    if (accessRole !== "owner") {
      responseDocument.invitations = [];
    }

    res.status(200).json({
      success: true,
      data: { ...responseDocument, accessRole },
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Failed to update document";

    const status = message.includes("permission") ? 403 : 404;
    res.status(status).json({ success: false, message });
  }
});

// Delete document. Only its owner can delete it.
router.delete("/:documentId", async (req, res) => {
  try {
    const result = await deleteASTDocument(
      req.params.documentId,
      req.user!.userId
    );

    res.status(200).json(result);
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Failed to delete document";

    res.status(404).json({ success: false, message });
  }
});

export default router;
