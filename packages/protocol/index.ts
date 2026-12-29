export type Style = {
  font?: string;
  size?: number;
  color?: string;
  accent?: string;
  gradient?: string;
  stroke?: number;
  shadow?: number;
  x?: number;
  y?: number;
  motion?: string;
  duration?: number;
  easing?: string;
};
export type Word = {
  id: string;
  text: string;
  original: string;
  start: number;
  end: number;
  style: Style;
  review?: boolean;
  join?: boolean;
};
export type Phrase = { id: string; words: Word[]; style: Style };
export type Doc = {
  version: 1;
  sequence: string;
  revision: number;
  language: string;
  style: Style;
  phrases: Phrase[];
  media: string[];
};
export type Video = { width: number; height: number; num: number; den: number };
export type Source = {
  path: string;
  at: number;
  offset?: number;
  duration?: number;
  speed?: number;
};
export type Sequence = {
  id: string;
  name: string;
  video: Video;
  tracks: string[];
  videos: number;
  duration: number;
  playhead: number;
  selection: string;
  range: number[];
};
export type Pack = {
  id: string;
  size: number;
  langs: string[];
  installed: boolean;
};
export type Request = { version: 1; sequence: string } & (
  | { op: "hello" | "load" }
  | { op: "save"; doc: Doc; expected: number }
  | { op: "preset"; name: string; style: Style }
  | { op: "transcribe"; sources: Source[]; language: string }
  | { op: "preview"; doc: Doc; video: Video; time: number }
  | { op: "export"; doc: Doc; format: string; video: Video }
);
export type Invoke = (method: string, p?: any) => Promise<any>;
export function rate(ticks: string) {
  const n = 254016000000,
    d = Number(ticks);
  if (!Number.isSafeInteger(d) || d <= 0)
    throw Error("Invalid sequence timebase");
  function gcd(a: number, b: number): number {
    return b ? gcd(b, a % b) : a;
  }
  const g = gcd(n, d);
  return { num: n / g, den: d / g };
}
