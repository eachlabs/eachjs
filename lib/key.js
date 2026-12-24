// Shorter parts of a key are not looked for, because they also match words such as "Bearer".
const SHORTEST_PART = 8;

/** The words in the headers that carry an API key. */
function keysIn(headers) {
  return Object.entries(headers)
    .filter(
      ([name, value]) => value && /^(x-api-key|authorization)$/i.test(name)
    )
    .flatMap(([, value]) => String(value).split(/\s+/));
}

/** Hides the keys in a text, and parts of them, because an error often quotes only a part of a text. */
function withoutKeys(text, keys) {
  let result = text;
  for (const key of keys) {
    for (let start = 0; start + SHORTEST_PART <= key.length; start += 1) {
      if (!result.includes(key.slice(start, start + SHORTEST_PART))) continue;
      for (let end = key.length; end >= start + SHORTEST_PART; end -= 1) {
        result = result.split(key.slice(start, end)).join("[API key]");
      }
    }
  }
  return result;
}

/** Tells whether a key shows in an error, its cause or any other field of it. */
function showsKey(error, keys) {
  const values = new Set([error]);
  for (const value of values) {
    if (typeof value === "string" && withoutKeys(value, keys) !== value) {
      return true;
    }
    if (typeof value !== "object" || value === null) continue;

    // Request and Headers keep their content in private fields, but a printed error shows it.
    if (/Request|Headers/.test(Object.prototype.toString.call(value))) {
      return true;
    }

    // The text of an error can be behind a getter.
    values.add(value.message).add(value.stack);
    for (const name of Reflect.ownKeys(value)) {
      values.add(Reflect.getOwnPropertyDescriptor(value, name).value);
    }
  }
  return false;
}

/** Returns the same error, or only its message without the keys when the error shows one. */
function safeError(error, keys) {
  if (keys.length === 0 || !showsKey(error, keys)) return error;
  const text = typeof error === "string" ? error : error.message;
  return new Error(withoutKeys(String(text || "Request failed"), keys));
}

/** Reads a JSON answer. The error of a JSON parser quotes the answer, which can repeat the key. */
async function readJson(response, auth) {
  try {
    return await response.json();
  } catch (error) {
    throw safeError(error, keysIn({ "X-API-Key": auth }));
  }
}

module.exports = { keysIn, readJson, safeError };
