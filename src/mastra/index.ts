import { Mastra } from "@mastra/core/mastra";
import { LibSQLStore } from "@mastra/libsql";
import { fulfillmentAgent } from "./agents/fulfillment-agent";
import { sourcingAgent } from "./agents/sourcing-agent";
import { vendorResearchAgent } from "./agents/vendor-research-agent";

export const mastra = new Mastra({
  storage: new LibSQLStore({
    url: 'file:./superarbor.db',
  }),
  agents: { 
    fulfillmentAgent,
    sourcingAgent,
    vendorResearchAgent
  }
});