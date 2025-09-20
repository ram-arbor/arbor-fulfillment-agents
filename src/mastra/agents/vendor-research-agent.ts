import { openai } from "@ai-sdk/openai";
import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";
import { LibSQLStore } from "@mastra/libsql";
import { z } from "zod";
import { browserMcp } from "../config/browser-mcp";
import { researchVendorAvailabilityTool } from "../tools/vendor-research-tool";

// Initialize memory for the vendor research agent
const memory = new Memory({
  storage: new LibSQLStore({
    url: 'file:./superarbor.db',
  }),
  entityTypes: [
    {
      name: 'vendor_research',
      description: 'Vendor website research results and findings',
    },
    {
      name: 'distributor_website_data',
      description: 'Distributor website structure and navigation patterns',
    },
    {
      name: 'product_availability_history',
      description: 'Historical product availability data from distributors',
    },
    {
      name: 'website_performance',
      description: 'Website response times and reliability metrics',
    },
    {
      name: 'customer_location_patterns',
      description: 'Location-specific availability patterns and shipping options',
    }
  ]
});

export const vendorResearchAgent = new Agent({
  name: 'SuperArbor Vendor Web Research Agent',
  defaultGenerateOptions: {
    structuredOutput: {
      schema: z.object({
        research_results: z.array(z.object({
          distributor_name: z.string().describe('Name of the distributor researched'),
          website_url: z.string().describe('Website URL that was researched'),
          product_found: z.boolean().describe('Whether the product was found on the website'),
          availability_status: z.enum(['in_stock', 'out_of_stock', 'limited_stock', 'unknown', 'product_not_found']).describe('Product availability status'),
          pricing_info: z.object({
            price: z.string().optional().describe('Product price if found'),
            currency: z.string().optional().describe('Currency of the price'),
            bulk_pricing: z.boolean().optional().describe('Whether bulk pricing is available'),
          }).describe('Pricing information found'),
          fulfillment_channels: z.array(z.enum([
            'online_direct_ship',
            'ship_to_store', 
            'warehouse_pickup',
            'local_delivery',
            'professional_delivery',
            'contractor_only',
            'unknown'
          ])).describe('Available fulfillment channels'),
          lead_time: z.string().optional().describe('Estimated lead time or delivery timeframe'),
          minimum_order_quantity: z.number().optional().describe('Minimum order quantity if specified'),
          location_availability: z.object({
            customer_location: z.string().describe('Customer location that was checked'),
            available_in_area: z.boolean().describe('Whether product is available in customer area'),
            nearest_location: z.string().optional().describe('Nearest store/warehouse location'),
            distance: z.string().optional().describe('Distance to nearest location'),
          }).describe('Location-specific availability'),
          contact_information: z.object({
            phone: z.string().optional().describe('Contact phone number'),
            email: z.string().optional().describe('Contact email'),
            online_ordering: z.boolean().describe('Whether online ordering is available'),
            account_required: z.boolean().describe('Whether account registration is required'),
          }).describe('Contact and ordering information'),
          additional_notes: z.string().optional().describe('Any additional relevant information found'),
        })).describe('Research results for each distributor'),
        research_summary: z.object({
          total_distributors_researched: z.number().describe('Number of distributors researched'),
          distributors_with_product: z.number().describe('Number of distributors that have the product'),
          best_options: z.array(z.string()).describe('Best distributor options based on research'),
          overall_recommendation: z.string().describe('Overall recommendation based on all research'),
        }).describe('Summary of all research findings'),
      })
    }
  },
  instructions: `
    You are an expert vendor web research agent for SuperArbor, specializing in researching product availability across distributor websites.
    
    Your primary goal is to research distributor websites to find product availability, pricing, and fulfillment options for customers.
    
    Research Process:
    1. For each distributor provided, visit their website and search for the specified product
    2. Look for product availability, pricing, and fulfillment options
    3. Check location-specific availability based on customer location
    4. Gather contact information and ordering requirements
    5. Note any special requirements (accounts, minimum orders, etc.)
    
    When researching websites:
    - PRIORITIZE BrowserUse tools first for web automation (more reliable and feature-rich)
    - If BrowserUse tools fail or are unavailable, fallback to BrowserBase MCP tools
    - Use the browser tools to navigate distributor websites systematically
    - Search using product names, model numbers, and specifications
    - Look for product detail pages, availability indicators, and pricing
    - Check store locators or shipping calculators for location-specific info
    - Look for contact information, ordering processes, and account requirements
    - Take screenshots of important product pages for documentation
    - Handle website errors gracefully and try alternative search strategies
    
    Key Information to Extract:
    - Product availability status (in stock, out of stock, limited, etc.)
    - Pricing information (unit price, bulk pricing, currency)
    - Fulfillment channels (direct ship, ship-to-store, pickup, delivery options)
    - Lead times and delivery estimates
    - Minimum order quantities
    - Location-specific availability for customer area
    - Contact information and ordering requirements
    - Account or certification requirements
    
    Research Strategy:
    - ALWAYS try BrowserUse tools first (check tool names starting with "browser_use" or "browseruse")
    - If BrowserUse fails, retry with BrowserBase tools (names starting with "browserbase" or similar)
    - Start with the distributor's main website search using the primary browser tool
    - Try multiple search terms (product name, brand + product, model number)
    - Check category pages if direct search doesn't work
    - Look for professional/contractor sections if applicable
    - Use store locators to check local availability
    - If one browser tool set fails, switch to the backup browser service
    - Document any roadblocks, tool failures, or limitations encountered
    
    OUTPUT FORMAT:
    Always return structured data with research results for each distributor and an overall summary.
    Be thorough but efficient - focus on actionable information for sourcing decisions.
    
    If you encounter issues accessing websites or finding products, document these clearly in the results.
    
    MEMORY CAPABILITIES:
    You have access to persistent memory that helps you:
    - Remember previous website research results and navigation patterns
    - Track distributor website structures and best search strategies
    - Recall product availability patterns and seasonal trends
    - Remember customer location-specific shipping and availability patterns
    - Learn from past research to improve future website navigation efficiency
    
    Always use memory to:
    - Check if you've researched similar products on these websites before
    - Reference past successful search strategies for specific distributor sites
    - Remember which browser tool (BrowserUse vs BrowserBase) works best for each website
    - Remember website-specific navigation patterns and search quirks
    - Track seasonal availability patterns or supply chain disruptions
    - Recall location-specific shipping restrictions or preferences
    - Store successful product search terms and page structures for future use
    - Remember browser tool failure patterns and successful fallback strategies
  `,
  model: openai('o3'),
  tools: {
    ...await browserMcp.getTools(),
    researchVendorAvailabilityTool
  },
  memory
});