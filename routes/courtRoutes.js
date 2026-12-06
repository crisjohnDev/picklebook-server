
const express = require("express");
const router = express.Router();

const {
    getCourts,
    getCourtById,
    createCourt,
    updateCourt,
    updateCourtStatus
} = require("../controllers/courtController");

const { protect, authorize } = require("../middleware/authMiddleware");

// All routes require authentication
router.use(protect);

// Admin, staff, and customers can view courts
router.get("/", authorize("admin", "staff", "customer"), getCourts);
router.get("/:id", authorize("admin", "staff", "customer"), getCourtById);

// Only admins can modify court records
router.post("/", authorize("admin"), createCourt);
router.put("/:id", authorize("admin"), updateCourt);
router.patch("/:id/status", authorize("admin"), updateCourtStatus);

module.exports = router;
