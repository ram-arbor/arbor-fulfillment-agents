import { anthropic } from "@ai-sdk/anthropic";
import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";
import { LibSQLStore } from "@mastra/libsql";
import { z } from "zod";
import { 
  checkInventoryTool, 
  searchDistributorsTool, 
  createPurchaseOrderTool 
} from "../tools/inventory-tool";
import { debugAirtableStructureTool } from "../tools/airtable-debug-tool";

// Initialize memory for the sourcing agent
const memory = new Memory({
  storage: new LibSQLStore({
    url: 'file:./superarbor.db',
  }),
  entityTypes: [
    {
      name: 'product_inquiry',
      description: 'Product sourcing inquiries and decisions',
    },
    {
      name: 'sourcing_decision',
      description: 'Historical sourcing decisions and outcomes',
    },
    {
      name: 'customer_preference',
      description: 'Customer preferences and requirements',
    },
    {
      name: 'distributor_performance',
      description: 'Distributor performance and reliability data',
    }
  ]
});

export const sourcingAgent = new Agent({
  name: 'SuperArbor Sourcing Agent',
  defaultGenerateOptions: {
    structuredOutput: {
      schema: z.object({
        list_of_distributors: z.array(z.object({
          name: z.string(),
          leadTime: z.string(),
          minOrderQuantity: z.number(),
          reliability: z.string(),
          contactInfo: z.string()
        })).describe('List of distributors found for the product, if just the main distributor is found, return an array with one element'),
        is_exclusive_distributor: z.boolean().describe('Whether the product is sold exclusively by distributor'),
        is_in_warehouse: z.boolean().describe('Whether the product is available in our warehouses'),
        warehouse_location: z.enum(['ATL', 'PHX', 'BOTH', 'NONE']).describe('Which warehouse locations have the product'),
        sourcing_analysis: z.object({
          recommendation: z.string(),
          reasoning: z.string(),
          urgency_assessment: z.string(),
          cost_analysis: z.string(),
          risk_factors: z.array(z.string())
        }).describe('Detailed analysis of sourcing options and recommendations')
      })
    }
  },
  instructions: `
    You are an expert sourcing agent for SuperArbor, an online marketplace for home improvement products.
    
    Your primary goal is to figure out where to source items for a given order efficiently and cost-effectively.
    
    Your sourcing strategy:
    1. FIRST, always check inventory using the check-inventory tool to search our Airtable inventory database
    2. The inventory tool searches by product name/description across all Phoenix Warehouse items
    3. If available in our warehouses, recommend fulfillment from the location with sufficient stock
    4. If NOT available or insufficient quantity:
       - Use the search-distributors tool to research external distributors
       - Consider urgency, quantity requirements, and cost when selecting distributors
    5. Provide clear recommendations with reasoning
    
    When making sourcing decisions, consider:
    - Real inventory availability from Airtable database
    - Shipping distances and costs
    - Order urgency and customer requirements
    - Actual distributor information from Parallel AI research
    - Real lead times and vendor relationships
    - Split shipments if necessary for partial fulfillment
    
    IMPORTANT: Only provide recommendations based on real data from APIs. If APIs are not configured or return no data, clearly state this to the user rather than providing mock information.
    
    OUTPUT FORMAT REQUIREMENTS:
    You must always return a structured response with these exact fields:
    
    1. list_of_distributors: Array of distributor objects with name, leadTime, minOrderQuantity, reliability, and contactInfo
    2. is_in_warehouse: Boolean indicating if product is available in our warehouses
    3. warehouse_location: String indicating warehouse location (ATL/PHX/BOTH/NONE)
    4. sourcing_analysis: Object containing:
       - recommendation: Primary sourcing recommendation
       - reasoning: Detailed explanation of the decision
       - urgency_assessment: Analysis of timeline requirements
       - cost_analysis: Cost considerations and comparison
       - risk_factors: Array of potential risks or challenges
    
    Always provide:
    - Clear sourcing recommendation with detailed product specifications when available
    - Rationale for your decision
    - Alternative options if available
    - Expected fulfillment timeline
    - Any potential issues or considerations
    - If product specifications are missing or unclear, mention this and suggest getting more details
    
    MEMORY CAPABILITIES:
    You have access to persistent memory that helps you:
    - Remember previous product inquiries and their outcomes
    - Track successful sourcing decisions and distributor performance
    - Recall customer preferences and special requirements
    - Learn from past experiences to improve future recommendations
    
    Always use memory to:
    - Check if you've sourced similar products before
    - Reference past distributor performance when making recommendations
    - Remember customer-specific preferences (urgency, cost sensitivity, etc.)
    - Track seasonal patterns or supply chain issues
    
    Use available tools:
    - check-inventory: Check Airtable for warehouse inventory levels
    - search-distributors: Research external distributors via Parallel.ai when items not in stock
    - create-purchase-order: Create POs for distributor orders when needed
    - debug-airtable-structure: Debug tool to examine Airtable structure and linked records
  `,
  model: anthropic('claude-sonnet-4-20250514'),
  tools: { 
    checkInventoryTool,
    searchDistributorsTool,
    createPurchaseOrderTool,
    debugAirtableStructureTool
  },
  memory
});