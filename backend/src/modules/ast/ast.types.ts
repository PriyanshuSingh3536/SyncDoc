export type ASTNodeType =
  | "heading"
  | "paragraph"
  | "code"
  | "list"
  | "listItem"
  | "quote"
  | "image"
  | "horizontalRule"
  | "table"
  | "tableRow"
  | "tableCell"
  | "taskList"
  | "taskItem";

export interface ASTMark {
  type:
    | "bold"
    | "italic"
    | "underline"
    | "strike"
    | "textStyle"
    | "highlight"
    | "link";
  attrs?: {
    color?: string;
    backgroundColor?: string;
    fontFamily?: string;
    fontSize?: string;
    lineHeight?: string;
    href?: string;
    target?: string;
    rel?: string;
  };
}

export interface ASTTextSegment {
  text: string;
  marks?: ASTMark[];
}

export interface BaseASTNode {
  id: string;
  type: ASTNodeType;
  alignment?: "left" | "center" | "right" | "justify";
  paragraphStyle?: "normal" | "title" | "subtitle";
  indent?: number;
  lineHeight?: string;
  children?: ASTNode[];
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

export interface ImageNode extends BaseASTNode {
  type: "image";
  src: string;
  alt?: string;
  title?: string;
  width?: string;
}

export interface HorizontalRuleNode extends BaseASTNode {
  type: "horizontalRule";
}

export interface TableNode extends BaseASTNode {
  type: "table";
  children: TableRowNode[];
}

export interface TableRowNode extends BaseASTNode {
  type: "tableRow";
  children: TableCellNode[];
}

export interface TableCellNode extends BaseASTNode {
  type: "tableCell";
  header?: boolean;
  colspan?: number;
  rowspan?: number;
}

export interface TaskListNode extends BaseASTNode {
  type: "taskList";
  children: TaskItemNode[];
}

export interface TaskItemNode extends BaseASTNode {
  type: "taskItem";
  checked: boolean;
  children: ASTNode[];
}

export type ASTNode =
  | HeadingNode
  | ParagraphNode
  | CodeNode
  | ListNode
  | ListItemNode
  | QuoteNode
  | ImageNode
  | TableNode
  | HorizontalRuleNode
  | TableRowNode
  | TableCellNode
  | TaskListNode
  | TaskItemNode;

export interface ASTDocument {
  documentId: string;
  title: string;
  nodes: ASTNode[];
}
