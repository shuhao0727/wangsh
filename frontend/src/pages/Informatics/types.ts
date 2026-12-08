import type { PublicTypstNoteListItem } from "@services";

export type InformaticsFolderNode = {
  type: "folder";
  name: string;
  key: string;
  children: InformaticsTreeNode[];
};

export type InformaticsNoteNode = {
  type: "note";
  key: string;
  note: PublicTypstNoteListItem;
};

export type InformaticsTreeNode = InformaticsFolderNode | InformaticsNoteNode;

export type NormalizedTocItem = {
  text: string;
  level: 1 | 2 | 3 | 4;
  pageNumber?: number;
};

export type PdfOutlineItem = {
  title: string;
  pageNumber: number;
  level: 1 | 2 | 3 | 4;
};

export type PdfLoadStatus =
  | "idle"
  | "loading"
  | "ready"
  | "uncompiled"
  | "not_found"
  | "error";
