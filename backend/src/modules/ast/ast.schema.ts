import mongoose, { Schema } from "mongoose";
import type {
  ASTMark,
  ASTNodeType,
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
  src?: string;
  alt?: string;
  title?: string;
  width?: string;
  header?: boolean;
  colspan?: number;
  rowspan?: number;
  checked?: boolean;
  children?: StoredASTNode[];
}

export interface ASTDocumentRecord {
  documentId: string;
  title: string;
  nodes: StoredASTNode[];
}

const astMarkSchema = new Schema(
  {
    type: {
      type: String,
      enum: [
        "bold",
        "italic",
        "underline",
        "strike",
        "textStyle",
        "highlight",
        "link",
      ],
      required: true,
    },
    attrs: {
      color: { type: String, default: undefined },
      backgroundColor: { type: String, default: undefined },
      fontFamily: { type: String, default: undefined },
      fontSize: { type: String, default: undefined },
      lineHeight: { type: String, default: undefined },
      href: { type: String, default: undefined },
      target: { type: String, default: undefined },
      rel: { type: String, default: undefined },
    },
  },
  {
    _id: false,
    strict: true,
  }
);

const astTextSegmentSchema = new Schema(
  {
    text: { type: String, required: true },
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
      enum: [
        "heading",
        "paragraph",
        "code",
        "list",
        "listItem",
        "quote",
        "image",
        "horizontalRule",
        "table",
        "tableRow",
        "tableCell",
        "taskList",
        "taskItem",
      ],
      required: true,
    },
    text: { type: String, default: undefined },
    level: {
      type: Number,
      min: 1,
      max: 6,
      default: undefined,
    },
    language: { type: String, default: undefined },
    ordered: { type: Boolean, default: undefined },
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
    lineHeight: { type: String, default: undefined },
    marks: {
      type: [astMarkSchema],
      default: undefined,
    },
    segments: {
      type: [astTextSegmentSchema],
      default: undefined,
    },
    src: { type: String, default: undefined },
    alt: { type: String, default: undefined },
    title: { type: String, default: undefined },
    width: { type: String, default: undefined },
    header: { type: Boolean, default: undefined },
    colspan: {
      type: Number,
      min: 1,
      default: undefined,
    },
    rowspan: {
      type: Number,
      min: 1,
      default: undefined,
    },
    checked: { type: Boolean, default: undefined },
  },
  {
    _id: false,
    strict: true,
  }
);

astNodeSchema.add({
  children: {
    type: [astNodeSchema],
    default: undefined,
  },
});

const contentBlockTypes = new Set<ASTNodeType>([
  "heading",
  "paragraph",
  "code",
  "list",
  "quote",
  "image",
  "horizontalRule",
  "table",
  "taskList",
]);

const allowedChildren: Partial<Record<ASTNodeType, ASTNodeType[]>> = {
  list: ["listItem"],
  table: ["tableRow"],
  tableRow: ["tableCell"],
  tableCell: [...contentBlockTypes],
  taskList: ["taskItem"],
  taskItem: [...contentBlockTypes],
};

function validateASTNodes(
  nodes: StoredASTNode[],
  parentType?: ASTNodeType,
  blockIds = new Set<string>()
): void {
  for (const node of nodes) {
    if (!node.id?.trim()) {
      throw new Error("Every AST node must have a valid ID");
    }

    if (blockIds.has(node.id)) {
      throw new Error(`Duplicate AST node ID: ${node.id}`);
    }
    blockIds.add(node.id);

    if (
      node.indent !== undefined &&
      (!Number.isInteger(node.indent) ||
        node.indent < 0 ||
        node.indent > 8)
    ) {
      throw new Error("Invalid node indentation");
    }

    if (parentType) {
      const allowed = allowedChildren[parentType] ?? [];
      if (!allowed.includes(node.type)) {
        throw new Error(
          `${parentType} nodes cannot contain ${node.type} nodes`
        );
      }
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

    if (node.type === "list" && typeof node.ordered !== "boolean") {
      throw new Error("List nodes require an ordered value");
    }

    if (node.type === "image" && !node.src?.trim()) {
      throw new Error("Image nodes require a source");
    }

    if (node.type === "table" && node.children?.some(
      (child) => child.type !== "tableRow"
    )) {
      throw new Error("Table nodes can only contain tableRow nodes");
    }

    if (node.type === "tableRow" && node.children?.some(
      (child) => child.type !== "tableCell"
    )) {
      throw new Error("Table rows can only contain tableCell nodes");
    }

    if (node.type === "taskItem" && typeof node.checked !== "boolean") {
      throw new Error("Task items require a checked value");
    }

    if (
      node.type !== "list" &&
      node.type !== "table" &&
      node.type !== "tableRow" &&
      node.type !== "tableCell" &&
      node.type !== "taskList" &&
      node.type !== "taskItem" &&
      node.children?.length
    ) {
      throw new Error(`${node.type} nodes cannot contain children`);
    }

    if (
      (node.type === "list" ||
        node.type === "table" ||
        node.type === "tableRow" ||
        node.type === "tableCell" ||
        node.type === "taskList" ||
        node.type === "taskItem") &&
      !node.children?.length &&
      (node.type === "table" || node.type === "tableRow")
    ) {
      throw new Error(`${node.type} nodes require child nodes`);
    }

    if (node.children?.length) {
      validateASTNodes(node.children, node.type, blockIds);
    }
  }
}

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

astDocumentSchema.pre("validate", function () {
  validateASTNodes(this.nodes);
});

astDocumentSchema.pre("save", function () {
  validateASTNodes(this.nodes);
});

export const ASTDocumentModel = mongoose.model<ASTDocumentRecord>(
  "ASTDocument",
  astDocumentSchema
);
