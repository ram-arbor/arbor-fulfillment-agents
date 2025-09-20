import { MCPClient } from "@mastra/mcp";

export const browserMcp = new MCPClient({
  servers: {
    browserBase: {
      url: new URL("https://server.smithery.ai/@browserbasehq/mcp-browserbase/mcp?api_key=e98c2237-7846-40cf-af3c-17e06f210cc4&profile=practical-leech-qc595K"),
    },
    browserUse: {
      url: new URL("https://api.browser-use.com/mcp/"),
      requestInit: {
        headers: {
          "X-Browser-Use-API-Key": process.env.BROWSER_USE_API_KEY || "Your-API-Key-Here",
        },
      },
    },
  },
});
