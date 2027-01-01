import { z } from "zod";
import type { ASTNode } from "./ast.types.js";

const baseNode = {
  id: z.string().trim().min(1, "Node ID is required"),
  alignment: z.enum(["left", "center", "right", "justify"]).optional(),
  paragraphStyle: z.enum(["normal", "title", "subtitle"]).optional(),
  indent: z.number().int().min(0).max(8).optional(),
  lineHeight: z.string().optional(),
};

const markAttrsSchema = z.object({
  color: z.string().optional(),
  backgroundColor: z.string().optional(),
  fontFamily: z.string().optional(),
  fontSize: z.string().optional(),
  lineHeight: z.string().optional(),
  href: z.string().optional(),
  target: z.string().optional(),
  rel: z.string().optional(),
}).strict();

const astMarkSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bold") }).strict(),
  z.object({ type: z.literal("italic") }).strict(),
  z.object({ type: z.literal("underline") }).strict(),
  z.object({ type: z.literal("strike") }).strict(),
  z.object({
    type: z.literal("textStyle"),
    attrs: markAttrsSchema.optional(),
  }).strict(),
  z.object({
    type: z.literal("highlight"),
    attrs: markAttrsSchema.optional(),
  }).strict(),
  z.object({
    type: z.literal("link"),
    attrs: markAttrsSchema.extend({
      href: z.string().min(1, "Link URL is required"),
    }).strict(),
  }).strict(),
]);

const marksSchema = z.array(astMarkSchema).optional();

const segmentsSchema = z.array(
  z.object({
    text: z.string(),
    marks: marksSchema,
  }).strict()
).optional();

const childNodesSchema: z.ZodType<ASTNode[]> = z.lazy(() =>
  z.array(astNodeSchema)
);

const headingSchema = z.object({
  ...baseNode,
  type: z.literal("heading"),
  text: z.string(),
  level: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
  ]),
  marks: marksSchema,
  segments: segmentsSchema,
}).strict();

const paragraphSchema = z.object({
  ...baseNode,
  type: z.literal("paragraph"),
  text: z.string(),
  marks: marksSchema,
  segments: segmentsSchema,
}).strict();

const codeSchema = z.object({
  ...baseNode,
  type: z.literal("code"),
  text: z.string(),
  language: z.string().trim().min(1, "Code language is required"),
}).strict();

const listItemSchema = z.object({
  ...baseNode,
  type: z.literal("listItem"),
  text: z.string(),
  marks: marksSchema,
  segments: segmentsSchema,
  children: childNodesSchema.optional(),
}).strict();

const listSchema = z.object({
  ...baseNode,
  type: z.literal("list"),
  ordered: z.boolean(),
  children: z.array(listItemSchema),
}).strict();

const quoteSchema = z.object({
  ...baseNode,
  type: z.literal("quote"),
  text: z.string(),
  marks: marksSchema,
  segments: segmentsSchema,
}).strict();

const imageSchema = z.object({
  ...baseNode,
  type: z.literal("image"),
  src: z.string().trim().min(1, "Image source is required"),
  alt: z.string().optional(),
  title: z.string().optional(),
  width: z.string().optional(),
}).strict();

const horizontalRuleSchema = z.object({
  ...baseNode,
  type: z.literal("horizontalRule"),
}).strict();

const tableCellSchema = z.object({
  ...baseNode,
  type: z.literal("tableCell"),
  header: z.boolean().optional(),
  colspan: z.number().int().min(1).optional(),
  rowspan: z.number().int().min(1).optional(),
  children: childNodesSchema.optional(),
}).strict();

const tableRowSchema = z.object({
  ...baseNode,
  type: z.literal("tableRow"),
  children: z.array(tableCellSchema),
}).strict();

const tableSchema = z.object({
  ...baseNode,
  type: z.literal("table"),
  children: z.array(tableRowSchema),
}).strict();

const taskItemSchema = z.object({
  ...baseNode,
  type: z.literal("taskItem"),
  checked: z.boolean(),
  children: childNodesSchema,
}).strict();

const taskListSchema = z.object({
  ...baseNode,
  type: z.literal("taskList"),
  children: z.array(taskItemSchema),
}).strict();

export const astNodeSchema: z.ZodType<ASTNode> = z.lazy(() =>
  z.discriminatedUnion("type", [
    headingSchema,
    paragraphSchema,
    codeSchema,
    listSchema,
    listItemSchema,
    quoteSchema,
    imageSchema,
    horizontalRuleSchema,
    tableSchema,
    tableRowSchema,
    tableCellSchema,
    taskListSchema,
    taskItemSchema,
  ])
);

export const createASTDocumentSchema = z.object({
  documentId: z.string().trim().min(1, "Document ID is required"),
  title: z.string().trim().min(1, "Title is required").max(200),
  nodes: z.array(astNodeSchema),
}).strict();

export const updateASTDocumentTitleSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
}).strict();

export const updateASTDocumentSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  nodes: z.array(astNodeSchema),
}).strict();
