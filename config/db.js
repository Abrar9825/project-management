const mongoose = require('mongoose');

const connectDB = async () => {
    try {
        const mongoURI = process.env.MONGODB_URI || 'mongodb://localhost:27017/projectcontrol';
        
        await mongoose.connect(mongoURI, { serverSelectionTimeoutMS: 10000 });
        
        console.log('MongoDB connected');
        return mongoose.connection;
    } catch (err) {
        throw new Error('MongoDB connection failed', { cause: err });
    }
};

module.exports = connectDB;
