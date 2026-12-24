const packageJson = require("./package.json");

const prediction = require("./lib/predictions");
const flow = require("./lib/flow");
const { keysIn, safeError } = require("./lib/key");

/** Browsers hide the status of a redirect and only give this type. */
const isRedirect = ({ status, type }) =>
  type === "opaqueredirect" || (status >= 300 && status < 400);

/**
 * Each API Client
 *
 * @see https://docs.eachlabs.ai/
 * @example
 * const Each = require("each");
 * const each = new Each({
 *  auth: process.env.EACH_API_KEY,
 * });
 *
 */
class Each {
  /**
   * Create a new Each API client instance
   *
   * @param {Object} options
   * @param {string} options.auth - Each API Key
   * @param {string} [options.flowBaseUrl] - Flow API Base URL
   * @param {string} [options.apiBaseUrl] - Each API Base URL
   * @param {string} [options.userAgent] - User Agent
   * @param {Function} [options.fetch] - Fetch function
   *
   * */
  constructor(options = {}) {
    let auth =
      options.auth ||
      (typeof process !== "undefined" && process.env.EACH_API_KEY);
    // A getter, because console.log and console.dir print a getter without its value.
    Object.defineProperty(this, "auth", {
      get: () => auth,
      set: (value) => {
        auth = value;
      },
      enumerable: true,
      configurable: true,
    });
    this.flowBaseUrl =
      options.flowBaseUrl || "https://flows.eachlabs.ai/api/v1";
    this.baseUrl = options.apiBaseUrl || "https://api.eachlabs.ai/v1";
    this.userAgent = options.userAgent || `each-js/${packageJson.version}`;
    this.fetch = options.fetch || globalThis.fetch;

    this.prediction = {
      /**
       * Get prediction
       * @param {string} predictionId - Prediction ID
       * @returns {Promise<Object>}
       * @see https://docs.eachlabs.ai/#get-prediction
       * @example
       * const output = await each.prediction.get("prediction-id");
       */
      get: prediction.get.bind(this),
      /**
       * Cancel prediction
       * @param {string} predictionId - Prediction ID
       * @returns {Promise<Object>}
       * @see https://docs.eachlabs.ai/#cancel-prediction
       * @example
       * const output = await each.prediction.cancel("prediction-id");
       */
      cancel: prediction.cancel.bind(this),
      /**
       * Run prediction
       * @param {Object} options
       * @param {string} options.model - Model ID
       * @param {string} options.version - Model Version
       * @param {Object} options.input - Input data
       * @param {Object} options.data - Additional data
       * @returns {Promise<Object>}
       * @see https://docs.eachlabs.ai/#run-prediction
       *
       * @example
       * const output = await each.prediction.run({
       *    model: "model-id",
       *    version: "version-id",
       *    input: {
       *        "feature1": 1,
       *        "feature2": 2,
       *    },
       *    data: {
       *        "name": "John Doe",
       *    },
       * });
       *
       * */
      run: prediction.run.bind(this),
      /**
       * Create a new prediction
       * @param {Object} options
       * @param {string} options.model - Model ID
       * @param {string} options.version - Model Version
       * @param {Object} options.input - Input data
       * @param {Object} options.data - Additional data
       * @returns {Promise<Object>}
       * @see https://docs.eachlabs.ai/#create-prediction
       *
       * @example
       * const prediction = await each.prediction.create({
       *    model: "model-id",
       *    version: "version-id",
       *    input: {
       *        "feature1": 1,
       *        "feature2": 2,
       *    },
       *    data: {
       *        "name": "John Doe",
       *    },
       * });
       *
       * */
      create: prediction.create.bind(this),
    };

    this.flow = {
        /**
         * Trigger a flow
         * @param {string} flowId - Flow ID
         * @param {Object} parameters - Flow parameters
         * @returns {Promise<Object>}
         * @see https://docs.eachlabs.ai/#trigger-flow
         */
      trigger: flow.triggerFlow.bind(this),
        /**
         * Get flow
         * @param {string} flowId - Flow ID
         * @returns {Promise<Object>}
         * @see https://docs.eachlabs.ai/#get-flow
         */
      get: flow.getFlow.bind(this),
        /**
         * Get flow list
         * @returns {Promise<Object>}
         * @see https://docs.eachlabs.ai/#get-flow-list
         * */
      list: flow.getFlowList.bind(this),
        /**
         * Get flow executions
         * @param {string} flowId - Flow ID
         * @returns {Promise<Object>}
         * @see https://docs.eachlabs.ai/#get-flow-executions
         * */
      executions: flow.getExecutions.bind(this),
        /**
         * Get flow execution
         * @param {string} flowId - Flow ID
         * @param {string} executionId - Execution ID
         * @returns {Promise<Object>}
         * @see https://docs.eachlabs.ai/#get-flow-execution
         * */
      execution: flow.getExecution.bind(this),
    };
  }

  /**
   * Make a request to the Each API
   * @param {string} route - The API route
   * @param {Object} options - Request options
   * @param {string} options.method - HTTP method
   * @param {Object} options.params - Query parameters
   * @param {Object} options.data - Request body
   * @param {Object} options.headers - Request headers
   * @returns {Promise<Response>}
   */

  async request(route, options) {
    const { auth, userAgent } = this;
    let baseUrl = this.baseUrl;
    if (options.type === "flow") {
      baseUrl = this.flowBaseUrl;
    }

    const base = new URL(baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
    const url = new URL(route.startsWith("/") ? route.slice(1) : route, base);
    if (!url.href.startsWith(base.href)) {
      throw new Error(
        "[EACH] [ERROR] The route leads away from the API address"
      );
    }

    const { method = "GET", params = {}, data } = options;

    for (const [key, value] of Object.entries(params)) {
      url.searchParams.append(key, value);
    }

    const headers = {};
    if (auth) {
      headers["X-API-Key"] = auth;
    }
    headers["Content-Type"] = "application/json";
    headers["User-Agent"] = userAgent;
    if (options.headers) {
      for (const [key, value] of Object.entries(options.headers)) {
        headers[key] = value;
      }
    }

    const keys = keysIn(headers);
    const init = {
      method,
      headers,
      body: data ? JSON.stringify(data) : undefined,
      // A redirect would send the key on to the address that the answer names.
      redirect: keys.length > 0 ? "manual" : "follow",
    };

    const _fetch = this.fetch;
    try {
      const response = await _fetch(url, init);
      if (response.ok) return response;

      const responseText = await response.text();
      const reason = isRedirect(response)
        ? "the answer is a redirect, and a request with an API key does not follow redirects"
        : responseText;
      throw new Error("Request failed: " + reason);
    } catch (error) {
      throw safeError(error, keys);
    }
  }

  /** Leaves the API key out of JSON.stringify(client). */
  toJSON() {
    return { ...this, auth: undefined };
  }
}

module.exports = Each;
