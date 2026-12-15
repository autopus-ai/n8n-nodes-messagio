import type { INodeProperties } from "n8n-workflow";

const search = { resource: ["messages"], operation: ["search"] };
const senders = { resource: ["sender"], operation: ["list"] };

export const readOperations: INodeProperties[] = [
  {
    displayName: "Operation",
    name: "operation",
    type: "options",
    noDataExpression: true,
    displayOptions: { show: { resource: ["messages"] } },
    default: "search",
    options: [
      { name: "Search", value: "search", action: "Search messages", description: "Read one page of messages in a time window" },
    ],
  },
  {
    displayName: "Operation",
    name: "operation",
    type: "options",
    noDataExpression: true,
    displayOptions: { show: { resource: ["sender"] } },
    default: "list",
    options: [
      { name: "List", value: "list", action: "List senders", description: "Read one page of registered senders" },
    ],
  },
  {
    displayName: "Operation",
    name: "operation",
    type: "options",
    noDataExpression: true,
    displayOptions: { show: { resource: ["wallet"] } },
    default: "balance",
    options: [
      { name: "Get Balance", value: "balance", action: "Get wallet balance", description: "Read posted, held and available KRW amounts" },
    ],
  },
];

const states = ["accepted", "dispatching", "provider_accepted", "sent", "delivered", "failed", "delivery_unknown"];
const types = ["SMS", "LMS", "MMS", "ALIMTALK", "FRIENDTALK", "RCS", "NAVERTALK"];

export const readFields: INodeProperties[] = [
  {
    displayName: "From",
    name: "from",
    type: "string",
    required: true,
    default: "",
    placeholder: "2026-09-01T00:00:00Z",
    description: "Inclusive UTC start; the window is at most 31 days",
    displayOptions: { show: search },
  },
  {
    displayName: "To",
    name: "to",
    type: "string",
    required: true,
    default: "",
    placeholder: "2026-09-02T00:00:00Z",
    description: "Exclusive UTC end",
    displayOptions: { show: search },
  },
  {
    displayName: "Limit",
    name: "limit",
    type: "number",
    typeOptions: { minValue: 1, maxValue: 100 },
    default: 50,
    description: "Max number of results to return",
    displayOptions: { show: { resource: ["messages", "sender"], operation: ["search", "list"] } },
  },
  {
    displayName: "After ID",
    name: "afterId",
    type: "string",
    default: "",
    description: "The next_after_id of the previous page; keep the same filters and limit",
    displayOptions: { show: search },
  },
  {
    displayName: "Filters",
    name: "filters",
    type: "collection",
    placeholder: "Add Filter",
    default: {},
    displayOptions: { show: search },
    options: [
      { displayName: "Status", name: "status", type: "options", default: "accepted", options: states.map((value) => ({ name: value, value })) },
      { displayName: "Type", name: "type", type: "options", default: "SMS", options: types.map((value) => ({ name: value, value })) },
      { displayName: "Sender ID", name: "senderId", type: "string", default: "" },
      { displayName: "Recipient", name: "recipient", type: "string", default: "", placeholder: "+821012345678" },
      { displayName: "Group ID", name: "groupId", type: "string", default: "" },
      {
        displayName: "Body Contains",
        name: "bodyContains",
        type: "string",
        default: "",
        description: "2-100 characters; the workspace must have opted in to body search",
      },
    ],
  },
  {
    displayName: "Approved Only",
    name: "approvedOnly",
    type: "boolean",
    default: true,
    description: "Whether to keep only senders whose effective state is approved",
    displayOptions: { show: senders },
  },
  {
    displayName: "Cursor",
    name: "cursor",
    type: "string",
    default: "",
    description: "The next_cursor of the previous page; keep the same limit",
    displayOptions: { show: senders },
  },
];
