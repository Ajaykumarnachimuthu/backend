const jwt = require('jsonwebtoken');

// Enhanced authenticateToken middleware with better error responses
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ 
      error: 'Access token required',
      message: 'Please provide a valid authentication token' 
    });
  }

  jwt.verify(token, process.env.JWT_SECRET || 'fallback_secret', (err, user) => {
    if (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(403).json({ 
          error: 'Token expired',
          message: 'Your session has expired. Please log in again.' 
        });
      }
      
      if (err.name === 'JsonWebTokenError') {
        return res.status(403).json({ 
          error: 'Invalid token',
          message: 'The provided token is invalid.' 
        });
      }
      
      return res.status(403).json({ 
        error: 'Token verification failed',
        message: 'Failed to verify authentication token.' 
      });
    }
    
    req.user = user;
    next();
  });
};

// Enhanced optionalAuth middleware
const optionalAuth = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (token) {
    jwt.verify(token, process.env.JWT_SECRET || 'fallback_secret', (err, user) => {
      if (!err) {
        req.user = user;
        req.isAuthenticated = true;
      } else {
        req.isAuthenticated = false;
      }
      next();
    });
  } else {
    req.isAuthenticated = false;
    next();
  }
};

// Admin role middleware (optional addition)
const requireAdmin = (req, res, next) => {
  authenticateToken(req, res, () => {
    // This assumes your user object has a 'role' property
    if (req.user && req.user.role === 'admin') {
      next();
    } else {
      res.status(403).json({ 
        error: 'Admin access required',
        message: 'This action requires administrator privileges.' 
      });
    }
  });
};

// Middleware to attach user to response locals for views (optional)
const attachUserToLocals = (req, res, next) => {
  if (req.user) {
    res.locals.user = req.user;
  }
  next();
};

module.exports = { 
  authenticateToken, 
  optionalAuth, 
  requireAdmin, 
  attachUserToLocals 
};