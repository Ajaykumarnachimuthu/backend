const mysql = require('mysql2');

// Create a connection pool instead of single connection
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'blog_db',
  port: process.env.DB_PORT || 3306,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  acquireTimeout: 60000, // 60 seconds
  timeout: 60000, // 60 seconds
});

// Get a promise-based interface
const promisePool = pool.promise();

// Test connection
pool.getConnection((err, connection) => {
  if (err) {
    console.error('Database connection failed:', err.message);
    console.log('Please check:');
    console.log('1. Is MySQL running? (sudo service mysql start)');
    console.log('2. Are credentials correct in .env file?');
    console.log('3. Does blog_db database exist?');
  } else {
    console.log('Connected to MySQL database');
    connection.release();
  }
});

// Handle pool errors
pool.on('error', (err) => {
  console.error('Database pool error:', err);
});


module.exports = pool.promise();