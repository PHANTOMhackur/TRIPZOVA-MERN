const express = require("express");
const { registerUser } = require("../controllers/userController");

const router = express.Router();

router.post("/register", require('../v2/core').fields('firstName lastName email password phone msg91AccessToken','role city address'), registerUser);

module.exports = router;
