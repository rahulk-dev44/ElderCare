const express = require('express');
const cors = require('cors');
const routes = require('./routes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '300kb' })); // room for resized profile-photo uploads

app.use('/api', routes);

app.use(notFoundHandler);
app.use(errorHandler); // must be last

module.exports = app;
