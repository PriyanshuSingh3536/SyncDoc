
import { describe, it, expect } from "vitest";
import { ASTDocumentModel } from "../src/modules/ast/ast.schema.js";

describe("AST Document Schema", () => {
  it("should accept valid heading and paragraph nodes", async () => {
    const document = new ASTDocumentModel({
      ownerId: "test-user",
      documentId: "doc-001",
      title: "Test Document",
      nodes: [
        {
          id: "block-1",
          type: "heading",
          text: "Introduction",
          level: 1,
        },
        {
          id: "block-2",
          type: "paragraph",
          text: "This is a test paragraph.",
        },
      ],
    });

    await expect(document.validate()).resolves.toBeUndefined();
  });

  it("should accept valid nested list nodes", async () => {
    const document = new ASTDocumentModel({
      ownerId: "test-user",
      documentId: "doc-002",
      title: "List Document",
      nodes: [
        {
          id: "list-1",
          type: "list",
          ordered: true,
          children: [
            {
              id: "item-1",
              type: "listItem",
              text: "First item",
            },
            {
              id: "item-2",
              type: "listItem",
              text: "Second item",
            },
          ],
        },
      ],
    });

    await expect(document.validate()).resolves.toBeUndefined();
  });

  it("should reject duplicate block IDs", async () => {
    const document = new ASTDocumentModel({
      ownerId: "test-user",
      documentId: "doc-003",
      title: "Duplicate ID Test",
      nodes: [
        {
          id: "same-id",
          type: "paragraph",
          text: "First paragraph",
        },
        {
          id: "same-id",
          type: "paragraph",
          text: "Second paragraph",
        },
      ],
    });

    await expect(document.validate()).rejects.toThrow(
      "Duplicate AST node ID"
    );
  });

  it("should reject invalid heading levels", async () => {
    const document = new ASTDocumentModel({
      ownerId: "test-user",
      documentId: "doc-004",
      title: "Invalid Heading",
      nodes: [
        {
          id: "heading-1",
          type: "heading",
          text: "Invalid heading",
          level: 7,
        },
      ],
    });

    await expect(document.validate()).rejects.toThrow();
  });

  it("should reject paragraph nodes without text", async () => {
    const document = new ASTDocumentModel({
      ownerId: "test-user",
      documentId: "doc-005",
      title: "Missing Text",
      nodes: [
        {
          id: "paragraph-1",
          type: "paragraph",
        },
      ],
    });

    await expect(document.validate()).rejects.toThrow(
      "Text is required for paragraph nodes"
    );
  });
  it("should reject duplicate block IDs in the pre-save hook", async () => {
    const document = new ASTDocumentModel({
      ownerId: "test-user",
      documentId: "doc-presave-001",
      title: "Pre-save Duplicate Test",
      nodes: [
        {
          id: "duplicate-id",
          type: "paragraph",
          text: "First paragraph",
        },
        {
          id: "duplicate-id",
          type: "paragraph",
          text: "Second paragraph",
        },
      ],
    });

    await expect(
      document.save({ validateBeforeSave: false })
    ).rejects.toThrow("Duplicate AST node ID");
  });

  it("should reject invalid parent-child relationships in the pre-save hook", async () => {
    const document = new ASTDocumentModel({
      ownerId: "test-user",
      documentId: "doc-presave-002",
      title: "Pre-save Relationship Test",
      nodes: [
        {
          id: "paragraph-1",
          type: "paragraph",
          text: "Parent paragraph",
          children: [
            {
              id: "child-1",
              type: "listItem",
              text: "Invalid child",
            },
          ],
        },
      ],
    });

    await expect(
      document.save({ validateBeforeSave: false })
    ).rejects.toThrow("paragraph nodes cannot contain children");
  });
});
