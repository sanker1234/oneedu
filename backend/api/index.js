require('dotenv').config();

const mongoose = require('mongoose');
const { createApp } = require('../app');

let cached = global.__oneeduMongoose;
if (!cached) {
  cached = global.__oneeduMongoose = { connection: null, promise: null };
}

const connectDatabase = async () => {
  if (cached.connection) return cached.connection;

  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not configured');
  }

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(process.env.MONGODB_URI, { bufferCommands: false })
      .then((instance) => {
        cached.connection = instance.connection;
        return cached.connection;
      })
      .catch((error) => {
        cached.promise = null;
        throw error;
      });
  }

  cached.connection = await cached.promise;
  return cached.connection;
};

const app = createApp();

module.exports = async (req, res) => {
  try {
    await connectDatabase();
  } catch (error) {
    console.error('MongoDB connection error:', error.message);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ success: false, message: 'Database unavailable' }));
    return;
  }

  return app(req, res);
};
