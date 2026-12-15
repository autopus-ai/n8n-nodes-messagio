import { NodeOperationError } from "n8n-workflow";
import type {
  IDataObject,
  IExecuteFunctions,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
} from "n8n-workflow";
import { customerEventFields, customerEventOperations } from "./descriptions/customer-event";
import { messageFields, messageOperations } from "./descriptions/message";
import { readFields, readOperations } from "./descriptions/reads";
import { plan, shape } from "./operations";
import { credentialName, eventCredentialName, msgmcpRequest } from "./transport";
import { InputError } from "./validate";

export class Msgmcp implements INodeType {
  description: INodeTypeDescription = {
    displayName: "Messagio",
    name: "msgmcp",
    icon: "file:msgmcp.svg",
    group: ["output"],
    version: 1,
    subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
    description: "Preview, send and read SMS/LMS/MMS messages and record customer events with Messagio",
    defaults: { name: "msgmcp" },
    inputs: ["main"],
    outputs: ["main"],
    usableAsTool: true,
    // Each resource asks only for the key it uses: the customer API key for messaging, the
    // write-only event key for customer events.
    credentials: [
      {
        name: credentialName,
        required: true,
        displayOptions: { show: { resource: ["message", "messages", "sender", "wallet"] } },
      },
      { name: eventCredentialName, required: true, displayOptions: { show: { resource: ["customerEvent"] } } },
    ],
    properties: [
      {
        displayName: "Resource",
        name: "resource",
        type: "options",
        noDataExpression: true,
        default: "message",
        options: [
          { name: "Customer Event", value: "customerEvent" },
          { name: "Message", value: "message" },
          { name: "Messages", value: "messages" },
          { name: "Sender", value: "sender" },
          { name: "Wallet", value: "wallet" },
        ],
      },
      messageOperations,
      ...readOperations,
      customerEventOperations,
      ...messageFields,
      ...readFields,
      ...customerEventFields,
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const out: INodeExecutionData[] = [];
    const executionId = this.getExecutionId();
    for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
      const param = (name: string, fallback?: unknown) =>
        this.getNodeParameter(name, itemIndex, fallback as never) as unknown;
      const resource = param("resource") as string;
      const operation = param("operation") as string;
      try {
        let request;
        try {
          request = plan(resource, operation, param, executionId, itemIndex, new Date(), this.getNode());
        } catch (error) {
          if (!(error instanceof InputError)) throw error;
          throw new NodeOperationError(this.getNode(), error.message, { itemIndex });
        }
        const answer = await msgmcpRequest.call(this, request, itemIndex);
        out.push({
          json: shape(resource, operation, param, answer ?? {}) as IDataObject,
          pairedItem: { item: itemIndex },
        });
      } catch (error) {
        if (!this.continueOnFail()) throw error;
        out.push({
          json: { error: (error as Error).message },
          pairedItem: { item: itemIndex },
        });
      }
    }
    return [out];
  }
}
