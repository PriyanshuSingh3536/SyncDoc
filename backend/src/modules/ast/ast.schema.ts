import mongoose, { Schema } from "mongoose";
import type {
  ASTNodeType,
  ASTMark,
  ASTTextSegment,
} from "./ast.types.js";

interface StoredASTNode {
  id: string;
  type: ASTNodeType;
  text?: string;
  level?: number;
  language?: string;
  ordered?: boolean;
  alignment?: "left" | "center" | "right" | "justify";
  paragraphStyle?: "normal" | "title" | "subtitle";
  indent?: number;
  lineHeight?: string;
  marks?: ASTMark[];
  segments?: ASTTextSegment[];
  children?: StoredASTNode[];
}

export interface ASTDocumentRecord {
  documentId: string;
  title: string;
  nodes: StoredASTNode[];
}

const astMarkSchema = new Schema<ASTMark>(
  {
    type: {
      type: String,
      enum: ["bold", "italic", "underline", "strike", "textStyle", "highlight"],
      required: true,
    },
    attrs: {
      color: String,
      backgroundColor: String,
      fontFamily: String,
      fontSize: String,
      lineHeight: String,
    },
  },
  {
    _id: false,
    strict: true,
  }
);

const astTextSegmentSchema = new Schema<ASTTextSegment>(
  {
    text: {
      type: String,
      required: true,
    },
    marks: {
      type: [astMarkSchema],
      default: undefined,
    },
  },
  {
    _id: false,
    strict: true,
  }
);

const astNodeSchema = new Schema<StoredASTNode>(
  {
    id: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ["heading", "paragraph", "code", "list", "listItem", "quote"],
      required: true,
    },
    text: {
      type: String,
      default: undefined,
    },
    level: {
      type: Number,
      min: 1,
      max: 6,
      default: undefined,
    },
    language: {
      type: String,
      default: undefined,
    },
    ordered: {
      type: Boolean,
      default: undefined,
    },
    alignment: {
      type: String,
      enum: ["left", "center", "right", "justify"],
      default: undefined,
    },
    paragraphStyle: {
      type: String,
      enum: ["normal", "title", "subtitle"],
      default: undefined,
    },
    indent: {
      type: Number,
      min: 0,
      max: 8,
      default: undefined,
    },
    lineHeight: {
      type: String,
      default: undefined,
    },
    marks: {
      type: [astMarkSchema],
      default: undefined,
    },
    segments: {
      type: [astTextSegmentSchema],
      default: undefined,
    },
  },
  {
    _id: false,
    strict: true,
  }
);

// Recursive child-node schema.
astNodeSchema.add({
  children: {
    type: [astNodeSchema],
    default: undefined,
  },
});

const astDocumentSchema = new Schema<ASTDocumentRecord>(
  {
    documentId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    nodes: {
      type: [astNodeSchema],
      required: true,
      default: [],
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Validate AST structure recursively before saving.
astDocumentSchema.pre("validate", function () {
  const blockIds = new Set<string>();

  const validateNodes = (
    nodes: StoredASTNode[],
    parentType?: ASTNodeType
  ): void => {
    for (const node of nodes) {
      if (!node.id || !node.id.trim()) {
        throw new Error("Every AST node must have a valid ID");
      }

      if (blockIds.has(node.id)) {
        throw new Error(`Duplicate AST node ID: ${node.id}`);
      }

      blockIds.add(node.id);

      if (parentType && parentType !== "list") {
        throw new Error("Only list nodes can contain child nodes");
      }

      if (node.indent !== undefined &&
        (!Number.isInteger(node.indent) || node.indent < 0 || node.indent > 8)) {
        throw new Error("Invalid node indentation");
      }

      if (node.type === "heading") {
        if (
          node.text === undefined ||
          !Number.isInteger(node.level) ||
          node.level! < 1 ||
          node.level! > 6
        ) {
          throw new Error("Invalid heading node");
        }
      }

      if (
        node.type === "paragraph" ||
        node.type === "quote" ||
        node.type === "listItem"
      ) {
        if (node.text === undefined) {
          throw new Error(`Text is required for ${node.type} nodes`);
        }
      }

      if (node.type === "code") {
        if (node.text === undefined || !node.language?.trim()) {
          throw new Error("Code nodes require text and a language");
        }
      }

      if (node.type === "list") {
        if (typeof node.ordered !== "boolean") {
          throw new Error("List nodes require an ordered value");
        }

        if (node.children?.some((child) => child.type !== "listItem")) {
          throw new Error("List nodes can only contain listItem nodes");
        }
      } else if (node.children?.length) {
        throw new Error(`${node.type} nodes cannot contain children`);
      }

      if (node.children) {
        validateNodes(node.children, node.type);
      }
    }
  };

  validateNodes(this.nodes);
});

// Recursively verify block IDs and parent-child relationships before saving.
astDocumentSchema.pre("save", function () {
  const blockIds = new Set<string>();

  const traceBlockRelationships = (
    nodes: StoredASTNode[],
    parentType?: ASTNodeType
  ): void => {
    for (const node of nodes) {
      if (!node.id?.trim()) {
        throw new Error("Every AST node must have a valid ID");
      }

      if (blockIds.has(node.id)) {
        throw new Error(`Duplicate AST node ID: ${node.id}`);
      }

      blockIds.add(node.id);

      if (node.children?.length) {
        if (node.type !== "list") {
          throw new Error(`${node.type} nodes cannot contain children`);
        }

        if (node.children.some((child) => child.type !== "listItem")) {
          throw new Error("List nodes can only contain listItem nodes");
        }

        traceBlockRelationships(node.children, node.type);
      }

      if (parentType && parentType !== "list") {
        throw new Error("Only list nodes can contain child nodes");
      }
    }
  };

  traceBlockRelationships(this.nodes);
});

export const ASTDocumentModel = mongoose.model<ASTDocumentRecord>(
  "ASTDocument",
  astDocumentSchema
);
