const express = require('express');
const cors = require('cors');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

// Security: Validate essential environment variables
const requiredEnvVars = ['JWT_SECRET', 'DB_HOST', 'DB_USER', 'DB_NAME'];
const missingEnvVars = requiredEnvVars.filter(varName => !process.env[varName]);

if (missingEnvVars.length > 0) {
  console.error('❌ Missing required environment variables:', missingEnvVars.join(', '));
  console.log('💡 Please check your .env file configuration');
  process.exit(1);
}

// Security: Warn if using default JWT secret
if (process.env.JWT_SECRET === 'your_super_secret_jwt_key_here_make_it_very_long_and_secure') {
  console.warn('⚠️  WARNING: You are using the default JWT secret. Please change it in production!');
}

// Import database connection
const db = require('./config/database');

// Import routes
const postRoutes = require('./routes/posts');
const authRoutes = require('./routes/auth');
const aiRoutes = require("./routes/ai");
const userRoutes = require('./routes/users'); // ✅ only once

// Enhanced CORS configuration
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'X-Requested-With']
}));

// Security headers middleware
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  next();
});

// Middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request logging middleware
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path} - IP: ${req.ip}`);
  next();
});

// Test database connection
async function testConnection() {
  try {
    const connection = await db.getConnection();
    console.log('✅ Connected to MySQL database as id ' + connection.threadId);
    console.log(`📊 Database: ${process.env.DB_NAME}@${process.env.DB_HOST}`);
    connection.release();
  } catch (err) {
    console.error('❌ Database connection failed: ' + err.message);
    console.log('💡 Make sure MySQL is running on localhost:3306');
    console.log('💡 Verify credentials in your .env file');
    console.log('💡 Check if database "blog_db" exists');
    throw err;
  }
}

// Initialize server
async function initializeServer() {
  try {
    // Test database connection first
    await testConnection();

    // Routes
    app.use('/api/posts', postRoutes);
    app.use('/api/auth', authRoutes);
    app.use('/api/ai', aiRoutes);
    app.use('/api/users', userRoutes);

    // Health check endpoint
    app.get('/api/health', async (req, res) => {
      try {
        const [rows] = await db.execute('SELECT 1 as test');
        const dbStats = await db.execute('SELECT COUNT(*) as post_count FROM posts');
        
        res.json({ 
          status: 'OK', 
          database: 'Connected',
          timestamp: new Date().toISOString(),
          uptime: process.uptime(),
          environment: process.env.NODE_ENV || 'development',
          database_stats: {
            connection: 'active',
            post_count: dbStats[0][0]?.post_count || 0
          }
        });
      } catch (error) {
        res.status(500).json({ 
          status: 'Error', 
          database: 'Disconnected',
          error: error.message,
          timestamp: new Date().toISOString()
        });
      }
    });

    // Basic route
    app.get('/', (req, res) => {
      res.json({ 
        message: 'Blog API is running!',
        version: '1.0.0',
        endpoints: {
          health: '/api/health',
          posts: '/api/posts',
          auth: '/api/auth',
          ai: '/api/ai',
          users: '/api/users'
        }
      });
    });

    // API info endpoint
    app.get('/api', (req, res) => {
      res.json({
        name: 'Blog Backend API',
        version: '1.0.0',
        description: 'A complete blog platform with AI features',
        database: {
          status: 'connected',
          name: process.env.DB_NAME,
          host: process.env.DB_HOST
        },
        endpoints: {
          posts: {
            getAll: 'GET /api/posts',
            create: 'POST /api/posts',
            getSingle: 'GET /api/posts/:id',
            update: 'PUT /api/posts/:id',
            delete: 'DELETE /api/posts/:id'
          },
          auth: {
            register: 'POST /api/auth/register',
            login: 'POST /api/auth/login',
            profile: 'GET /api/auth/profile'
          },
          ai: 'POST /api/ai/generate',
          users: 'GET /api/users'
        }
      });
    });

    // 404 handler
    app.use('*', (req, res) => {
      res.status(404).json({ 
        error: 'Endpoint not found',
        path: req.originalUrl,
        method: req.method,
        timestamp: new Date().toISOString(),
        suggestion: 'Visit /api for available endpoints'
      });
    });

    // Error handling middleware
    app.use((err, req, res, next) => {
      console.error('🚨 Server error:', err);
      const errorMessage = process.env.NODE_ENV === 'development' 
        ? err.message 
        : 'Something went wrong. Please try again later.';
      
      res.status(err.status || 500).json({ 
        error: 'Internal server error',
        message: errorMessage,
        timestamp: new Date().toISOString(),
        ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
      });
    });

    // Start server
    const server = app.listen(PORT, '0.0.0.0', () => {
      console.log('\n' + '='.repeat(60));
      console.log('🚀 Blog Backend Server successfully started!');
      console.log(`📍 Port: ${PORT}`);
      console.log(`🌐 Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`🗄️  Database: ${process.env.DB_NAME}@${process.env.DB_HOST}`);
      console.log(`🏥 Health check: http://localhost:${PORT}/api/health`);
      console.log(`📚 API docs: http://localhost:${PORT}/api`);
      console.log('='.repeat(60) + '\n');
    });

    // Graceful shutdown
    const gracefulShutdown = (signal) => {
      console.log(`\n🛑 Received ${signal}. Shutting down gracefully...`);
      server.close(() => {
        console.log('✅ HTTP server closed');
        db.end(() => {
          console.log('✅ Database connections closed');
          process.exit(0);
        });
      });

      setTimeout(() => {
        console.log('⚠️  Forcing shutdown...');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

  } catch (error) {
    console.error('❌ Failed to initialize server:', error.message);
    process.exit(1);
  }
}

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  console.error('💥 Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('💥 Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

// Initialize the server
initializeServer();
