import { z } from "zod";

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
]);

const marksSchema = z.array(astMarkSchema);

const segmentsSchema = z.array(
  z.object({
    text: z.string(),
    marks: marksSchema.optional(),
  }).strict()
);

const formattedText = {
  marks: marksSchema.optional(),
  segments: segmentsSchema.optional(),
};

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
  ...formattedText,
}).strict();

const paragraphSchema = z.object({
  ...baseNode,
  type: z.literal("paragraph"),
  text: z.string(),
  ...formattedText,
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
  ...formattedText,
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
  ...formattedText,
}).strict();

export const astNodeSchema = z.discriminatedUnion("type", [
  headingSchema,
  paragraphSchema,
  codeSchema,
  listSchema,
  listItemSchema,
  quoteSchema,
]);

export const createASTDocumentSchema = z.object({
  documentId: z.string().trim().min(1, "Document ID is required"),
  title: z.string().trim().min(1, "Title is required").max(200),
  nodes: z.array(astNodeSchema),
}).strict();

export const updateASTDocumentSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  nodes: z.array(astNodeSchema),
}).strict();
