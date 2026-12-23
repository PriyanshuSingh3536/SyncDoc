
export type ASTNodeType =
  | "heading"
  | "paragraph"
  | "code"
  | "list"
  | "listItem"
  | "quote";

export interface BaseASTNode {
  id: string;
  type: ASTNodeType;
  children?: ASTNode[];
}

export interface HeadingNode extends BaseASTNode {
  type: "heading";
  text: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
}

export interface ParagraphNode extends BaseASTNode {
  type: "paragraph";
  text: string;
}

export interface CodeNode extends BaseASTNode {
  type: "code";
  text: string;
  language: string;
}

export interface ListNode extends BaseASTNode {
  type: "list";
  ordered: boolean;
  children: ListItemNode[];
}

export interface ListItemNode extends BaseASTNode {
  type: "listItem";
  text: string;
}

export interface QuoteNode extends BaseASTNode {
  type: "quote";
  text: string;
}

export type ASTNode =
  | HeadingNode
  | ParagraphNode
  | CodeNode
  | ListNode
  | ListItemNode
  | QuoteNode;

export interface ASTDocument {
  documentId: string;
  title: string;
  nodes: ASTNode[];
}
