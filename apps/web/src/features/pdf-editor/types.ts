export interface DocumentSource {
  id: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
}

export type Rotation = 0 | 90 | 180 | 270;

export interface PageRef {
  id: string;
  sourceId: string;
  sourcePageIndex: number;
  rotation: Rotation;
}
