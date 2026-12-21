import { Validator } from "@cfworker/json-schema";
import { stripComments } from "./body.js";
import { expand } from "./variables.js";

self.onmessage = ({ data: { schema, body, values } }) => {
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
      const template = stripComments(body);
      value = JSON.parse(values ? expand(template, values) : template);
    } catch {
      self.postMessage(
        values
          ? "Check the JSON and variables. Use active, non-private variables or sample data. Scripts do not run during validation."
          : "Enter valid JSON or enable Resolve variables.",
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
