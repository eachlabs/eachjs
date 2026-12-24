/** Encodes an ID as one part of a path, so that it cannot lead to another address. */
function pathPart(id) {
  const part = encodeURIComponent(id);
  // Encoding keeps these two, and in a path they mean "here" and "one level up".
  if (part === "." || part === "..") {
    throw new Error(`[EACH] [ERROR] "${part}" is not an ID`);
  }
  return part;
}

module.exports = { pathPart };
