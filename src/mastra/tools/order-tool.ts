import { createTool } from "@mastra/core/tools";
import { z } from "zod";

export const checkOrderStatusTool = createTool({
  id: "check-order-status",
  description: "Check the status of an order",
  inputSchema: z.object({
    orderId: z.string().describe("The order ID to check status for")
  }),
  outputSchema: z.object({
    status: z.string(),
    estimatedDelivery: z.string().optional(),
    tracking: z.string().optional()
  }),
  execute: async ({ context }) => {
    const { orderId } = context;
    // Simulated order lookup
    const mockOrders: Record<string, any> = {
      "ORD-12345": {
        status: "In Transit",
        estimatedDelivery: "2024-09-21",
        tracking: "TRK-ABC123"
      },
      "ORD-67890": {
        status: "Processing",
        estimatedDelivery: "2024-09-23"
      }
    };

    const order = mockOrders[orderId];
    
    if (!order) {
      return {
        status: "Order not found",
        estimatedDelivery: undefined,
        tracking: undefined
      };
    }

    return order;
  }
});

export const updateShippingTool = createTool({
  id: "update-shipping",
  description: "Update shipping information for an order",
  inputSchema: z.object({
    orderId: z.string().describe("The order ID to update"),
    address: z.string().describe("New shipping address").optional(),
    method: z.enum(["standard", "express", "overnight"]).describe("Shipping method").optional()
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string()
  }),
  execute: async ({ context }) => {
    const { orderId, address, method } = context;
    // Simulated shipping update
    console.log(`Updating order ${orderId}:`, { address, method });
    
    return {
      success: true,
      message: `Order ${orderId} shipping has been updated successfully`
    };
  }
});

export const processReturnTool = createTool({
  id: "process-return",
  description: "Initiate a return process for an order",
  inputSchema: z.object({
    orderId: z.string().describe("The order ID to return"),
    reason: z.string().describe("Reason for return"),
    items: z.array(z.string()).describe("List of items to return").optional()
  }),
  outputSchema: z.object({
    returnId: z.string(),
    status: z.string(),
    instructions: z.string()
  }),
  execute: async ({ context }) => {
    const { orderId, reason, items } = context;
    // Simulated return processing
    const returnId = `RET-${Date.now()}`;
    
    return {
      returnId,
      status: "Return initiated",
      instructions: `Please use the prepaid shipping label sent to your email. Return ID: ${returnId}`
    };
  }
});