import { createTool } from "@mastra/core/tools";
import { z } from "zod";

export const researchVendorAvailabilityTool = createTool({
  id: "research-vendor-availability",
  description: "Research product availability across distributor websites using web browsing",
  inputSchema: z.object({
    productName: z.string().describe("Name of the product to research"),
    productSpecs: z.string().describe("Product specifications or model number").optional(),
    customerLocation: z.string().describe("Customer location (city, state or zip code)"),
    distributors: z.array(z.object({
      name: z.string().describe("Distributor name"),
      website: z.string().describe("Distributor website URL").optional(),
      searchHints: z.string().describe("Search hints or specific pages to check").optional(),
    })).describe("List of distributors to research"),
    urgency: z.enum(["standard", "urgent", "critical"]).describe("Order urgency level").optional(),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    research_completed: z.boolean(),
    distributors_researched: z.number(),
    research_results: z.array(z.object({
      distributor_name: z.string(),
      website_url: z.string(),
      product_found: z.boolean(),
      availability_status: z.string(),
      pricing_info: z.object({
        price: z.string().optional(),
        currency: z.string().optional(),
        bulk_pricing: z.boolean().optional(),
      }),
      fulfillment_channels: z.array(z.string()),
      lead_time: z.string().optional(),
      minimum_order_quantity: z.number().optional(),
      location_availability: z.object({
        customer_location: z.string(),
        available_in_area: z.boolean(),
        nearest_location: z.string().optional(),
        distance: z.string().optional(),
      }),
      contact_information: z.object({
        phone: z.string().optional(),
        email: z.string().optional(),
        online_ordering: z.boolean(),
        account_required: z.boolean(),
      }),
      additional_notes: z.string().optional(),
    })),
    summary: z.object({
      best_options: z.array(z.string()),
      overall_recommendation: z.string(),
    }),
    error: z.string().optional(),
  }),
  execute: async ({ context }) => {
    const { productName, productSpecs, customerLocation, distributors, urgency } = context;
    
    // BrowserBase is configured via Smithery.ai MCP server

    try {
      // This tool serves as a coordinator - the actual web research will be done
      // by the vendor research agent using BrowserBase MCP tools
      
      // Return a structured response that indicates this tool coordinates with the agent
      return {
        success: true,
        research_completed: false,
        distributors_researched: 0,
        research_results: [],
        summary: {
          best_options: [],
          overall_recommendation: `Research initiated for ${productName}${productSpecs ? ` (${productSpecs})` : ''} across ${distributors.length} distributors for customer in ${customerLocation}. ${urgency ? `Priority: ${urgency}. ` : ''}The vendor research agent will use browser automation to visit each distributor website and gather availability, pricing, and fulfillment information.`
        },
        error: undefined
      };

    } catch (error) {
      console.error("Vendor research coordination error:", error);
      return {
        success: false,
        research_completed: false,
        distributors_researched: 0,
        research_results: [],
        summary: {
          best_options: [],
          overall_recommendation: `Error initiating vendor research: ${error instanceof Error ? error.message : 'Unknown error'}`
        },
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }
});