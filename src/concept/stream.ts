// Reading `claude -p --output-format stream-json --include-partial-messages`
// while it runs. The structured output arrives as the StructuredOutput tool's
// input, a JSON object in small `input_json_delta` pieces. Only what the
// handlers below pick out leaves this module: the text of chosen string keys,
// the raw text of chosen finished values, and which key is being written.
// Thinking, other blocks and the CLI's own records are skipped.

export type ScanEvent =
  | { type: "key"; key: string }
  | { type: "text"; key: string; text: string }
  | { type: "text_end"; key: string }
  | { type: "value"; key: string; raw: string };

const ESC: Record<string, string> = {
  '"': '"',
  "\\": "\\",
  "/": "/",
  b: "\b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
};

// Top-level keys of one JSON object fed in pieces. `stream` keys report
// their decoded string as it grows; `capture` keys report the raw text of
// the whole value once it is complete.
export class ObjectScanner {
  private all = "";
  private depth = 0;
  // Inside a string: a top-level key, a streamed value, or anything else.
  private str: "key" | "text" | "skip" | null = null;
  private esc: string | null = null;
  private buf = "";
  private key = "";
  private wantKey = false;
  private capture: number | null = null;
  private high = "";

  constructor(
    private emit: (e: ScanEvent) => void,
    private stream: string[] = [],
    private captureKeys: string[] = [],
  ) {}

  push(chunk: string) {
    const base = this.all.length;
    this.all += chunk;
    let out = "";
    const flush = () => {
      let text = this.high + out;
      out = "";
      this.high = "";
      // A lone high surrogate waits for its pair in the next piece.
      const last = text.charCodeAt(text.length - 1);
      if (last >= 0xd800 && last <= 0xdbff) {
        this.high = text.slice(-1);
        text = text.slice(0, -1);
      }
      if (text) this.emit({ type: "text", key: this.key, text });
    };
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (this.str) {
        if (this.esc !== null) {
          this.esc += c;
          if (this.esc[0] === "u" && this.esc.length < 5) continue;
          const ch =
            this.esc[0] === "u"
              ? String.fromCharCode(parseInt(this.esc.slice(1), 16) || 0xfffd)
              : (ESC[this.esc] ?? this.esc);
          this.esc = null;
          if (this.str === "text") out += ch;
          else if (this.str === "key") this.buf += ch;
          continue;
        }
        if (c === "\\") {
          this.esc = "";
          continue;
        }
        if (c !== '"') {
          if (this.str === "text") out += c;
          else if (this.str === "key") this.buf += c;
          continue;
        }
        const kind = this.str;
        this.str = null;
        if (kind === "key") {
          this.key = this.buf;
          this.buf = "";
          this.emit({ type: "key", key: this.key });
        } else if (kind === "text") {
          flush();
          this.emit({ type: "text_end", key: this.key });
        }
        if (kind !== "key" && this.depth === 1 && this.capture !== null) {
          this.emit({
            type: "value",
            key: this.key,
            raw: this.all.slice(this.capture, base + i + 1),
          });
          this.capture = null;
        }
        continue;
      }
      switch (c) {
        case '"':
          if (this.depth === 1 && this.wantKey) {
            this.str = "key";
            this.buf = "";
            this.wantKey = false;
          } else {
            this.str =
              this.depth === 1 && this.stream.includes(this.key)
                ? "text"
                : "skip";
            if (this.depth === 1 && this.captureKeys.includes(this.key))
              this.capture = base + i;
          }
          break;
        case "{":
        case "[":
          if (this.depth === 1 && this.captureKeys.includes(this.key))
            this.capture = base + i;
          this.depth++;
          if (this.depth === 1) this.wantKey = c === "{";
          break;
        case "}":
        case "]":
          this.depth--;
          if (this.depth === 1 && this.capture !== null) {
            this.emit({
              type: "value",
              key: this.key,
              raw: this.all.slice(this.capture, base + i + 1),
            });
            this.capture = null;
          }
          break;
        case ",":
          if (this.depth === 1) this.wantKey = true;
          break;
      }
    }
    flush();
  }
}

export type LineEvent = ScanEvent | { type: "reset" };

// One stream-json line at a time. A second StructuredOutput block (the CLI
// asks the model again when its first output failed the schema) restarts
// the scan, and `reset` tells listeners to drop what they had.
export class StreamReader {
  private tool: number | null = null;
  private scanner: ObjectScanner | null = null;
  private seen = false;
  result: any = null;

  constructor(
    private emit: (e: LineEvent) => void,
    private stream: string[] = [],
    private capture: string[] = [],
  ) {}

  line(line: string) {
    let o: any;
    try {
      o = JSON.parse(line);
    } catch {
      return;
    }
    if (o?.type === "result") {
      this.result = o;
      return;
    }
    if (o?.type !== "stream_event") return;
    const e = o.event;
    if (
      e?.type === "content_block_start" &&
      e.content_block?.type === "tool_use" &&
      e.content_block.name === "StructuredOutput"
    ) {
      if (this.seen) this.emit({ type: "reset" });
      this.tool = e.index;
      this.seen = false;
      this.scanner = new ObjectScanner(
        (x) => {
          this.seen = true;
          this.emit(x);
        },
        this.stream,
        this.capture,
      );
      return;
    }
    if (
      e?.type === "content_block_delta" &&
      e.index === this.tool &&
      e.delta?.type === "input_json_delta" &&
      typeof e.delta.partial_json === "string"
    )
      this.scanner?.push(e.delta.partial_json);
  }
}
