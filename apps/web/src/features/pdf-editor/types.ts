export interface DocumentSource {
  id: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
}

export interface PageRef {
  id: string;
  sourceId: string;
  sourcePageIndex: number;
}
