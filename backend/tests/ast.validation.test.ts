import { describe, expect, it } from "vitest";
import {
  createASTDocumentSchema,
  updateASTDocumentSchema,
} from "../src/modules/ast/ast.validation.js";

describe("AST request validation", () => {
  it("should accept a valid document", () => {
    const result = createASTDocumentSchema.safeParse({
      documentId: "doc-001",
      title: "My Document",
      nodes: [
        {
          id: "heading-1",
          type: "heading",
          text: "Introduction",
          level: 1,
        },
        {
          id: "paragraph-1",
          type: "paragraph",
          text: "Document content",
        },
      ],
    });

    expect(result.success).toBe(true);
  });

  it("should reject a missing document ID", () => {
    const result = createASTDocumentSchema.safeParse({
      title: "My Document",
      nodes: [],
    });

    expect(result.success).toBe(false);
  });

  it("should reject an empty title", () => {
    const result = createASTDocumentSchema.safeParse({
      documentId: "doc-002",
      title: "   ",
      nodes: [],
    });

    expect(result.success).toBe(false);
  });

  it("should reject a title longer than 200 characters", () => {
    const result = createASTDocumentSchema.safeParse({
      documentId: "doc-003",
      title: "A".repeat(201),
      nodes: [],
    });

    expect(result.success).toBe(false);
  });

  it("should reject an invalid heading level", () => {
    const result = createASTDocumentSchema.safeParse({
      documentId: "doc-004",
      title: "Invalid Heading",
      nodes: [
        {
          id: "heading-1",
          type: "heading",
          text: "Invalid",
          level: 7,
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it("should reject code nodes without a language", () => {
    const result = createASTDocumentSchema.safeParse({
      documentId: "doc-005",
      title: "Code Document",
      nodes: [
        {
          id: "code-1",
          type: "code",
          text: "console.log('Hello')",
          language: " ",
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it("should reject non-listItem children inside a list", () => {
    const result = createASTDocumentSchema.safeParse({
      documentId: "doc-006",
      title: "List Document",
      nodes: [
        {
          id: "list-1",
          type: "list",
          ordered: true,
          children: [
            {
              id: "paragraph-1",
              type: "paragraph",
              text: "Invalid child",
            },
          ],
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it("should reject unknown fields in an update request", () => {
    const result = updateASTDocumentSchema.safeParse({
      documentId: "doc-007",
      title: "Updated Document",
      nodes: [],
    });

    expect(result.success).toBe(false);
  });
});
