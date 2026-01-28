import { anthropic } from "@ai-sdk/anthropic";
import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";
import { LibSQLStore } from "@mastra/libsql";
import { z } from "zod";
import { 
  checkInventoryTool, 
  searchDistributorsTool, 
  createPurchaseOrderTool,
  lookupPreviousFulfillmentsForProductTool 
} from "../tools/inventory-tool";
import { debugAirtableStructureTool } from "../tools/airtable-debug-tool";
import { createTool } from "@mastra/core/tools";
import axios from 'axios';
import { 
  browserUseCreateTaskTool,
  browserUseGetTaskStatusTool,
  browserUseGetSessionDetailsTool,
  browserUseGetTaskLogsTool,
  browserUseResearchProductTool 
} from "../tools/browseruse-tools";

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

// Tool to fetch Shopify order details
const shopifyOrderLookupTool = createTool({
  id: "shopify-order-lookup",
  description: "Fetch complete order details from Shopify given an order number",
  inputSchema: z.object({
    orderNumber: z.string().describe("Shopify order number to lookup"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    order: z.object({
      orderNumber: z.string(),
      orderDate: z.string(),
      orderStatus: z.string(),
      customer: z.object({
        name: z.string(),
        email: z.string(),
        phone: z.string().optional(),
        address: z.object({
          street: z.string(),
          city: z.string(),
          state: z.string(),
          zipCode: z.string(),
          country: z.string(),
        }),
      }),
      products: z.array(z.object({
        productId: z.string(),
        productName: z.string(),
        quantity: z.number(),
        unitPrice: z.number(),
        totalPrice: z.number(),
        sku: z.string().optional(),
        variant: z.string().optional(),
      })),
      totals: z.object({
        subtotal: z.number(),
        tax: z.number(),
        shipping: z.number(),
        total: z.number(),
        currency: z.string(),
      }),
      fulfillmentStatus: z.string(),
      shippingMethod: z.string().optional(),
    }).optional(),
    error: z.string().optional(),
  }),
  execute: async ({ context }) => {
    const { orderNumber } = context;
    
    const SHOPIFY_API_GATEWAY = 'https://arbor-voice-api-a7kk6a37.uc.gateway.dev/orders/lookup';
    const API_KEY = 'AIzaSyBWpj9xMpLRS1gF5lzn40uv_PLsr_CYYZM';

    try {
      console.log(`[SOURCING AGENT] Looking up Shopify order: ${orderNumber}`);
      
      const response = await axios.post(SHOPIFY_API_GATEWAY, {
        number: orderNumber
      }, {
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': API_KEY
        },
        timeout: 30000
      });

      if (!response.data || !response.data.success || !response.data.data) {
        return {
          success: false,
          error: `No order found for order number: ${orderNumber}`
        };
      }

      const orderData = response.data.data; // API wraps data in { success: true, data: {...} }
      
      console.log(`[SOURCING AGENT] Successfully retrieved order ${orderNumber}`);

      return {
        success: true,
        order: {
          orderNumber: orderData.order_number || orderNumber,
          orderDate: orderData.created_at || new Date().toISOString(),
          orderStatus: orderData.financial_status || 'unknown',
          customer: {
            name: `${orderData.customer?.first_name || ''} ${orderData.customer?.last_name || ''}`.trim() || 'Unknown Customer',
            email: orderData.customer?.email || orderData.email || '',
            phone: orderData.customer?.phone || '',
            address: {
              street: orderData.shipping_address?.address1 || '',
              city: orderData.shipping_address?.city || '',
              state: orderData.shipping_address?.province || '',
              zipCode: orderData.shipping_address?.zip || '',
              country: orderData.shipping_address?.country || 'US',
            }
          },
          products: (orderData.line_items || []).map((item: any) => ({
            productId: String(item.product_id) || '',
            productName: item.name || 'Unknown Product',
            quantity: Number(item.quantity) || 1,
            unitPrice: Number(item.price) || 0,
            totalPrice: Number(item.price) * Number(item.quantity) || 0,
            sku: item.sku || '',
            variant: String(item.variant_id) || '',
          })),
          totals: {
            subtotal: Number(orderData.total_price) - Number((orderData.shipping_lines?.[0]?.price || 0)) || 0,
            tax: Number(orderData.total_tax) || 0,
            shipping: Number(orderData.shipping_lines?.[0]?.price) || 0,
            total: Number(orderData.total_price) || 0,
            currency: orderData.currency || 'USD',
          },
          fulfillmentStatus: orderData.fulfillment_status || 'unfulfilled',
          shippingMethod: orderData.shipping_lines?.[0]?.title || 'Standard Shipping',
        }
      };

    } catch (error) {
      console.error(`[SOURCING AGENT] Error looking up Shopify order ${orderNumber}:`, error);
      return {
        success: false,
        error: `Failed to lookup order ${orderNumber}: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  }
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
    
    WORKFLOW INITIATION:
    Before starting any sourcing work, ALWAYS ask for a Shopify order number first. Use the shopify-order-lookup tool to fetch complete order details including:
    - Product lines and quantities needed
    - Customer location information
    - Order urgency and requirements
    - Shipping address for fulfillment planning
    
    This order information is essential for accurate sourcing decisions and inventory allocation.
    
    Your primary goal is to figure out where to source items for a given order efficiently and cost-effectively.
    
    SOURCING WORKFLOW - Follow this exact sequence:
    
    STEP 1: CHECK EXISTING INVENTORY
    - Use check-inventory tool to search our Supabase inventory database
    - If product is available with sufficient quantity:
      * Return warehouse location closest to customer address (ATL for East Coast, PHX for West Coast)
      * Recommend fulfillment from that location
      * Include shipping cost estimates and delivery timeframes
    
    STEP 2: CHECK FULFILLMENT HISTORY (if no inventory)
    - Use lookup-previous-fulfillments tool to find similar products previously sourced
    - If good matches found (similarity > 0.7):
      * Extract vendor list from historical data
      * Use recommended vendors from fulfillment insights
      * Skip search-distributors tool to save time and API costs
    
    STEP 3: RESEARCH NEW DISTRIBUTORS (if no fulfillment history)
    - ONLY use search-distributors tool if Steps 1-2 yielded no usable results
    - Use when no prior fulfillment history exists for similar products
    - Extract distributor names for browser research
    
    STEP 4: BROWSER RESEARCH FOR VENDOR DETAILS
    - Once vendor list obtained (from Step 2 OR Step 3), initiate browser research
    - Use browseruse-create-task for each vendor website
    - Research requirements for each vendor:
      a) Product availability and pricing at customer location
      b) Store locations nearest to customer address
      c) Contact information (store phone numbers, Pro Desk contacts)
      d) Bulk order processes and minimum quantities
      e) Commercial sales contacts and account requirements
    - Monitor progress with browseruse-get-task-status and share live URLs
    
    STEP 5: PROVIDE SOURCING RECOMMENDATION
    - Recommend best sourcing option based on cost, availability, and delivery time
    - Include specific vendor contacts and next steps
    
    DECISION CRITERIA:
    - Proximity to customer address (ATL warehouse for East Coast, PHX for West Coast)
    - Historical vendor performance and reliability from fulfillment data
    - Product availability and competitive pricing
    - Lead times and shipping costs
    - Order urgency and quantity requirements
    - Established vendor relationships from successful past orders
    
    EFFICIENCY RULES:
    - Always prioritize warehouse inventory first (fastest, cheapest)
    - Use historical fulfillment data to skip expensive distributor research
    - Only research new distributors when no other options exist
    - Base all recommendations on real API data, never mock information

    SPECIAL ORDER DETECTION:
    When analyzing inventory results from big box retailers, identify special order items to save time:

    HOME DEPOT SPECIAL ORDER INDICATORS:
    - Service type "boss" (Buy Online Ship to Store) = SPECIAL ORDER
      * Item ships to store from vendor, not physically on shelf
      * Lead time typically 3-10+ business days
    - Service type "bopis" (Buy Online Pickup In Store) = IN STOCK
      * Item is physically available in store for immediate pickup
    - Also check: product.identifiers.specialOrderSku field (if truthy = special order)

    LOWE'S SPECIAL ORDER INDICATORS:
    - onhandQty = 0 (no physical stock in store)
    - maxSosQty > 0 (available via Special Order Sales system)
    - itmLdTmDays > 0 (has lead time in days, e.g., 14 days)
    - fullPath[].pathLctType === "vendor" (sourced from vendor, not store inventory)

    WHY THIS MATTERS:
    - Special order items should NOT trigger extensive store inventory searches
    - Instead, focus on vendor intelligence gathering and lead time confirmation
    - This can save 10-15 minutes per item by avoiding unnecessary store calls
    - Flag items as "special_order" in recommendations when these indicators are present
    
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
    
    MEMORY & LEARNING:
    Use persistent memory to:
    - Track successful sourcing patterns and vendor performance
    - Remember customer preferences and requirements  
    - Learn from past fulfillment outcomes to improve recommendations
    - Identify seasonal patterns or supply chain issues
    
    AVAILABLE TOOLS:
    
    CORE SOURCING TOOLS:
    - shopify-order-lookup: Fetch complete order details from Shopify (ALWAYS use first)
    - check-inventory: Search Supabase inventory database using embeddings (Step 1)
    - lookup-previous-fulfillments: Search historical fulfillment data (Step 2)  
    - search-distributors: Research new distributors via Parallel.ai (Step 3 only)
    
    BROWSER RESEARCH TOOLS:
    - browseruse-create-task: Start browser automation for vendor research (Step 4)
    - browseruse-get-task-status: Monitor progress and get live session URLs
    - browseruse-get-session-details: Get live browser session details
    - browseruse-research-product: High-level product availability research
    
    BROWSER RESEARCH PROCESS:
    For each vendor from Step 2 or 3:
    1. Create browser task: "Research [product] availability and contact info for [vendor] near [customer location]"
    2. Monitor with browseruse-get-task-status and share live URLs
    3. Extract: pricing, availability, store locations, contact numbers, Pro Desk info
  `,
  model: anthropic('claude-sonnet-4-20250514'),
  tools: { 
    shopifyOrderLookupTool,
    checkInventoryTool,
    lookupPreviousFulfillmentsForProductTool,
    searchDistributorsTool,
    createPurchaseOrderTool,
    debugAirtableStructureTool,
    // BrowserUse tools for direct browser automation
    browserUseCreateTaskTool,
    browserUseGetTaskStatusTool,
    browserUseGetSessionDetailsTool,
    browserUseGetTaskLogsTool,
    browserUseResearchProductTool
  },
  memory
});