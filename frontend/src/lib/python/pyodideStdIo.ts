export type PyodideStdIoRuntime = {
  setStdout?: (opts: { write: (s: unknown) => number }) => void;
  setStderr?: (opts: { write: (s: unknown) => number }) => void;
  runPythonAsync?: (code: string) => Promise<unknown>;
};

export type PyodideStdIoInstaller = {
  flush: () => Promise<void>;
};

export function installPyodideStdIo(params: {
  pyodide: PyodideStdIoRuntime | null;
  onStdout: (s: string) => void;
  onStderr: (s: string) => void;
}): PyodideStdIoInstaller {
  const { pyodide, onStdout, onStderr } = params;
  const decoder = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8") : null;

  const normalize = (v: unknown): { text: string; len: number } => {
    if (typeof v === "string") return { text: v, len: v.length };
    try {
      if (v instanceof Uint8Array) {
        const text = decoder
          ? decoder.decode(v)
          : Array.from(v)
              .map((b) => String.fromCharCode(b))
              .join("");
        return { text, len: v.byteLength };
      }
    } catch {
      // ignore decode error
    }
    try {
      if (v instanceof ArrayBuffer) {
        const u8 = new Uint8Array(v);
        const text = decoder
          ? decoder.decode(u8)
          : Array.from(u8)
              .map((b) => String.fromCharCode(b))
              .join("");
        return { text, len: u8.byteLength };
      }
    } catch {
      // ignore decode error
    }
    try {
      if (
        v &&
        typeof v === "object" &&
        "buffer" in v &&
        (v as ArrayBufferView).buffer instanceof ArrayBuffer &&
        Number.isFinite((v as ArrayBufferView).byteLength)
      ) {
        const view = v as ArrayBufferView;
        const u8 = new Uint8Array(view.buffer, view.byteOffset || 0, view.byteLength);
        const text = decoder
          ? decoder.decode(u8)
          : Array.from(u8)
              .map((b) => String.fromCharCode(b))
              .join("");
        return { text, len: u8.byteLength };
      }
    } catch {
      // ignore decode error
    }
    const text = String(v ?? "");
    return { text, len: text.length };
  };

  try {
    if (pyodide?.setStdout) {
      pyodide.setStdout({
        write: (s: unknown) => {
          const out = normalize(s);
          onStdout(out.text);
          return out.len;
        },
      });
    }
  } catch {
    // ignore
  }

  try {
    if (pyodide?.setStderr) {
      pyodide.setStderr({
        write: (s: unknown) => {
          const out = normalize(s);
          onStderr(out.text);
          return out.len;
        },
      });
    }
  } catch {
    // ignore
  }

  return {
    flush: async () => {
      try {
        await pyodide?.runPythonAsync?.("import sys\nsys.stdout.flush()\nsys.stderr.flush()\n");
      } catch {
        // ignore
      }
    },
  };
}
