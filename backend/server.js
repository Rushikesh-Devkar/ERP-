// Simple School ERP System - Main Server File
const dns = require('dns');
dns.setServers(['1.1.1.1', '8.8.8.8']);
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');

dotenv.config();

const app = express();

// ============================================================
// MIDDLEWARE
// ============================================================

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ============================================================
// SERVE FRONTEND STATIC FILES
// ============================================================

app.use(express.static(path.join(__dirname, '../frontend')));
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// ============================================================
// API ROUTES
// ============================================================

// Never let the browser cache API responses (was causing 304s that
// served stale data after creates/updates).
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});

app.use('/api/auth', require('./routes/auth'));

app.use('/api/students', require('./routes/students'));

app.use('/api/staff', require('./routes/staff'));

app.use('/api/messages', require('./routes/messages'));

app.use('/api/principal', require('./routes/principal'));

app.use('/api/admin', require('./routes/admin'));

app.use('/api/admin', require('./routes/adminExtended'));



app.use('/api/school', require('./routes/school'));

app.use('/api/admissions', require('./routes/admissions'));

app.use('/api', require('./routes/attendanceRoutes'));

app.use('/api/announcements', require('./routes/announcements'));

app.use('/api', require('./routes/staffClassroomRoutes'));

// ============================================================
// ID CARD ROUTES
// ============================================================

const idCardRoutes = require('./routes/idCardRoutes');

app.use('/api/admin/id-cards', idCardRoutes);

// ============================================================
// HOME ROUTE
// ============================================================

app.get('/', (req, res) => {
  res.sendFile(
    path.join(__dirname, '../frontend/index.html')
  );
});

// ============================================================
// STAFF ROUTES
// ============================================================

app.get('/staff', (req, res) => {
  res.sendFile(
    path.join(
      __dirname,
      '../frontend/dashboards/staff-directory.html'
    )
  );
});

app.get('/staff/add', (req, res) => {
  res.sendFile(
    path.join(
      __dirname,
      '../frontend/dashboards/add-staff.html'
    )
  );
});

app.get('/staff/:id', (req, res) => {
  res.sendFile(
    path.join(
      __dirname,
      '../frontend/dashboards/staff-profile.html'
    )
  );
});

// ============================================================
// TEACHER ROUTES
// ============================================================

app.get('/teachers', (req, res) => {
  res.sendFile(
    path.join(
      __dirname,
      '../frontend/dashboards/teachers.html'
    )
  );
});

app.get('/teachers/:id', (req, res) => {
  res.sendFile(
    path.join(
      __dirname,
      '../frontend/dashboards/teacher-profile.html'
    )
  );
});

// ============================================================
// FRONTEND FALLBACK
// ============================================================

app.get('*', (req, res) => {
  res.sendFile(
    path.join(__dirname, '../frontend/index.html')
  );
});

// ============================================================
// MONGODB CONNECTION
// ============================================================

const MONGODB_URI =
  process.env.MONGODB_URI ||
  'mongodb://localhost:27017/school-erp';

mongoose
  .connect(MONGODB_URI)
  .then(() => {
    console.log('✅ MongoDB Connected');
  })
  .catch((err) => {
    console.error(
      '❌ MongoDB Connection Error:',
      err.message
    );
  });

// ============================================================
// ERROR HANDLER
// ============================================================

app.use((err, req, res, next) => {
  console.error('❌ Server Error:', err);

  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error'
  });
});

// ============================================================
// START SERVER
// ============================================================

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log('==========================================');
  console.log('🚀 School ERP Server Started');
  console.log(`📱 Frontend: http://localhost:${PORT}`);
  console.log(`🔗 API:      http://localhost:${PORT}/api`);
  console.log(`🪪 ID Cards: http://localhost:${PORT}/api/admin/id-cards`);
  console.log('==========================================');
});

// ============================================================
// EXPORT APP
// ============================================================

module.exports = app;