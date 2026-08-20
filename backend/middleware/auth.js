// Authentication Middleware - Protects routes
const jwt = require('jsonwebtoken');

const authMiddleware = (req, res, next) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');

    if (!token) {
      return res.status(401).json({ message: 'No token, authorization denied' });
    }

    // JWT_SECRET must be configured. If missing, return a clear error.
    if (!process.env.JWT_SECRET) {
      return res.status(500).json({ message: 'Server misconfiguration: JWT_SECRET is not set' });
    }

const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    let message = 'Token is not valid';
    if (error?.name === 'JsonWebTokenError') {
      message = 'Invalid token. Please log in again.';
    } else if (error?.name === 'TokenExpiredError') {
      message = 'Your session has expired. Please log in again.';
    } else if (error?.name === 'NotBeforeError') {
      message = 'Token is not active yet. Please log in again.';
    } else if (error?.message) {
      message = error.message;
    }
    res.status(401).json({ message });
  }
};


module.exports = authMiddleware;

