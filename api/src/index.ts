import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { prisma } from './utils/prisma';
import { ensureRedis } from './utils/redis';
import { initCronJobs } from './utils/cron';
import { setupDocumentation } from './docs/api-docs';
import apiRoutes from './routes';

// Load environment variables
dotenv.config();

const app: Express = express();
const PORT = process.env.PORT || 3001;

// Security middleware
app.use(helmet());

// CORS configuration
app.use(cors({
  origin: process.env.NODE_ENV === 'production' 
    ? [process.env.WEB_DOMAIN!]
    : ['http://localhost:3000', 'http://127.0.0.1:3000'],
  credentials: true,
}));

// Logging
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health check endpoint
app.get('/health', async (_req: Request, res: Response) => {
  try {
    // Check database connection
    await prisma.$queryRaw`SELECT 1`;
    
    // Check Redis connection
    await ensureRedis();
    
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      services: {
        database: 'connected',
        redis: 'connected'
      }
    });
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// API Routes
app.use('/api', apiRoutes);

// Setup API Documentation
setupDocumentation(app);

// Root endpoint
app.get('/', (_req: Request, res: Response) => {
  res.json({
    message: 'Verifyd API',
    version: '1.0.0',
    endpoints: {
      health: '/health',
      api: '/api/v1',
      partner: '/api/v1/partner',
      docs: '/api/docs',
      explorer: '/api/explorer'
    }
  });
});

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({
    error: 'Not Found',
    message: `Cannot ${req.method} ${req.originalUrl}`
  });
});

// Global error handler
app.use((err: Error, _req: Request, res: Response) => {
  console.error('Unhandled error:', err);
  
  res.status(500).json({
    error: 'Internal Server Error',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong'
  });
});

// Start server
async function startServer() {
  try {
    // Initialize Redis connection
    await ensureRedis();
    console.log('✅ Redis connected');
    
    // Test database connection
    await prisma.$connect();
    console.log('✅ Database connected');
    
    app.listen(PORT, () => {
      console.log(`🚀 Verifyd API server running on port ${PORT}`);
      console.log(`📖 Health check: http://localhost:${PORT}/health`);
      console.log(`🔗 API info: http://localhost:${PORT}/api/v1`);
      console.log(`🤝 Partner API: http://localhost:${PORT}/api/v1/partner`);
      console.log(`👤 Identity API: http://localhost:${PORT}/api/v1/identity`);
      console.log(`📚 API Documentation: http://localhost:${PORT}/api/docs`);
      console.log(`🔍 API Explorer: http://localhost:${PORT}/api/explorer`);
      
      // Initialize cron jobs after server starts (unless disabled)
      const disableCronJobs = process.env.DISABLE_CRON_JOBS === 'true';
      if (disableCronJobs) {
        console.log('⏸️  Cron jobs disabled (DISABLE_CRON_JOBS=true) - assuming separate worker process');
      } else {
        console.log('⏰ Initializing cron jobs in API process...');
        initCronJobs();
      }
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

// Only start server if this file is run directly
if (require.main === module) {
  startServer();
}

export { app, prisma };
