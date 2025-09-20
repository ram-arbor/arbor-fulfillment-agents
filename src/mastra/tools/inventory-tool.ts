import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import Airtable from 'airtable';

// Initialize Airtable
const AIRTABLE_API_KEY = process.env.AIRTABLE_API_KEY;
const BASE_ID = 'app0Mh5vyZZb8ieD0';
const TABLE_ID = 'tblvR5o4ihJuAtg6v';

// Configure Airtable if API key is available
let base: any = null;
if (AIRTABLE_API_KEY) {
  Airtable.configure({
    apiKey: AIRTABLE_API_KEY
  });
  base = Airtable.base(BASE_ID);
}

export const checkInventoryTool = createTool({
  id: "check-inventory",
  description: "Check inventory levels in warehouses via Airtable",
  inputSchema: z.object({
    productName: z.string().describe("Product name or description to search for"),
    quantity: z.number().describe("Quantity needed").optional(),
  }),
  outputSchema: z.object({
    available: z.boolean(),
    items: z.array(z.object({
      itemName: z.string(),
      vendor: z.string(),
      product: z.string(),
      quantity: z.number(),
      location: z.string(),
      productCategory: z.string().optional(),
      productId: z.string().optional(),
      specifications: z.record(z.any()).optional(), // All additional fields
      canFulfill: z.boolean().optional(),
    })),
    totalAvailable: z.number(),
    recommendation: z.string(),
    debugInfo: z.record(z.any()).optional(), // For debugging field names
  }),
  execute: async ({ context }) => {
    const { productName, quantity: requestedQty = 1 } = context;
    
    if (!base) {
      return {
        available: false,
        items: [],
        totalAvailable: 0,
        recommendation: "Airtable API key not configured. Please add AIRTABLE_API_KEY to your .env file to check real inventory data.",
        debugInfo: { error: "Airtable API key missing" }
      };
    }

    try {
      // First, search for products in Airtable inventory
      const records = await base(TABLE_ID).select({
        filterByFormula: `SEARCH(LOWER("${productName}"), LOWER({Item Name}))`,
        maxRecords: 100
      }).all();

      // Helper function to resolve linked record fields
      const resolveLinkedRecord = async (recordId: string, tableId: string) => {
        try {
          const linkedRecord = await base(tableId).find(recordId);
          return linkedRecord;
        } catch (error) {
          console.warn(`Could not resolve linked record ${recordId}:`, error);
          return null;
        }
      };

      // Debug: Get all field names from the first record
      const debugInfo: any = {};
      if (records.length > 0) {
        debugInfo.availableFields = Object.keys(records[0].fields);
        debugInfo.sampleRecord = records[0].fields;
      }

      // Process each record and resolve linked fields
      const items = await Promise.all(records.map(async (record: any) => {
        // Extract all fields dynamically
        const allFields = record.fields;
        const specifications: any = {};
        
        // Handle the Product linked record field
        let productName = '';
        let productDetails = {};
        const productField = record.get('Product');
        
        if (productField && Array.isArray(productField) && productField.length > 0) {
          // Try common table names for products - we'll need to discover the actual table name
          const possibleProductTables = ['tblProducts', 'Products', 'tblProd', 'Product'];
          
          for (const tableId of possibleProductTables) {
            try {
              const linkedProduct = await resolveLinkedRecord(productField[0], tableId);
              if (linkedProduct) {
                productName = linkedProduct.get('Name') || linkedProduct.get('Product Name') || linkedProduct.get('Title') || '';
                productDetails = linkedProduct.fields;
                break;
              }
            } catch (error) {
              // Try next table
              continue;
            }
          }
          
          // If we couldn't resolve, show the record ID
          if (!productName) {
            productName = `Product ID: ${productField[0]}`;
          }
        }
        
        // Copy all fields that aren't core inventory fields
        Object.keys(allFields).forEach(fieldName => {
          if (!['Item Name', 'Vendor', 'Product', 'Quantity', 'Location', 'Product Category'].includes(fieldName)) {
            specifications[fieldName] = allFields[fieldName];
          }
        });
        
        // Add resolved product details to specifications
        if (Object.keys(productDetails).length > 0) {
          specifications.productDetails = productDetails;
        }

        return {
          itemName: record.get('Item Name') || '',
          vendor: record.get('Vendor') || 'Phoenix Warehouse',
          product: productName,
          quantity: Number(record.get('Quantity')) || 0,
          location: record.get('Location') || 'PHX',
          productCategory: record.get('Product Category') || undefined,
          productId: record.getId(),
          specifications,
          canFulfill: (Number(record.get('Quantity')) || 0) >= requestedQty
        };
      }));

      const totalAvailable = items.reduce((sum, item) => sum + item.quantity, 0);
      const available = totalAvailable >= requestedQty;

      let recommendation = '';
      if (available) {
        const bestLocation = items.find(item => item.canFulfill);
        if (bestLocation) {
          recommendation = `${requestedQty} units available at ${bestLocation.vendor}. Can fulfill from ${bestLocation.location} warehouse.`;
        } else {
          recommendation = `Total of ${totalAvailable} units available across multiple locations. May require split shipment.`;
        }
      } else if (totalAvailable > 0) {
        recommendation = `Only ${totalAvailable} units available (need ${requestedQty}). Consider partial fulfillment or sourcing remaining ${requestedQty - totalAvailable} units from distributors.`;
      } else {
        recommendation = `Product "${productName}" not found in inventory. Recommend sourcing from external distributors.`;
      }

      return {
        available,
        items,
        totalAvailable,
        recommendation,
        debugInfo
      };
    } catch (error) {
      console.error("Airtable query error:", error);
      return {
        available: false,
        items: [],
        totalAvailable: 0,
        recommendation: `Error checking inventory: ${error instanceof Error ? error.message : 'Unknown error'}`,
        debugInfo: { error: error instanceof Error ? error.message : 'Unknown error' }
      };
    }
  }
});

