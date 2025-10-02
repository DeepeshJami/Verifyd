/**
 * Simple test script to verify Module 17 documentation functionality
 */

import express from 'express';
import { setupDocumentation } from './docs/api-docs';

const app = express();
const PORT = 3333;

// Setup documentation routes
setupDocumentation(app);

// Simple test endpoint
app.get('/', (_req, res) => {
  res.json({
    message: 'Module 17 Documentation Test Server',
    endpoints: {
      docs: '/api/docs',
      explorer: '/api/explorer', 
      json: '/api/docs.json'
    }
  });
});

app.listen(PORT, () => {
  console.log('🧪 Module 17 Test Server running on port', PORT);
  console.log('📚 Documentation: http://localhost:' + PORT + '/api/docs');
  console.log('🔍 Explorer: http://localhost:' + PORT + '/api/explorer');
  console.log('📄 JSON Spec: http://localhost:' + PORT + '/api/docs.json');
});
