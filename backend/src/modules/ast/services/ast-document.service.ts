import { randomBytes } from "node:crypto";
import { ASTDocumentModel } from "../ast.schema.js";
import type { ASTDocument } from "../ast.types.js";
import User from "../../auth/models/user.model.js";

const findAccessibleDocument = async (documentId: string, userId: string) => {
  const document = await ASTDocumentModel.findOne({
    documentId,
    $or: [
      { ownerId: userId },
      { "collaborators.userId": userId },
    ],
  });

  if (!document) throw new Error("Document not found or access denied");
  return document;
};

const requireEditAccess = async (documentId: string, userId: string) => {
  const document = await findAccessibleDocument(documentId, userId);
  const isOwner = document.ownerId === userId;
  const collaborator = document.collaborators.find(
    (item) => item.userId === userId
  );

  if (!isOwner && collaborator?.role !== "editor") {
    throw new Error("You do not have permission to edit this document");
  }

  return document;
};

export const createASTDocument = async (
  document: ASTDocument,
  ownerId: string
) => {
  const existingDocument = await ASTDocumentModel.findOne({
    documentId: document.documentId,
  });

  if (existingDocument) throw new Error("Document already exists");

  const newDocument = new ASTDocumentModel({
    ...document,
    ownerId,
    collaborators: [],
  });

  return await newDocument.save();
};

export const getASTDocument = async (
  documentId: string,
  userId: string
) => {
  return await findAccessibleDocument(documentId, userId);
};

export const getDocumentAccessRole = async (
  documentId: string,
  userId: string
): Promise<"owner" | "editor" | "viewer" | null> => {
  const document = await ASTDocumentModel.findOne({ documentId });

  if (!document) return null;
  if (document.ownerId === userId) return "owner";

  const collaborator = document.collaborators.find(
    (item) => item.userId === userId
  );

  return collaborator?.role ?? null;
};

export const updateASTDocumentTitle = async (
  documentId: string,
  title: string,
  userId: string
) => {
  const document = await requireEditAccess(documentId, userId);
  document.title = title;
  return await document.save();
};

export const updateASTDocument = async (
  documentId: string,
  updates: Pick<ASTDocument, "title" | "nodes">,
  userId: string
) => {
  const document = await requireEditAccess(documentId, userId);
  document.title = updates.title;
  document.nodes = updates.nodes as typeof document.nodes;
  return await document.save();
};

export const deleteASTDocument = async (
  documentId: string,
  ownerId: string
) => {
  const document = await ASTDocumentModel.findOneAndDelete({
    documentId,
    ownerId,
  });

  if (!document) throw new Error("Document not found");

  return {
    success: true,
    message: "Document deleted successfully",
  };
};

export const getAllASTDocuments = async (ownerId: string) => {
  return await ASTDocumentModel.find({ ownerId })
    .sort({ updatedAt: -1 })
    .lean();
};

export const getSharedASTDocuments = async (userId: string) => {
  return await ASTDocumentModel.find({
    "collaborators.userId": userId,
  })
    .select("-invitations")
    .sort({ updatedAt: -1 })
    .lean();
};

export const inviteDocumentCollaborator = async (
  documentId: string,
  ownerId: string,
  email: string,
  role: "editor" | "viewer"
) => {
  const document = await ASTDocumentModel.findOne({
    documentId,
    ownerId,
  });

  if (!document) throw new Error("Document not found or access denied");

  const normalizedEmail = email.trim().toLowerCase();

  if (!normalizedEmail) throw new Error("Email is required");

  const invitedUser = await User.findOne({ email: normalizedEmail });

  if (!invitedUser) {
    throw new Error("User must create an account before receiving an invitation");
  }

  const invitedUserId = invitedUser._id.toString();

  if (invitedUserId === ownerId) {
    throw new Error("You cannot invite yourself");
  }

  const existingCollaborator = document.collaborators.find(
    (item) => item.userId === invitedUserId
  );

  if (existingCollaborator) {
    existingCollaborator.role = role;
    existingCollaborator.email = normalizedEmail;
  } else {
    document.collaborators.push({
      userId: invitedUserId,
      email: normalizedEmail,
      role,
      invitedAt: new Date(),
    });
  }

  await document.save();

  return document;
};

export const removeDocumentCollaborator = async (
  documentId: string,
  ownerId: string,
  collaboratorUserId: string
) => {
  const document = await ASTDocumentModel.findOne({
    documentId,
    ownerId,
  });

  if (!document) throw new Error("Document not found or access denied");

  const existingCount = document.collaborators.length;

  document.collaborators = document.collaborators.filter(
    (item) => item.userId !== collaboratorUserId
  );

  if (document.collaborators.length === existingCount) {
    throw new Error("Collaborator not found");
  }

  await document.save();

  return {
    success: true,
    message: "Collaborator removed successfully",
  };
};

// Generate a secure invitation link for a document.
export const createDocumentInvitation = async (
  documentId: string,
  ownerId: string,
  role: "editor" | "viewer"
) => {
  const document = await ASTDocumentModel.findOne({ documentId, ownerId });

  if (!document) throw new Error("Document not found or access denied");

  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  document.invitations.push({
    token,
    role,
    createdBy: ownerId,
    createdAt: new Date(),
    expiresAt,
  });

  await document.save();

  return {
    documentId,
    title: document.title,
    token,
    role,
    expiresAt,
  };
};

// Accept an invitation using its secure token.
export const acceptDocumentInvitation = async (
  token: string,
  userId: string
) => {
  const document = await ASTDocumentModel.findOne({
    "invitations.token": token,
  });

  if (!document) throw new Error("Invalid invitation");

  const invitation = document.invitations.find(
    (item) => item.token === token
  );

  if (!invitation || invitation.expiresAt.getTime() <= Date.now()) {
    throw new Error("Invitation has expired or is invalid");
  }

  if (document.ownerId === userId) {
    throw new Error("Document owner cannot accept their own invitation");
  }

  const user = await User.findById(userId);
  if (!user) throw new Error("User account not found");

  const existing = document.collaborators.find(
    (item) => item.userId === userId
  );

  if (existing) {
    existing.role = invitation.role;
    existing.email = user.email;
  } else {
    document.collaborators.push({
      userId,
      email: user.email,
      role: invitation.role,
      invitedAt: new Date(),
    });
  }

  await document.save();

  return {
    documentId: document.documentId,
    title: document.title,
    role: invitation.role,
  };
};

// Revoke an invitation created by the document owner.
export const revokeDocumentInvitation = async (
  documentId: string,
  ownerId: string,
  token: string
) => {
  const document = await ASTDocumentModel.findOne({ documentId, ownerId });

  if (!document) throw new Error("Document not found or access denied");

  const existingCount = document.invitations.length;

  document.invitations = document.invitations.filter(
    (item) => item.token !== token
  );

  if (document.invitations.length === existingCount) {
    throw new Error("Invitation not found");
  }

  await document.save();

  return { success: true, message: "Invitation revoked successfully" };
};
