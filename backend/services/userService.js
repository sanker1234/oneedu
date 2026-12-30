const User = require('../models/User');
const jwt = require('jsonwebtoken');

class UserService {
    // Create a new user
    async createUser(userData) {
        const { name, email, password } = userData;
        const normalizedEmail = email.trim();

        // Check if user exists
        const existingUser = await User.findOne({ email: normalizedEmail });
        if (existingUser) {
            const error = new Error('User already exists');
            error.statusCode = 400;
            throw error;
        }

        return User.create({
            name,
            email: normalizedEmail,
            password,
            role: 'user'
        });
    }

    // Authenticate user
    async authenticateUser(email, password) {
        const normalizedEmail = email.trim();
        const user = await User.findOne({ email: normalizedEmail }).select('+password');
        if (!user) {
            throw this.invalidCredentialsError();
        }

        const isMatch = await user.matchPassword(password);
        if (!isMatch) {
            throw this.invalidCredentialsError();
        }

        return user;
    }

    invalidCredentialsError() {
        const error = new Error('Invalid credentials');
        error.code = 'INVALID_CREDENTIALS';
        return error;
    }

    // Generate JWT token
    generateToken(userId) {
        return jwt.sign({ id: userId }, process.env.JWT_SECRET, {
            expiresIn: process.env.JWT_EXPIRE || '30d'
        });
    }

    // Get user by ID
    async getUserById(id) {
        return await User.findById(id);
    }

    // Update user profile
    async updateUserProfile(id, updateData) {
        return await User.findByIdAndUpdate(id, updateData, {
            new: true,
            runValidators: true
        });
    }

    // Get user's resume
    async getUserResume(id) {
        const user = await User.findById(id).select('resume');
        return user.resume || null;
    }

    // Save user's resume
    async saveUserResume(id, resumeData) {
        return await User.findByIdAndUpdate(
            id,
            { resume: resumeData },
            { new: true }
        );
    }
}

module.exports = new UserService();