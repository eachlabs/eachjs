const assert = require("node:assert/strict");
const test = require("node:test");
const { inspect } = require("node:util");

const Each = require("..");

const API_KEY = "test-key-0123456789";

const answerWith = (status, body) => async () => new Response(body, { status });

test("writes nothing to the console during a request", async (t) => {
  const written = [];
  for (const method of Object.keys(console)) {
    if (typeof console[method] === "function") {
      t.mock.method(console, method, (...args) => written.push(args));
    }
  }
  const each = new Each({ auth: API_KEY, fetch: answerWith(200, "{}") });
  const prediction = { model: "model", version: "0.0.1", input: {} };

  await each.prediction.create(prediction);
  await each.prediction.run(prediction);
  await each.prediction.get("prediction-id");
  await each.prediction.cancel("prediction-id");
  await each.flow.trigger("flow-id", {});
  await each.flow.get("flow-id");
  await each.flow.list();
  await each.flow.executions("flow-id");
  await each.flow.execution("flow-id", "execution-id");

  assert.deepEqual(written, []);
});

test("keeps the API key out of errors", async () => {
  const clients = {
    "the answer repeats the key": new Each({
      auth: API_KEY,
      fetch: answerWith(401, `unknown key ${API_KEY}`),
    }),
    "the key cannot be sent in a header": new Each({
      auth: `${API_KEY}\nsecond line`,
      apiBaseUrl: "http://127.0.0.1:1",
    }),
  };

  for (const [reason, each] of Object.entries(clients)) {
    const error = await each.prediction.get("prediction-id").then(
      () => assert.fail(`no error although ${reason}`),
      (rejection) => rejection
    );
    const text = inspect(error, { depth: null, showHidden: true });
    assert.ok(!text.includes(API_KEY), `the error shows the key when ${reason}`);
  }
});

test("does not show the API key when the client is printed", () => {
  const each = new Each({ auth: API_KEY });

  assert.ok(!inspect(each).includes(API_KEY));
  assert.ok(!JSON.stringify(each).includes(API_KEY));
});
