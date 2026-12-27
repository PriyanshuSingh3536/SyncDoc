export type ASTNodeType =
  | "heading"
  | "paragraph"
  | "code"
  | "list"
  | "listItem"
  | "quote";

export interface ASTMark {
  type: "bold" | "italic" | "underline" | "strike" | "textStyle" | "highlight";
  attrs?: {
    color?: string;
    backgroundColor?: string;
    fontFamily?: string;
    fontSize?: string;
    lineHeight?: string;
  };
}

export interface ASTTextSegment {
  text: string;
  marks?: ASTMark[];
}

export interface BaseASTNode {
  id: string;
  type: ASTNodeType;
  children?: ASTNode[];
  alignment?: "left" | "center" | "right" | "justify";
  paragraphStyle?: "normal" | "title" | "subtitle";
  indent?: number;
  lineHeight?: string;
}

export interface HeadingNode extends BaseASTNode {
  type: "heading";
  text: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  marks?: ASTMark[];
  segments?: ASTTextSegment[];
}

export interface ParagraphNode extends BaseASTNode {
  type: "paragraph";
  text: string;
  marks?: ASTMark[];
  segments?: ASTTextSegment[];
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
  marks?: ASTMark[];
  segments?: ASTTextSegment[];
}

export interface QuoteNode extends BaseASTNode {
  type: "quote";
  text: string;
  marks?: ASTMark[];
  segments?: ASTTextSegment[];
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
