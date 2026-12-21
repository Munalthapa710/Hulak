import React, { useState } from "react";
import { Copy } from "lucide-react";
import { languages, codeSample } from "../lib/code-samples.js";
const notes = {
  cURL: "Bash or a compatible shell",
  "JavaScript Fetch": "Browser console or a JavaScript module",
  "Node.js": "Node.js 24+ · Save as an .mjs file",
  "Python Requests": "Python 3 with the requests package",
  "C# HttpClient": ".NET 8+ console application",
};
export function CodeSamples({ r, copy }) {
  const [language, L] = useState("cURL");
  let text, error;
  try {
    text = codeSample(r, language);
  } catch {
    error = "Check the request body and method before generating this snippet.";
  }
  return (
    <>
      <label>
        Language and library{" "}
        <select
          aria-label="Code language"
          value={language}
          onChange={(e) => L(e.target.value)}
        >
          {languages.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <small style={{ whiteSpace: "normal" }}>{notes[language]}</small>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <textarea
          readOnly
          aria-label={language + " template"}
          value={text}
          style={{ height: "min(32vh,320px)", minHeight: 140 }}
          spellCheck={false}
        />
      )}
      <p>
        Replace variable references and file placeholders before running. Add
        your own authorization separately. Review literal URLs and body values
        for secrets before sharing.
      </p>
      <button className="primary" disabled={!!error} onClick={() => copy(text)}>
        <Copy />
        Copy {language}
      </button>
    </>
  );
}
