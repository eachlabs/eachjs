const { readJson } = require("./key");
const { pathPart } = require("./path");

async function triggerFlow(flowId, parameters) {
  if (flowId === undefined || flowId === null) {
    throw new Error("[EACH] [ERROR] Flow id is required field for the trigger");
  }

  const response = await this.request(`/${pathPart(flowId)}/trigger`, {
    method: "POST",
    type: "flow",
    data: {
      parameters: parameters || {},
    },
  });

  return readJson(response, this.auth);
}

async function getFlow(flowId) {
  const response = await this.request(`/${pathPart(flowId)}`, {
    method: "GET",
    type: "flow",
  });
  return readJson(response, this.auth);
}

async function getFlowList() {
  const response = await this.request("/", {
    method: "GET",
    type: "flow",
  });
  return readJson(response, this.auth);
}

async function getExecutions(flowId) {
  const response = await this.request(`/${pathPart(flowId)}/executions`, {
    method: "GET",
    type: "flow",
  });
  return readJson(response, this.auth);
}

async function getExecution(flowId, executionId) {
  const response = await this.request(
    `/${pathPart(flowId)}/executions/${pathPart(executionId)}`,
    {
      method: "GET",
      type: "flow",
    }
  );
  return readJson(response, this.auth);
}

module.exports = {
  triggerFlow,
  getFlow,
  getFlowList,
  getExecutions,
  getExecution,
};
