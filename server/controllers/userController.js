const { register } = require('./authController');
module.exports.registerUser = (req,res) => register(req,res);
