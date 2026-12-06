
const express = require("express");
const router = express.Router();

// ==========================================
// CONTROLLERS
// ==========================================

// Admin reservation management
const {
    getReservations,
    getReservationById,
    createReservation,
    updateReservation,
    updateReservationStatus
} = require("../controllers/reservationController");

// Staff walk-in booking
const {
    createWalkInReservation
} = require("../controllers/walkInReservationController");

// Admin and staff scheduling
const {
    getSchedule
} = require("../controllers/scheduleController");

// Customer booking and payment
const {
    getCustomerAvailability,
    createCustomerReservation,
    submitCustomerPayment
} = require("../controllers/customerBookingController");

// ==========================================
// MIDDLEWARE
// ==========================================

const {
    protect,
    authorize
} = require("../middleware/authMiddleware");

// ==========================================
// AUTHENTICATION
// ==========================================

router.use(protect);

// ==========================================
// CALENDAR AND AVAILABILITY
// ==========================================

router.get(
    "/schedule",
    authorize("admin", "staff"),
    getSchedule
);

// ==========================================
// CUSTOMER BOOKING
// ==========================================

router.get(
    "/customer/availability",
    authorize("customer"),
    getCustomerAvailability
);

router.post(
    "/customer",
    authorize("customer"),
    createCustomerReservation
);

// ==========================================
// CUSTOMER PAYMENT
// ==========================================

// POST /api/reservations/customer/:id/payment
// Upload middleware will be added in the next step.
router.post(
    "/customer/:id/payment",
    authorize("customer"),
    submitCustomerPayment
);

// ==========================================
// WALK-IN CUSTOMER BOOKING
// ==========================================

router.post(
    "/walk-in",
    authorize("admin", "staff"),
    createWalkInReservation
);

// ==========================================
// RESERVATION MANAGEMENT
// ADMIN ONLY
// ==========================================

router.get(
    "/",
    authorize("admin"),
    getReservations
);

router.get(
    "/:id",
    authorize("admin"),
    getReservationById
);

router.post(
    "/",
    authorize("admin"),
    createReservation
);

router.put(
    "/:id",
    authorize("admin"),
    updateReservation
);

router.patch(
    "/:id/status",
    authorize("admin"),
    updateReservationStatus
);

// ==========================================
// EXPORT ROUTER
// ==========================================

module.exports = router;
