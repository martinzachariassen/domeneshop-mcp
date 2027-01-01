import { z } from "zod";
import type { DomeneshopClient } from "../../domeneshop/index.js";
import { additive, destructive, readOnly } from "../annotations.js";
import { domainIdField, forwardUrlField, hostField } from "../fields.js";
import { deletedForwardOutput, forwardOutput, replacedForwardOutput } from "../outputs.js";
import type { ToolRegistrar } from "../registry.js";
import { jsonResult, listResult } from "../result.js";
import { toolHandler } from "../tool.js";
import { keepingOldValues } from "../uncertainWrite.js";
import { inTurn } from "../writeQueue.js";

const forwardInput = z.strictObject({
  domain_id: domainIdField,
  host: hostField("the host/subdomain to forward, e.g. 'www' or '@' for the root"),
  url: forwardUrlField,
  frame: z
    .boolean()
    .optional()
    .describe(
      "if true, show the destination in a frame instead of redirecting; " +
        "defaults to false for a new forward and to the stored value when updating",
    ),
});

export function registerForwardTools(server: ToolRegistrar, client: DomeneshopClient): void {
  server.registerTool(
    "list_forwards",
    {
      description: "List all HTTP forwards configured for a domain.",
      inputSchema: z.strictObject({ domain_id: domainIdField }),
      outputSchema: z.object({ forwards: z.array(forwardOutput) }),
      ...readOnly("List HTTP forwards"),
    },
    toolHandler(async ({ domain_id }, { signal }) => {
      const forwards = await client.forwards.list(domain_id, { signal });
      return listResult("forwards", forwards);
    }),
  );

  server.registerTool(
    "get_forward",
    {
      description: "Get the HTTP forward configured for a specific host.",
      inputSchema: z.strictObject({
        domain_id: domainIdField,
        host: hostField(
          "the host/subdomain the forward applies to, e.g. 'www' or '@' for the root",
        ),
      }),
      outputSchema: forwardOutput,
      ...readOnly("Get HTTP forward"),
    },
    toolHandler(async ({ domain_id, host }, { signal }) => {
      const forward = await client.forwards.get(domain_id, host, { signal });
      return jsonResult(forward);
    }),
  );

  server.registerTool(
    "create_forward",
    {
      description:
        "Create a new HTTP forward for a domain. Fails if the host already has a forward or a conflicting A, AAAA, ANAME or CNAME record.",
      inputSchema: forwardInput,
      outputSchema: forwardOutput,
      ...additive("Create HTTP forward"),
    },
    toolHandler(async ({ domain_id, host, url, frame }, { signal }) => {
      return inTurn(client, domain_id, signal, async () => {
        const created = await client.forwards.create(
          domain_id,
          { host, url, frame: frame ?? false },
          { signal },
        );
        return jsonResult(created);
      });
    }),
  );

  server.registerTool(
    "update_forward",
    {
      description:
        "Update an existing HTTP forward for a domain. Returns the forward as updated, with the values it replaced in 'previous'. " +
        "frame keeps its stored value unless given. The host itself cannot be changed: " +
        "to move a forward, delete it and create it again for the new host.",
      inputSchema: forwardInput,
      outputSchema: replacedForwardOutput,
      ...destructive("Update HTTP forward"),
    },
    toolHandler(async ({ domain_id, host, url, frame }, { signal }) => {
      return inTurn(client, domain_id, signal, async () => {
        const previous = await client.forwards.get(domain_id, host, { signal });
        const forward = { host, url, frame: frame ?? previous.frame ?? false };
        const updated = await keepingOldValues(previous, () =>
          client.forwards.update(domain_id, host, forward, { signal }),
        );
        return jsonResult({ ...updated, previous });
      });
    }),
  );

  server.registerTool(
    "delete_forward",
    {
      description:
        "Delete an HTTP forward. Returns the deleted forward in 'deleted', so create_forward can restore it.",
      inputSchema: z.strictObject({
        domain_id: domainIdField,
        host: hostField("the host/subdomain whose forward should be deleted"),
      }),
      outputSchema: deletedForwardOutput,
      ...destructive("Delete HTTP forward"),
    },
    toolHandler(async ({ domain_id, host }, { signal }) => {
      return inTurn(client, domain_id, signal, async () => {
        const deleted = await client.forwards.get(domain_id, host, { signal });
        await keepingOldValues(deleted, () => client.forwards.delete(domain_id, host, { signal }));
        const message = `Forward for host '${host}' deleted from domain ${String(domain_id)}.`;
        return jsonResult({ message, deleted });
      });
    }),
  );
}
