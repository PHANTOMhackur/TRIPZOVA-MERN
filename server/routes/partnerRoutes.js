const express = require("express");

const authMiddleware = require("../middleware/authMiddleware");
const partnerMiddleware = require("../middleware/partnerMiddleware");
const vehicleImageUpload = require("../middleware/vehicleImageUpload");
const { uploadVehicleImage } = require("../controllers/uploadController");

const {
    getMyProfile,
    updateMyProfile,
    getMyVehicles,
    getMyVehicleById,
    addVehicle,
    updateVehicle,
    updateVehicleAvailability,
    deleteVehicle
} = require("../controllers/partnerController");

const {
    getPartnerDashboard
} = require("../controllers/partnerDashboardController");


const router = express.Router();


// =====================================================
// AUTHENTICATION
// =====================================================

router.use(authMiddleware);
router.use(partnerMiddleware);
router.use((req,res,next) => req.path === '/profile' ? next() : require('../v2/session').allow('partner')(req,res,next));


// =====================================================
// PARTNER DASHBOARD
// =====================================================

router.get(
    "/dashboard",
    getPartnerDashboard
);


// =====================================================
// PROFILE
// =====================================================

router.get(
    "/profile",
    getMyProfile
);

router.put(
    "/profile",
    updateMyProfile
);


// =====================================================
// VEHICLE IMAGE UPLOAD
// =====================================================

router.post(
    "/uploads/vehicle-image",
    vehicleImageUpload,
    uploadVehicleImage
);


// =====================================================
// VEHICLES
// =====================================================

router.get(
    "/vehicles",
    getMyVehicles
);

router.get(
    "/vehicles/:id",
    getMyVehicleById
);

router.post(
    "/vehicles",
    addVehicle
);

router.put(
    "/vehicles/:id",
    updateVehicle
);

router.patch(
    "/vehicles/:id/availability",
    updateVehicleAvailability
);

router.delete(
    "/vehicles/:id",
    deleteVehicle
);


module.exports = router;
