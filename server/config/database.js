const dns = require("node:dns");
const mongoose = require("mongoose");

// Some Windows/ISP DNS resolvers reject MongoDB Atlas SRV queries even when
// ordinary DNS works. Public resolvers keep Atlas connections reliable.
try {
    if (!process.env.NODE_TEST_CONTEXT && process.env.NODE_ENV !== "test") dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch (error) {
    console.warn('{"event":"database.dns.warning"}');
}

const connectDatabase = async () => {
    if (process.env.NODE_ENV === 'test' || process.env.NODE_TEST_CONTEXT)
        throw Error('Use disposable replica set harness');
    require('./isolation').verify();
    try {
        await mongoose.connect(process.env.MONGO_URI, {
            family: 4,
            autoIndex: process.env.NODE_ENV !== "production"
        });

        console.log("MongoDB connected successfully");
    } catch (error) {
        console.error('{"event":"database.connection.failed"}');
        process.exit(1);
    }
};

module.exports = connectDatabase;
