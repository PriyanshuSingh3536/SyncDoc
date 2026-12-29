
import { ASTDocumentModel } from "../ast.schema.js";
import type { ASTDocument } from "../ast.types.js";

export const createASTDocument = async (
  document: ASTDocument
) => {
  const existingDocument = await ASTDocumentModel.findOne({
    documentId: document.documentId,
  });

  if (existingDocument) {
    throw new Error("Document already exists");
  }

  const newDocument = new ASTDocumentModel(document);

  return await newDocument.save();
};

export const getASTDocument = async (
  documentId: string
) => {
  const document = await ASTDocumentModel.findOne({
    documentId,
  });

  if (!document) {
    throw new Error("Document not found");
  }

  return document;
};

export const updateASTDocumentTitle = async (
  documentId: string,
  title: string
) => {
  const document = await ASTDocumentModel.findOne({
    documentId,
  });

  if (!document) {
    throw new Error("Document not found");
  }

  document.title = title;

  return await document.save();
};

export const updateASTDocument = async (
  documentId: string,
  updates: Pick<ASTDocument, "title" | "nodes">
) => {
  const document = await ASTDocumentModel.findOne({
    documentId,
  });

  if (!document) {
    throw new Error("Document not found");
  }

  document.title = updates.title;
  document.nodes = updates.nodes;

  return await document.save();
};

export const deleteASTDocument = async (
  documentId: string
) => {
  const document = await ASTDocumentModel.findOneAndDelete({
    documentId,
  });

  if (!document) {
    throw new Error("Document not found");
  }

  return {
    success: true,
    message: "Document deleted successfully",
  };
};

// Fetch all documents, newest updated first.
export const getAllASTDocuments = async () => {
  return await ASTDocumentModel.find({})
    .sort({ updatedAt: -1 })
    .lean();
};
