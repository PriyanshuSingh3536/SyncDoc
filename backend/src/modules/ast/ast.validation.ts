import { z } from "zod";

const baseNode = {
  id: z.string().trim().min(1, "Node ID is required"),
};

const headingSchema = z.object({
  ...baseNode,
  type: z.literal("heading"),
  text: z.string(),
  level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]),
}).strict();

const paragraphSchema = z.object({
  ...baseNode,
  type: z.literal("paragraph"),
  text: z.string(),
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


