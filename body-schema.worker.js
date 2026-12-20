import { Validator } from "@cfworker/json-schema";
import { stripComments } from "./body.js";

self.onmessage = ({ data: { schema, body } }) => {
  try {
    const spec = JSON.parse(schema);
    if (
      typeof spec !== "boolean" &&
      (!spec || typeof spec !== "object" || Array.isArray(spec))
    )
      throw Error();
    const validator = new Validator(spec, "7", true);
    let value;
    try {
      value = JSON.parse(stripComments(body));
    } catch {
      self.postMessage(
        "Enter JSON before validation. Unquoted variables resolve only on send.",
      );
      return;
    }
    const result = validator.validate(value);
    const issue = result.errors?.[0];
    self.postMessage(
      result.valid
        ? "Body matches schema."
        : "Mismatch at " +
            (issue?.instanceLocation || "/") +
            " · " +
            (issue?.error || "Check the expected type."),
    );
  } catch {
    self.postMessage(
      "Check the JSON Schema. Use draft 7 with local references.",
    );
  }
};
