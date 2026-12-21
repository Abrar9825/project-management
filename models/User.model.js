const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const UserSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, 'Please add a name'],
        trim: true,
        maxlength: [50, 'Name cannot be more than 50 characters']
    },
    email: {
        type: String,
        required: [true, 'Please add an email'],
        unique: true,
        lowercase: true,
        match: [
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
            'Please add a valid email'
        ]
    },
    password: {
        type: String,
        required: [true, 'Please add a password'],
        minlength: [8, 'Password must be at least 8 characters'],
        select: false
    },
    role: {
        type: String,
        enum: ['admin', 'subadmin', 'developer', 'client'],
        default: 'developer'
    },
    avatar: {
        type: String,
        default: ''
    },
    phone: {
        type: String,
        default: ''
    },
    designation: {
        type: String,
        default: ''
    },
    skills: [{
        type: String
    }],
    hourRate: {
        type: Number,
        default: 0,
        min: 0
    },
    tokenVersion: {
        type: Number,
        default: 0,
        select: false
    },
    mustChangePassword: { type: Boolean, default: false },
    temporaryPasswordExpires: { type: Date, select: false },
    passwordResetToken: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    isActive: {
        type: Boolean,
        default: true
    },
    canDelete: {
        type: Boolean,
        default: true
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    lastLogin: {
        type: Date
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Encrypt password using bcrypt
UserSchema.pre('save', async function() {
    if (!this.isModified('password')) {
        return;
    }
    if (Buffer.byteLength(this.password, 'utf8') > 72) {
        const error = new Error('Password must be no more than 72 UTF-8 bytes');
        error.statusCode = 400;
        throw error;
    }
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
});

// Sign JWT and return
UserSchema.methods.getSignedJwtToken = function() {
    return jwt.sign({ id: this._id, version: this.tokenVersion || 0 }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRE || '7d',
        algorithm: 'HS256'
    });
};

// Match user entered password to hashed password in database
UserSchema.methods.matchPassword = async function(enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
};

// Get user initials
UserSchema.virtual('initials').get(function() {
    return this.name
        .split(' ')
        .map(n => n[0])
        .join('')
        .toUpperCase();
});

UserSchema.virtual('hourlyRate').get(function() {
    return this.hourRate;
}).set(function(value) {
    this.hourRate = value;
});

const hidePrivateFields = (document, value) => {
    delete value.password;
    delete value.tokenVersion;
    delete value.passwordResetToken;
    delete value.passwordResetExpires;
    return value;
};

UserSchema.set('toJSON', { virtuals: true, transform: hidePrivateFields });
UserSchema.set('toObject', { virtuals: true, transform: hidePrivateFields });
UserSchema.index({ createdBy: 1, role: 1 });
UserSchema.index({ role: 1, isActive: 1, name: 1 });

module.exports = mongoose.model('User', UserSchema);