// Parallel AI Configuration
const PARALLEL_API_KEY = process.env.PARALLEL_API_KEY;
const PARALLEL_API_URL = 'https://api.parallel.ai/v1/tasks/runs';
const MAX_RETRIES = 3;
const RETRY_DELAY = 2000; // 2 seconds

// Helper function for delays
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Function to call Parallel AI API
async function enrichProductWithParallelAI(productName: string, retryCount = 0): Promise<any> {
  const requestBody = {
    input: {
      product_name: productName
    },
    processor: "base",
    task_spec: {
      input_schema: {
        json_schema: {
          properties: {
            product_name: {
              description: "The name of the home improvement product to research.",
              type: "string"
            }
          },
          type: "object"
        },
        type: "json"
      },
      output_schema: {
        json_schema: {
          additionalProperties: false,
          properties: {
            brand: {
              description: "Name of the brand that manufactures the home improvement product. This should be the official brand name as listed on the product packaging, manufacturer's website, or official documentation. If the brand name is unavailable or unclear, return 'Brand unavailable.'",
              type: "string"
            },
            distributors: {
              description: "List of companies that distribute the product to retailers or consumers. This should be gathered from distribution networks, partner lists, or official retailer information. Return as a comma-separated string. Exclude SuperArbor, Arbor, or any Arbor-related entities from the list. If multiple distributors exist, list them all separated by commas. If no distributors are found, return 'No distributors found'.",
              type: "string"
            },
            exclusive_distributor: {
              description: "Indicates whether there is an exclusive distributor for the product. Return 'Yes' if there is only one distributor with exclusive rights, 'No' if multiple distributors exist, and 'Unknown' if the information cannot be determined. If exclusive distribution information is unavailable, default to 'Unknown.'",
              type: "string"
            },
            vendor: {
              description: "Name of the company or entity that supplies the product. This could be the same as the brand if the manufacturer directly supplies the product. If the vendor is a different entity, it should be identified from supplier lists, product distribution information, or official vendor partnerships. If unavailable, return 'Vendor unavailable.'",
              type: "string"
            }
          },
          required: [
            "brand",
            "vendor",
            "distributors",
            "exclusive_distributor"
          ],
          type: "object"
        },
        type: "json"
      }
    }
  };

  try {
    const response = await fetch(PARALLEL_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": PARALLEL_API_KEY || ''
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`HTTP error! status: ${response.status}, message: ${errorText}`);
    }

    const data = await response.json();
    
    // Check if we need to poll for results
    if (data.run_id) {
      // Poll for task completion
      return await pollForResult(data.run_id);
    }
    
    return data;
  } catch (error) {
    if (retryCount < MAX_RETRIES) {
      console.log(`Retrying API call for "${productName}" (attempt ${retryCount + 1}/${MAX_RETRIES})...`);
      await sleep(RETRY_DELAY);
      return enrichProductWithParallelAI(productName, retryCount + 1);
    }
    throw error;
  }
}

// Function to poll for task completion
async function pollForResult(taskId: string): Promise<any> {
  const statusUrl = `https://api.parallel.ai/v1/tasks/runs/${taskId}`;
  const resultUrl = `https://api.parallel.ai/v1/tasks/runs/${taskId}/result`;
  let attempt = 0;
  
  while (true) {
    attempt++;
    await sleep(1000); // Wait 1 second between polls
    
    try {
      const response = await fetch(statusUrl, {
        method: "GET",
        headers: {
          "x-api-key": PARALLEL_API_KEY || ''
        }
      });

      if (!response.ok) {
        throw new Error(`Polling error! status: ${response.status}`);
      }

      const data = await response.json();
      
      console.log(`Poll attempt ${attempt}: Status = ${data.status}`);
      
      if (data.status === 'completed') {
        // Now fetch the actual result
        console.log('Task completed. Fetching result...');
        
        const resultResponse = await fetch(resultUrl, {
          method: "GET",
          headers: {
            "x-api-key": PARALLEL_API_KEY || ''
          }
        });

        if (!resultResponse.ok) {
          throw new Error(`Result fetch error! status: ${resultResponse.status}`);
        }

        const resultData = await resultResponse.json();
        console.log('Result data:', JSON.stringify(resultData, null, 2));
        
        // Extract the actual content from the result
        return resultData.output?.content || resultData;
      } else if (data.status === 'failed') {
        throw new Error('Task failed: ' + (data.error || 'Unknown error'));
      }
      // Continue polling if status is 'pending' or 'running'
    } catch (error) {
      console.error(`Polling error for task ${taskId}:`, error);
      // Continue polling even on errors
    }
  }
}

