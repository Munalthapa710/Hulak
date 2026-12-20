import React, { useEffect, useMemo, useRef, useState } from "react";
import { Clock3, ArrowDownToLine, Copy, Filter, X } from "lucide-react";
import { selectJson, selectXml } from "./response-filter.js";
import "./response-inspector.css";

export function ResponseMetrics({ result }) {
  const first = result.firstByte;
  const size = new TextEncoder().encode(
    result.headers.replaceAll("\n", "\r\n"),
  ).length;
  return (
    <>
      <div className="metric">
        <button aria-label="Response timing">
          <Clock3 />
          {result.time} ms
        </button>
        <div className="metricCard" role="tooltip">
          <strong>Response time · {result.time} ms</strong>
          {first != null && (
            <>
              <span>
                Waiting for headers <b>{first} ms</b>
              </span>
              <meter min="0" max={Math.max(1, result.time)} value={first} />
              <span>
                Body and decoding <b>{result.time - first} ms</b>
              </span>
              <meter
                min="0"
                max={Math.max(1, result.time)}
                value={result.time - first}
              />
            </>
          )}
        </div>
      </div>
      <div className="metric">
        <button aria-label="Response size">
          <ArrowDownToLine />
          {result.size} B
        </button>
        <div className="metricCard" role="tooltip">
          <strong>Response size</strong>
          <span>
            Decoded body <b>{result.size.toLocaleString()} B</b>
          </span>
          <span>
            Visible header text <b>{size.toLocaleString()} B</b>
          </span>
        </div>
      </div>
    </>
  );
}

// Only recreate a small set of formatting elements. The parsed nodes,
// attributes, URLs and styles never enter the live document.
const allowed = new Set(
  "p div span strong em b i h1 h2 h3 h4 h5 h6 ul ol li pre code blockquote br hr table thead tbody tr th td".split(
    " ",
  ),
);
const omit = new Set(
  "script style iframe link base meta svg math object embed noscript template head".split(
    " ",
  ),
);
function htmlPreview(raw) {
  if (raw.length > 300000) return "HTML preview is limited to 300 KB.";
  const template = document.createElement("template");
  template.innerHTML = raw;
  let count = 0;
  function visit(node, depth) {
    if (depth > 40 || ++count > 5000)
      throw Error("HTML preview is too complex.");
    if (node.nodeType === 3) return node.textContent;
    if (node.nodeType !== 1 || omit.has(node.localName)) return null;
    const tag = allowed.has(node.localName) ? node.localName : React.Fragment;
    return React.createElement(
      tag,
      { key: count },
      ...Array.from(node.childNodes, (n) => visit(n, depth + 1)),
    );
  }
  try {
    return Array.from(template.content.childNodes, (n) => visit(n, 0));
  } catch (error) {
    return error.message;
  }
}

function ImagePreview({ file }) {
  const canvas = useRef(null);
  const [error, fail] = useState("");
  useEffect(() => {
    let done = false;
    fail("");
    createImageBitmap(file)
      .then((bitmap) => {
        try {
          if (done) return;
          const scale = Math.min(
            1,
            2048 / Math.max(bitmap.width, bitmap.height),
          );
          const el = canvas.current;
          el.width = Math.max(1, Math.round(bitmap.width * scale));
          el.height = Math.max(1, Math.round(bitmap.height * scale));
          el.getContext("2d").drawImage(bitmap, 0, 0, el.width, el.height);
        } finally {
          bitmap.close();
        }
      })
      .catch(() => {
        if (!done) fail("Unable to decode this image.");
      });
    return () => {
      done = true;
    };
  }, [file]);
  return error || <canvas ref={canvas} aria-label="Response image" />;
}

export function ResponsePreview({ result }) {
  const rendered = useMemo(() => {
    if (result.mime === "text/html")
      return <div className="safeMarkup">{htmlPreview(result.raw)}</div>;
    if (/^image\/(png|jpeg|gif|webp|bmp|avif)$/.test(result.mime))
      return <ImagePreview file={result.file} />;
    if (result.hex)
      return "Preview unavailable for this binary type. Use Body for a hex view.";
    return <pre>{result.body}</pre>;
  }, [result]);
  return <div className="responsePreview">{rendered}</div>;
}

export function ResponseFilter({ result, copy, close }) {
  const xml = result.mime?.includes("xml");
  const [path, setPath] = useState(xml ? "/*" : "$");
  const [output, setOutput] = useState(null);
  const [error, report] = useState("");
  function apply(e) {
    e.preventDefault();
    try {
      const matches = (xml ? selectXml : selectJson)(result.raw, path);
      setOutput(
        matches.length
          ? JSON.stringify(matches.length === 1 ? matches[0] : matches, null, 2)
          : "No matches",
      );
      report("");
    } catch (err) {
      setOutput(null);
      report(err.message);
    }
  }
  return (
    <div className="pathFilter">
      <form onSubmit={apply}>
        <Filter />
        <input
          autoFocus
          value={path}
          aria-label={xml ? "XPath" : "JSONPath"}
          placeholder={xml ? "//item" : "$.data[*].name"}
          onChange={(e) => setPath(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
          }}
        />
        <button>Apply</button>
        {output && (
          <button
            type="button"
            aria-label="Copy filtered response"
            onClick={() => copy(output)}
          >
            <Copy />
          </button>
        )}
        <button type="button" aria-label="Close filter" onClick={close}>
          <X />
        </button>
      </form>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <pre>
          {output ?? (xml ? "XPath · //item/@id" : "JSONPath · $.data[*].name")}
        </pre>
      )}
    </div>
  );
}
