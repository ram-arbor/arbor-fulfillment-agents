import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import Airtable from 'airtable';

// Initialize Airtable
const AIRTABLE_API_KEY = process.env.AIRTABLE_API_KEY;
const BASE_ID = 'app0Mh5vyZZb8ieD0';

// Configure Airtable if API key is available
let base: any = null;
if (AIRTABLE_API_KEY) {
  Airtable.configure({
    apiKey: AIRTABLE_API_KEY
  });
  base = Airtable.base(BASE_ID);
}

export const debugAirtableStructureTool = createTool({
  id: "debug-airtable-structure",
  description: "Debug Airtable base structure to understand table and field relationships",
  inputSchema: z.object({
    tableId: z.string().describe("Table ID to examine").optional(),
    recordId: z.string().describe("Specific record ID to examine").optional(),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    data: z.record(z.any()),
    error: z.string().optional(),
  }),
  execute: async ({ context }) => {
    const { tableId = 'tblvR5o4ihJuAtg6v', recordId } = context;
    
    if (!base) {
      return {
        success: false,
        data: {},
        error: "Airtable API key not configured"
      };
    }

    try {
      if (recordId) {
        // Examine a specific record
        const record = await base(tableId).find(recordId);
        return {
          success: true,
          data: {
            recordId: record.getId(),
            fields: record.fields,
            fieldTypes: Object.keys(record.fields).reduce((acc, key) => {
              const value = record.fields[key];
              acc[key] = {
                type: Array.isArray(value) ? 'array' : typeof value,
                value: value,
                isLinkedRecord: Array.isArray(value) && value.length > 0 && typeof value[0] === 'string' && value[0].startsWith('rec')
              };
              return acc;
            }, {} as any)
          }
        };
      } else {
        // Get sample records from the table
        const records = await base(tableId).select({
          maxRecords: 3
        }).all();

        const sampleData = records.map(record => ({
          recordId: record.getId(),
          fields: record.fields,
          fieldTypes: Object.keys(record.fields).reduce((acc, key) => {
            const value = record.fields[key];
            acc[key] = {
              type: Array.isArray(value) ? 'array' : typeof value,
              value: value,
              isLinkedRecord: Array.isArray(value) && value.length > 0 && typeof value[0] === 'string' && value[0].startsWith('rec')
            };
            return acc;
          }, {} as any)
        }));

        return {
          success: true,
          data: {
            tableId,
            recordCount: records.length,
            sampleRecords: sampleData,
            availableFields: records.length > 0 ? Object.keys(records[0].fields) : [],
            linkedFields: records.length > 0 ? Object.keys(records[0].fields).filter(key => {
              const value = records[0].fields[key];
              return Array.isArray(value) && value.length > 0 && typeof value[0] === 'string' && value[0].startsWith('rec');
            }) : []
          }
        };
      }
    } catch (error) {
      return {
        success: false,
        data: {},
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }
});