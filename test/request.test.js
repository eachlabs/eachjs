const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const { inspect } = require("node:util");

const Each = require("..");

// A real key in the environment must not reach these tests.
delete process.env.EACH_API_KEY;
// Node 18 prints warnings about its own fetch and test runner through the console.
process.removeAllListeners("warning");

const API_KEY = "test-key-0123456789";

const answerWith = (status, body) => async () => new Response(body, { status });

const callEveryMethod = (each, id = "id") => [
  each.prediction.create({ model: "model", version: "0.0.1", input: {} }),
  each.prediction.run({ model: "model", version: "0.0.1", input: {} }),
  each.prediction.get(id),
  each.prediction.cancel(id),
  each.flow.trigger(id, {}),
  each.flow.get(id),
  each.flow.list(),
  each.flow.executions(id),
  each.flow.execution(id, id),
];

const errorOf = async (request) => {
  try {
    await request;
  } catch (error) {
    return error;
  }
  return assert.fail("the request did not fail");
};

const assertNoKey = (value, message) => {
  const printed = inspect(value, { depth: null, showHidden: true });
  assert.ok(!printed.includes(API_KEY.slice(0, 8)), message);
};

const startServer = async (handler) => {
  const server = http.createServer((request, response) => {
    response.setHeader("Connection", "close");
    handler(request, response);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    address: `http://127.0.0.1:${server.address().port}`,
    close: () => server.close(),
  };
};

test("writes nothing to the console during a request", async () => {
  const original = { ...console };
  const written = [];
  for (const name of Object.keys(original)) {
    if (typeof original[name] === "function") {
      console[name] = (...args) => written.push(args);
    }
  }

  try {
    const each = new Each({ auth: API_KEY, fetch: answerWith(200, "{}") });
    await Promise.all(callEveryMethod(each));
  } finally {
    Object.assign(console, original);
  }

  assert.deepEqual(written, []);
});

test("does not follow a redirect with an API key", async () => {
  const received = [];
  const target = await startServer((request, response) => {
    received.push(request.url);
    response.end("{}");
  });
  const api = await startServer((request, response) => {
    response.writeHead(307, { Location: `${target.address}/target` }).end();
  });
  const apiBaseUrl = api.address;
  const bearer = { headers: { Authorization: `Bearer ${API_KEY}` } };

  try {
    const withKey = new Each({ auth: API_KEY, apiBaseUrl });
    await assert.rejects(withKey.prediction.get("id"), /redirect/);
    const withoutKey = new Each({ apiBaseUrl });
    await assert.rejects(withoutKey.request("/x", bearer), /redirect/);
    assert.deepEqual(received, []);

    await withoutKey.prediction.get("id");
    assert.deepEqual(received, ["/target"]);

    const answerInBrowser = { type: "opaqueredirect", text: async () => "" };
    withKey.fetch = async () => answerInBrowser;
    await assert.rejects(withKey.prediction.get("id"), /redirect/);
  } finally {
    api.close();
    target.close();
  }
});

test("sends every request below the API address", async () => {
  const addresses = [];
  const each = new Each({
    auth: API_KEY,
    fetch: async (url) => {
      addresses.push(url.href);
      return new Response("{}");
    },
  });

  const ids = ["//example.com/x", "https://example.com/x", "../x", "a?b#c"];
  for (const id of ids) {
    await Promise.all(callEveryMethod(each, id));
    const part = encodeURIComponent(id);
    assert.deepEqual(addresses.splice(0), [
      "https://api.eachlabs.ai/v1/prediction/",
      "https://api.eachlabs.ai/v1/prediction/run",
      `https://api.eachlabs.ai/v1/prediction/${part}`,
      `https://api.eachlabs.ai/v1/prediction/${part}/cancel`,
      `https://flows.eachlabs.ai/api/v1/${part}/trigger`,
      `https://flows.eachlabs.ai/api/v1/${part}`,
      "https://flows.eachlabs.ai/api/v1/",
      `https://flows.eachlabs.ai/api/v1/${part}/executions`,
      `https://flows.eachlabs.ai/api/v1/${part}/executions/${part}`,
    ]);
  }

  await assert.rejects(each.prediction.cancel(".."), /is not an ID/);
  await assert.rejects(each.prediction.get("."), /is not an ID/);
  for (const route of ["https://example.com/x", "///example.com/x", "../x"]) {
    await assert.rejects(each.request(route, {}), /away from the API address/);
  }
  assert.deepEqual(addresses, []);
});

test("keeps the API key out of errors", async () => {
  const get = (options) => new Each(options).prediction.get("id");
  const failWith = (makeError) => async (url, init) => {
    throw makeError(url, init);
  };
  const echo = answerWith(401, `unknown key ${API_KEY}`);
  const failures = {
    "the answer repeats the key": get({ auth: API_KEY, fetch: echo }),
    "the answer repeats a key from the headers": new Each({
      fetch: echo,
    }).request("/x", { headers: { "x-api-key": API_KEY } }),
    "the answer repeats a bearer key": new Each({ fetch: echo }).request("/x", {
      headers: { Authorization: `Bearer ${API_KEY}` },
    }),
    "the key cannot be sent in a header": get({
      auth: `${API_KEY}\nsecond line`,
      apiBaseUrl: "http://127.0.0.1:1",
    }),
    "the cause of a failed fetch holds the headers": get({
      auth: API_KEY,
      fetch: failWith((url, init) => new Error("failed", { cause: { init } })),
    }),
    "a failed fetch holds the request": get({
      auth: API_KEY,
      fetch: failWith((url, init) =>
        Object.assign(new Error("failed"), { sent: new Request(url, init) })
      ),
    }),
    "the text of a failed fetch is behind a getter": get({
      auth: API_KEY,
      fetch: failWith(() => new DOMException(`${API_KEY} is not allowed`)),
    }),
  };
  const notJson = new Each({
    auth: API_KEY,
    fetch: answerWith(200, `${API_KEY} is not a JSON answer`),
  });
  callEveryMethod(notJson).forEach((request, index) => {
    failures[`the answer to method ${index} is not JSON`] = request;
  });

  const errors = await Promise.all(Object.values(failures).map(errorOf));
  Object.keys(failures).forEach((reason, index) => {
    assertNoKey(errors[index], `the error shows the key when ${reason}`);
  });
  assert.equal(errors[0].message, "Request failed: unknown key [API key]");
});

test("passes on an error without the API key unchanged", async () => {
  const cause = { code: "ECONNRESET" };
  const failure = new TypeError("fetch failed", { cause });
  const failing = async () => {
    throw failure;
  };

  const each = new Each({ auth: API_KEY, fetch: failing });
  assert.equal(await errorOf(each.prediction.get("id")), failure);

  each.fetch = async () => ({ ok: true, json: failing });
  assert.equal(await errorOf(each.prediction.get("id")), failure);

  failure.request = new Request("http://127.0.0.1:1");
  const withoutKey = new Each({ fetch: failing });
  assert.equal(await errorOf(withoutKey.prediction.get("id")), failure);
});

test("does not show the API key when the client is printed", () => {
  const each = new Each({ auth: API_KEY });

  assertNoKey(each);
  // console.dir prints like this.
  assertNoKey(inspect(each, { customInspect: false }));
  assertNoKey(JSON.stringify(each));
});

test("keeps the API key for a program that reads, changes or copies the client", async () => {
  const sent = [];
  const fetch = async (url, { headers }) => {
    sent.push(headers["X-API-Key"]);
    return new Response("{}");
  };
  const each = new Each({ auth: API_KEY, fetch });

  assert.equal(each.auth, API_KEY);
  assert.equal(Object.assign({}, each).auth, API_KEY);
  await new Each({ ...each }).prediction.get("id");
  each.auth = "another-key";
  await each.prediction.get("id");

  assert.deepEqual(sent, [API_KEY, "another-key"]);
});

test("works with a custom fetch where Headers does not exist", async () => {
  const { Headers } = globalThis;
  delete globalThis.Headers;

  try {
    const fetch = async () => ({ ok: true, json: async () => ({ id: "id" }) });
    const each = new Each({ auth: API_KEY, fetch });
    assert.deepEqual(await each.prediction.get("id"), { id: "id" });
  } finally {
    globalThis.Headers = Headers;
  }
});
