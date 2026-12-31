// Reads a file's words on this device: Word (.docx) and plain text. No network, no storage.
(() => {
  const LIMIT = 5_000_000, WORDS = 500_000;
  const isMedia = (file) => /^(?:image|audio|video)\//.test(file.type); // no words to check

  // The parts of a .docx (a zip file) that hold words, headers and comments included.
  const PART = /^word\/(?:document|header\d*|footer\d*|comments|footnotes|endnotes)\.xml$/;

  // Unpacks those parts, and gives up if they are far bigger than they should be.
  async function unzip(bytes) {
    const view = new DataView(bytes.buffer), names = new TextDecoder();
    let end = bytes.length - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) return null;
    let at = view.getUint32(end + 16, true), out = "";
    for (let n = view.getUint16(end + 10, true); n > 0; n--) {
      const packed = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true);
      const nameLength = view.getUint16(at + 28, true), start = view.getUint32(at + 42, true);
      if (names.decode(bytes.subarray(at + 46, at + 46 + nameLength)) .match(PART)) {
        const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
        const part = new Blob([bytes.subarray(from, from + size)]).stream();
        const reader = (packed ? part.pipeThrough(new DecompressionStream("deflate-raw")) : part).getReader();
        const text = new TextDecoder();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          out += text.decode(value, { stream: true });
          if (out.length > 4 * LIMIT) { reader.cancel(); return null; }
        }
        out += "\n";
      }
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    return out || null;
  }

  const MARKS = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&amp;": "&" };
  function wordText(xml) {
    let out = "";
    for (const m of xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:tab(?: [^>]*)?\/>|<\/w:p>|<w:br(?: [^>]*)?\/>|<w:cr\/>/g)) {
      out += m[1] !== undefined ? m[1] : m[0].startsWith("<w:tab") ? "\t" : "\n";
    }
    return out.replace(/&#(x?)([\da-f]+);/gi, (_, hex, n) => String.fromCodePoint(parseInt(n, hex ? 16 : 10)))
      .replace(/&(?:lt|gt|quot|apos|amp);/g, (m) => MARKS[m]).trim();
  }

  // The words in the file, or null when it cannot be read.
  async function read(file) {
    try {
      if (file.size > LIMIT) return null;
      const bytes = new Uint8Array(await file.arrayBuffer());
      let text;
      if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
        const xml = await unzip(bytes);
        text = xml && wordText(xml);
      } else {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        if (text.includes("\0") || text.startsWith("%PDF")) return null;
      }
      return text === null || text.length > WORDS ? null : text;
    } catch { return null; }
  }

  globalThis.incognitiaaFiles = { read, isMedia };
})();