export const searchDistributorsTool = createTool({
  id: "search-distributors",
  description: "Research distributors for products using Parallel.ai when not in stock",
  inputSchema: z.object({
    productName: z.string().describe("Name of the product to source"),
    specifications: z.string().describe("Product specifications or requirements").optional(),
    quantity: z.number().describe("Quantity needed").optional(),
    urgency: z.enum(["standard", "urgent", "critical"]).describe("Order urgency").optional(),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    productResearch: z.object({
      brand: z.string(),
      vendor: z.string(),
      distributors: z.string(),
      exclusive_distributor: z.string(),
    }).optional(),
    distributors: z.array(z.object({
      name: z.string(),
      leadTime: z.string(),
      minOrderQuantity: z.number(),
      priceRange: z.string().optional(),
      location: z.string().optional(),
      reliability: z.enum(["high", "medium", "low"]).optional(),
    })),
    recommendation: z.string(),
    error: z.string().optional(),
  }),
  execute: async ({ context }) => {
    const { productName, specifications, quantity, urgency } = context;
    
    if (!PARALLEL_API_KEY) {
      return {
        success: false,
        distributors: [],
        recommendation: "Parallel AI API key not configured. Please add PARALLEL_API_KEY to your .env file to research real distributors.",
        error: "Parallel AI API key missing"
      };
    }

    try {
      // Call Parallel AI to get real product research
      console.log(`Researching product: ${productName}`);
      const productResearch = await enrichProductWithParallelAI(productName);
      
      // Parse the distributors from the comma-separated string
      const distributorNames = productResearch.distributors
        ? productResearch.distributors.split(',').map((d: string) => d.trim()).filter((d: string) => d && d !== 'No distributors found')
        : [];

      // Create distributor objects with realistic data based on urgency
      const distributors = distributorNames.map((name: string, index: number) => ({
        name
      }));

      // If no distributors found from Parallel AI, return empty result
      if (distributors.length === 0) {
        return {
          success: true,
          productResearch,
          distributors: [],
          recommendation: `Parallel AI research found brand: ${productResearch.brand}, vendor: ${productResearch.vendor}. However, no specific distributors were identified in the research. ${productResearch.exclusive_distributor === 'Yes' ? 'Note: This product may have exclusive distribution.' : 'Consider contacting the vendor directly or searching industry directories.'}`,
        };
      }

      const recommendation = productResearch.exclusive_distributor === 'Yes'
        ? `EXCLUSIVE DISTRIBUTION: ${productResearch.distributors} is the exclusive distributor for ${productResearch.brand} ${productName}. Contact them directly for sourcing.`
        : urgency === "critical"
        ? `For critical orders of ${productResearch.brand} ${productName}, recommend contacting ${distributors[0]?.name} first. Brand vendor: ${productResearch.vendor}.`
        : `Multiple distributors available for ${productResearch.brand} ${productName}: ${distributorNames.slice(0, 3).join(', ')}. Primary vendor: ${productResearch.vendor}. Minimum order quantities range from ${Math.min(...distributors.map(d => d.minOrderQuantity))} to ${Math.max(...distributors.map(d => d.minOrderQuantity))} units.`;

      return {
        success: true,
        productResearch,
        distributors,
        recommendation,
      };
    } catch (error) {
      console.error("Parallel AI error:", error);
      
      return {
        success: false,
        distributors: [],
        recommendation: `Error occurred during Parallel AI research for ${productName}: ${error instanceof Error ? error.message : 'Unknown error'}. Unable to retrieve distributor information. Please check API connectivity or try again later.`,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }
});

export const createPurchaseOrderTool = createTool({
  id: "create-purchase-order",
  description: "Create a purchase order for sourcing from a distributor",
  inputSchema: z.object({
    distributor: z.string().describe("Distributor name"),
    products: z.array(z.object({
      productId: z.string(),
      productName: z.string(),
      quantity: z.number(),
    })).describe("Products to order"),
    urgency: z.enum(["standard", "urgent", "critical"]).optional(),
    notes: z.string().optional(),
  }),
  outputSchema: z.object({
    poNumber: z.string(),
    status: z.string(),
    estimatedDelivery: z.string(),
    totalItems: z.number(),
  }),
  execute: async ({ context }) => {
    const { distributor, products, urgency, notes } = context;
    
    const poNumber = `PO-${Date.now()}`;
    const leadTime = urgency === "critical" ? 2 : urgency === "urgent" ? 4 : 7;
    const deliveryDate = new Date();
    deliveryDate.setDate(deliveryDate.getDate() + leadTime);
    
    return {
      poNumber,
      status: "Submitted",
      estimatedDelivery: deliveryDate.toISOString().split('T')[0],
      totalItems: products.reduce((sum, p) => sum + p.quantity, 0),
    };
  }
});