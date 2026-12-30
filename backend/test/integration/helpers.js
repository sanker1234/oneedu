const request = require('supertest');
const jwt = require('jsonwebtoken');
const { getTestApp } = require('./testDatabase');

const api = () => request(getTestApp());

const createToken = (user, options = {}) => jwt.sign(
    { id: user._id },
    process.env.JWT_SECRET,
    { expiresIn: '1h', ...options }
);

const authHeader = (user, options = {}) => ({
    Authorization: `Bearer ${createToken(user, options)}`
});

module.exports = { api, authHeader, createToken };
