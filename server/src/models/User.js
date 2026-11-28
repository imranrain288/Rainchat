import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
    {
        username: {
            type: String,
            required: [true, 'Username is required'],
            unique: true,
            trim: true,
            minlength: [3, 'Username must be at least 3 characters'],
            lowercase: true,
            match: [/^[a-zA-Z]+$/, 'Username must contain only letters and no white space or numbers'],
        },
        fullName: {
            type: String,
            required: [true, 'Full name is required'],
            trim: true,
            match: [/^[a-zA-Z]+(?:\s+[a-zA-Z]+)*$/, 'Name must contain only letters'],
        },
        email: {
            type: String,
            required: [true, 'Email is required'],
            unique: true,
            trim: true,
            lowercase: true,
            match: [
                /^[a-zA-Z][a-zA-Z0-9._%+-]*@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/,
                'Email must start with a letter and follow a valid email format',
            ],
        },
        phone: {
            type: String,
            trim: true,
            unique: true,
            sparse: true,
            default: undefined,
        },
        phoneNormalized: {
            type: String,
            trim: true,
            sparse: true,
            index: true,
            default: undefined,
        },
        password: {
            type: String,
            required: [true, 'Password is required'],
            minlength: [6, 'Password must be at least 6 characters'],
        },
        resetPasswordOtp: {
            type: String,
            default: null,
        },
        resetPasswordOtpExpires: {
            type: Date,
            default: null,
        },
        encryptionPublicKey: {
            type: String,
            default: '',
            maxlength: 2048,
        },
        avatar: {
            type: String,
            default: '',
        },
        bio: {
            type: String,
            default: 'Hey there! I am using PulseChat.',
            maxlength: 120,
        },
        status: {
            type: String,
            enum: ['online', 'offline', 'away'],
            default: 'offline',
        },
        displayPreference: {
            type: String,
            enum: ['original', 'devanagari', 'roman', 'english', 'nepali', 'hindi'],
            default: 'original',
        },
        lastSeen: {
            type: Date,
            default: Date.now,
        },
        blockedUsers: [{
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
        }],
        contacts: [{
            name: {
                type: String,
                trim: true,
                maxlength: 80,
                required: true,
            },
            phone: {
                type: String,
                trim: true,
                maxlength: 30,
                default: '',
            },
            phoneNormalized: {
                type: String,
                trim: true,
                default: '',
            },
            email: {
                type: String,
                trim: true,
                lowercase: true,
                default: '',
            },
            linkedUserId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'User',
                default: null,
            },
            invited: {
                type: Boolean,
                default: false,
            },
            createdAt: {
                type: Date,
                default: Date.now,
            },
        }],
    },
    { timestamps: true }
);

export const User = mongoose.model('User', userSchema);
