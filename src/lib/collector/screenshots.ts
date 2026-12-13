// Agent screenshots need a browser engine, which the serverless functions do not have.
// A long-running worker that has one (scripts/collector.ts, with Playwright installed)
// registers a page capturer at start-up; without it, screenshot jobs are left for such
// a worker and never claimed by a scheduled tick.

export type CaptureOptions = {
  userAgent: string;
  timeoutMs: number;
  /** Called for every request the page makes (frames, images, scripts): false aborts it. */
  allowRequest: (url: string) => Promise<boolean>;
};

/** Returns a JPEG or PNG of the page (viewport width 1280, at most a few thousand pixels high). */
export type PageCapturer = (url: string, opts: CaptureOptions) => Promise<Buffer>;

let capturer: PageCapturer | null = null;

export function registerPageCapturer(c: PageCapturer | null): void {
  capturer = c;
}

export function pageCapturer(): PageCapturer | null {
  return capturer;
}
