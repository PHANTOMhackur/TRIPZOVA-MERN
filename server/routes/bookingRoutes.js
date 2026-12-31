const express = require("express");

const authMiddleware = require("../middleware/authMiddleware");

const {
    createBooking,
    getMyBookings,
    getPartnerBookings,
    getBookingById,
    acceptBooking,
    rejectBooking,
    cancelBooking,
    completeBooking,
    updateBooking
} = require("../controllers/bookingController");

const router = express.Router();


// All booking routes require login
router.use(authMiddleware);
const { allow } = require('../v2/session');
const customer = allow('customer','traveller');
const partner = allow('partner');


// Customer
router.post("/", customer, createBooking);
router.get("/my", customer, getMyBookings);


// Partner
router.get("/partner", partner, getPartnerBookings);
router.put("/:id/accept", partner, acceptBooking);
router.put("/:id/reject", partner, rejectBooking);
router.put("/:id/complete", partner, completeBooking);


// Customer cancellation / self-service edit (within 5-minute window)
router.put("/:id/cancel", customer, cancelBooking);
router.put("/:id", customer, updateBooking);


// Customer / Partner / Admin
router.get('/:id', allow('customer','traveller','partner','admin'), getBookingById);


module.exports = router;
