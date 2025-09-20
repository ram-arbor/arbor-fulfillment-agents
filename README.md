# SuperArbor Fulfillment Agents

A Mastra-powered fulfillment and sourcing agent system for SuperArbor's home improvement marketplace, powered by Claude Sonnet 4.

## Features

### Fulfillment Agent
- Order status checking
- Shipping information updates
- Return processing
- Intelligent customer service responses

### Sourcing Agent
- Real-time Airtable inventory checking (Phoenix Warehouse)
- **Live distributor research via Parallel.ai** - gets real brand, vendor, and distributor data
- Purchase order creation
- Intelligent sourcing recommendations based on actual inventory data
- **Persistent memory** for learning from past sourcing decisions and customer preferences
- **No mock data** - only provides real information from connected APIs
- **Structured output** - returns standardized JSON with distributors, warehouse status, and analysis

### Vendor Web Research Agent
- **Powered by OpenAI GPT-4o-mini** - efficient reasoning for complex web research tasks
- **Live web browsing via BrowserUse (primary) & BrowserBase (fallback) MCP** - researches distributor websites for product availability
- **Smart browser selection** - prioritizes BrowserUse tools, falls back to BrowserBase for redundancy
- Product availability verification across multiple distributor websites
- Pricing and fulfillment channel extraction (online, ship-to-store, pickup, etc.)
- Location-specific availability checking based on customer location
- Contact information and ordering requirements research
- **Persistent memory** for learning website navigation patterns, search strategies, and optimal browser tool selection
- **Structured output** - returns comprehensive availability data with fulfillment options

## Setup

1. Install dependencies:
```bash
npm install
```

2. Configure your API keys in `.env`:
```
ANTHROPIC_API_KEY=your-anthropic-api-key
OPENAI_API_KEY=your-openai-api-key
AIRTABLE_API_KEY=your-airtable-api-key
PARALLEL_API_KEY=your-parallel-ai-api-key
BROWSERBASE_API_KEY=your-browserbase-api-key
BROWSER_USE_API_KEY=your-browser-use-api-key
```

3. Start the Mastra development server:
```bash
npm run dev
```

4. Access the playground at `http://localhost:4000`

## Available Tools

### Fulfillment Agent Tools:
- `check-order-status` - Look up order status and tracking
- `update-shipping` - Modify shipping details
- `process-return` - Initiate returns

### Sourcing Agent Tools:
- `check-inventory` - Check real-time stock levels via Airtable (Base: app0Mh5vyZZb8ieD0, Table: tblvR5o4ihJuAtg6v)
- `search-distributors` - Research external distributors for products
- `create-purchase-order` - Create POs for distributor orders

### Vendor Web Research Agent Tools:
- `research-vendor-availability` - Research product availability across distributor websites
- BrowserUse MCP tools for primary browser automation (prioritized)
- BrowserBase MCP tools for fallback web browsing and data extraction

## Testing

### Fulfillment Agent Examples:
- "What's the status of order ORD-12345?"
- "I need to change my shipping address for order ORD-67890"
- "I want to return my order ORD-12345"

### Sourcing Agent Examples:
- "Check inventory for Pergo DuraCraft flooring"
- "Where can we source 50 units of Lakeshore Pecan flooring?"
- "Find distributors for HDC EIR Silverton Oak flooring, urgent order"
- "We need 100 units of laminate flooring for a large order"
- "Check stock levels for Quicktile Riverwood tile"
- "What was the last distributor we used for similar flooring products?"
- "Remember that this customer prefers expedited shipping"

### Vendor Web Research Agent Examples:
- "Research availability for Pergo DuraCraft flooring at Home Depot and Lowe's for customer in Atlanta, GA"
- "Check pricing and fulfillment options for HDC EIR Silverton Oak at major distributors for Dallas customer"
- "Find online ordering availability for Quicktile Riverwood tile across distributor websites"
- "Research ship-to-store options for laminate flooring in Phoenix area"
- "Check contractor pricing and account requirements at distributor websites"

### Structured Output Format:
The sourcing agent returns standardized JSON responses:
```json
{
  "list_of_distributors": [
    {
      "name": "Home Depot Pro",
      "leadTime": "3-5 days",
      "minOrderQuantity": 50,
      "reliability": "high",
      "contactInfo": "Contact via Pro desk"
    }
  ],
  "is_in_warehouse": true,
  "warehouse_location": "PHX",
  "sourcing_analysis": {
    "recommendation": "Fulfill from Phoenix warehouse",
    "reasoning": "Product available in sufficient quantity",
    "urgency_assessment": "Standard fulfillment timeline",
    "cost_analysis": "Most cost-effective option",
    "risk_factors": ["None identified"]
  }
}
```