import React, { useState } from "react";
import { parseCurl } from "../lib/curl-import.js";

export function CurlImport({ group, onImport, initial = "" }) {
  const [text, setText] = useState(initial);
  let preview, error;
  if (text.trim()) {
    try {
      preview = parseCurl(text, group);
    } catch (e) {
      error = e.message;
    }
  }
  return (
    <>
      <p>
        Paste one cURL command for {group}. Nothing runs until you select Send.
        Review the request for private values before saving.
      </p>
      <label>
        cURL command
        <textarea
          autoComplete="off"
          spellCheck={false}
          placeholder={"curl 'https://api.example.com/users'"}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <div aria-live="polite">
          <strong style={{ overflowWrap: "anywhere" }}>
            <em className={preview.request.method}>{preview.request.method}</em>
            {preview.request.url}
          </strong>
          {preview.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </div>
      )}
      <button
        className="primary"
        disabled={!preview}
        onClick={() => onImport(preview.request)}
      >
        Import request
      </button>
    </>
  );
}
