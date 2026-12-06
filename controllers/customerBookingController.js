
const mongoose = require("mongoose");

const Reservation = require("../models/Reservation");
const Court = require("../models/Court");
const User = require("../models/User");

const {
    getBookingSettings,
    validateBookingRules,
    calculateBookingAmount
} = require("../utils/bookingSettings");

// ==========================================
// DATE AND TIME HELPERS
// ==========================================

const getDateRange = (date) => {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);

    const end = new Date(date);
    end.setHours(23, 59, 59, 999);

    return { start, end };
};

const isValidDateString = (date) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) {
        return false;
    }

    const parsed = new Date(`${date}T00:00:00`);

    return (
        !Number.isNaN(parsed.getTime()) &&
        parsed.getFullYear() === Number(date.slice(0, 4)) &&
        parsed.getMonth() + 1 === Number(date.slice(5, 7)) &&
        parsed.getDate() === Number(date.slice(8, 10))
    );
};

const timeToMinutes = (time) => {
    if (!/^\d{2}:\d{2}$/.test(time || "")) {
        return NaN;
    }

    const [hours, minutes] = time.split(":").map(Number);

    if (
        hours < 0 ||
        hours > 23 ||
        minutes < 0 ||
        minutes > 59
    ) {
        return NaN;
    }

    return hours * 60 + minutes;
};

const minutesToTime = (minutes) => {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;

    return `${String(hours).padStart(2, "0")}:${String(
        remainingMinutes
    ).padStart(2, "0")}`;
};

const getAuthenticatedCustomer = async (req) => {
    const customerId = req.user?._id || req.user?.id;

    if (!customerId || !mongoose.isValidObjectId(customerId)) {
        return null;
    }

    const customer = await User.findById(customerId);

    if (
        !customer ||
        customer.role !== "customer" ||
        customer.isActive === false
    ) {
        return null;
    }

    return customer;
};

const getFacilityDaySettings = (settings, date) => {
    const selectedDate = new Date(`${date}T00:00:00`);

    const dayName = selectedDate.toLocaleDateString("en-US", {
        weekday: "long"
    }).toLowerCase();

    return settings.operatingHours?.find(
        (item) => item.day?.toLowerCase() === dayName
    );
};

const isFacilityOpen = (daySettings) => {
    if (!daySettings) return false;

    if (daySettings.isOpen === false) return false;
    if (daySettings.isClosed === true) return false;
    if (daySettings.open === false) return false;

    return true;
};

const getReservationStatuses = () => [
    "Pending",
    "Confirmed",
    "Completed"
];

// ==========================================
// CHECK RESERVATION OVERLAP
// ==========================================

const hasReservationConflict = async ({
    courtId,
    reservationDate,
    startTime,
    endTime
}) => {
    const { start, end } = getDateRange(reservationDate);

    const conflict = await Reservation.findOne({
        court: courtId,
        reservationDate: {
            $gte: start,
            $lte: end
        },
        status: {
            $in: getReservationStatuses()
        },
        startTime: {
            $lt: endTime
        },
        endTime: {
            $gt: startTime
        }
    });

    return Boolean(conflict);
};

// ==========================================
// GET CUSTOMER AVAILABILITY
// GET /api/reservations/customer/availability
// ==========================================

const getCustomerAvailability = async (req, res) => {
    try {
        const { courtId, date } = req.query;

        if (!courtId || !mongoose.isValidObjectId(courtId)) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid court ID."
            });
        }

        if (!isValidDateString(date)) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid booking date."
            });
        }

        const court = await Court.findOne({
            _id: courtId,
            isActive: true
        });

        if (!court) {
            return res.status(404).json({
                success: false,
                message: "Court not found or currently unavailable."
            });
        }

        const settings = await getBookingSettings();

        const facilityDay = getFacilityDaySettings(settings, date);

        if (!isFacilityOpen(facilityDay)) {
            return res.status(200).json({
                success: true,
                isOpen: false,
                message: "The facility is closed on this date.",
                court,
                slots: [],
                totalSlots: 0,
                availableSlots: 0,
                reservedSlots: 0,
                bookingRules: settings.bookingRules,
                pricing: {
                    peakHours: settings.pricing?.peakHours || []
                }
            });
        }

        // Use the overlapping operating hours of the facility and court.
        const facilityOpening = timeToMinutes(
            facilityDay.openingTime
        );

        const facilityClosing = timeToMinutes(
            facilityDay.closingTime
        );

        const courtOpening = timeToMinutes(court.openingTime);
        const courtClosing = timeToMinutes(court.closingTime);

        if (
            !Number.isFinite(facilityOpening) ||
            !Number.isFinite(facilityClosing) ||
            !Number.isFinite(courtOpening) ||
            !Number.isFinite(courtClosing)
        ) {
            return res.status(500).json({
                success: false,
                message: "Invalid facility or court operating hours."
            });
        }

        const openingMinutes = Math.max(
            facilityOpening,
            courtOpening
        );

        const closingMinutes = Math.min(
            facilityClosing,
            courtClosing
        );

        if (closingMinutes <= openingMinutes) {
            return res.status(200).json({
                success: true,
                isOpen: false,
                message: "The court is not operating during facility hours.",
                court,
                slots: [],
                totalSlots: 0,
                availableSlots: 0,
                reservedSlots: 0,
                bookingRules: settings.bookingRules,
                pricing: {
                    peakHours: settings.pricing?.peakHours || []
                }
            });
        }

        const slotDuration = Number(court.slotDurationMinutes);

        if (!Number.isFinite(slotDuration) || slotDuration <= 0) {
            return res.status(500).json({
                success: false,
                message: "The court has an invalid slot duration."
            });
        }

        const { start, end } = getDateRange(date);

        const reservations = await Reservation.find({
            court: courtId,
            reservationDate: {
                $gte: start,
                $lte: end
            },
            status: {
                $in: getReservationStatuses()
            }
        }).select("startTime endTime status");

        const now = new Date();
        const selectedDate = new Date(`${date}T00:00:00`);

        const isToday =
            selectedDate.getFullYear() === now.getFullYear() &&
            selectedDate.getMonth() === now.getMonth() &&
            selectedDate.getDate() === now.getDate();

        const currentMinutes =
            now.getHours() * 60 + now.getMinutes();

        const slots = [];

        for (
            let minute = openingMinutes;
            minute + slotDuration <= closingMinutes;
            minute += slotDuration
        ) {
            const startTime = minutesToTime(minute);
            const endTime = minutesToTime(minute + slotDuration);

            const isReserved = reservations.some((reservation) => {
                return (
                    reservation.startTime < endTime &&
                    reservation.endTime > startTime
                );
            });

            const isPast = isToday && minute <= currentMinutes;

            let status = "Available";

            if (isPast) {
                status = "Past";
            } else if (isReserved) {
                status = "Reserved";
            }

            slots.push({
                startTime,
                endTime,
                status
            });
        }

        const availableSlots = slots.filter(
            (slot) => slot.status === "Available"
        ).length;

        const reservedSlots = slots.filter(
            (slot) => slot.status === "Reserved"
        ).length;

        return res.status(200).json({
            success: true,
            isOpen: true,
            court,
            date,
            slots,
            totalSlots: slots.length,
            availableSlots,
            reservedSlots,
            bookingRules: settings.bookingRules,
            pricing: {
                currency: settings.pricing?.currency || "PHP",
                defaultHourlyRate:
                    settings.pricing?.defaultHourlyRate || 0,
                peakHours: (settings.pricing?.peakHours || []).filter(
                    (item) => item.isActive !== false
                )
            }
        });

    } catch (error) {
        console.error(
            "Customer availability error:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve court availability.",
            error: error.message
        });
    }
};

// ==========================================
// CREATE CUSTOMER RESERVATION
// POST /api/reservations/customer
// ==========================================

const createCustomerReservation = async (req, res) => {
    try {
        const {
            courtId,
            reservationDate,
            startTime,
            endTime,
            notes
        } = req.body;

        // Validate required fields.
        if (
            !courtId ||
            !reservationDate ||
            !startTime ||
            !endTime
        ) {
            return res.status(400).json({
                success: false,
                message: "Please complete all required booking information."
            });
        }

        if (!mongoose.isValidObjectId(courtId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid court ID."
            });
        }

        if (!isValidDateString(reservationDate)) {
            return res.status(400).json({
                success: false,
                message: "Invalid reservation date."
            });
        }

        const startMinutes = timeToMinutes(startTime);
        const endMinutes = timeToMinutes(endTime);

        if (
            !Number.isFinite(startMinutes) ||
            !Number.isFinite(endMinutes) ||
            endMinutes <= startMinutes
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid reservation time."
            });
        }

        // Get authenticated customer.
        const customer = await getAuthenticatedCustomer(req);

        if (!customer) {
            return res.status(403).json({
                success: false,
                message: "Only active customer accounts can make reservations."
            });
        }

        // Get active court.
        const court = await Court.findOne({
            _id: courtId,
            isActive: true
        });

        if (!court) {
            return res.status(404).json({
                success: false,
                message: "Court not found or currently unavailable."
            });
        }

        // Load booking settings.
        const settings = await getBookingSettings();

        // Validate booking rules using the existing helper.
        const validation = validateBookingRules({
            reservationDate,
            startTime,
            endTime,
            court,
            settings
        });

        if (
            validation &&
            (
                validation.valid === false ||
                validation.isValid === false
            )
        ) {
            return res.status(400).json({
                success: false,
                message: validation.message || "Booking rules validation failed."
            });
        }

        // Ensure the selected start time aligns with court slots.
        const slotDuration = Number(court.slotDurationMinutes);
        const courtOpening = timeToMinutes(court.openingTime);

        if (
            !Number.isFinite(slotDuration) ||
            slotDuration <= 0 ||
            (startMinutes - courtOpening) % slotDuration !== 0
        ) {
            return res.status(400).json({
                success: false,
                message: "The selected start time does not match the court's slot schedule."
            });
        }

        if (
            (endMinutes - startMinutes) % slotDuration !== 0
        ) {
            return res.status(400).json({
                success: false,
                message: "The selected duration does not match the court's slot schedule."
            });
        }

        // Check for overlapping reservations.
        const conflict = await hasReservationConflict({
            courtId,
            reservationDate,
            startTime,
            endTime
        });

        if (conflict) {
            return res.status(409).json({
                success: false,
                message: "This time slot has already been reserved. Please select another time."
            });
        }

        // Calculate price using existing peak-hour pricing logic.
        const totalAmount = calculateBookingAmount({
            startTime,
            endTime,
            court,
            settings
        });

        const duration = (endMinutes - startMinutes) / 60;

        // Create reservation.
        const reservation = await Reservation.create({
            customer: customer._id,
            court: court._id,
            reservationDate: new Date(`${reservationDate}T00:00:00`),
            startTime,
            endTime,
            duration,
            totalAmount,
            status: "Pending",
            paymentStatus: "Unpaid",
            notes: notes || "",
            createdBy: customer._id
        });

        const populatedReservation = await Reservation.findById(
            reservation._id
        )
            .populate("customer", "fullName username phone")
            .populate("court")
            .populate("createdBy", "fullName username");

        return res.status(201).json({
            success: true,
            message: "Your court reservation was created successfully.",
            reservation: populatedReservation
        });

    } catch (error) {
        console.error(
            "Customer reservation error:",
            error
        );

        return res.status(500).json({
            success: false,
            message: error.message || "Unable to create your reservation."
        });
    }
};


// ==========================================
// SUBMIT CUSTOMER PAYMENT
// POST /api/reservations/customer/:id/payment
// ==========================================

const submitCustomerPayment = async (req, res) => {
    try {
        const { id } = req.params;
        const { paymentMethod, paymentReference } = req.body;

        const allowedMethods = ["GCash", "PNB", "BDO"];

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid reservation ID."
            });
        }

        if (!allowedMethods.includes(paymentMethod)) {
            return res.status(400).json({
                success: false,
                message: "Please select GCash, PNB, or BDO."
            });
        }

        if (!paymentReference || !paymentReference.trim()) {
            return res.status(400).json({
                success: false,
                message: "Please provide your payment reference number."
            });
        }

        // The receipt must come from an upload middleware.
        const paymentProof = req.file?.path || req.file?.filename;

        if (!paymentProof) {
            return res.status(400).json({
                success: false,
                message: "Please upload your payment receipt."
            });
        }

        const customer = await getAuthenticatedCustomer(req);

        if (!customer) {
            return res.status(403).json({
                success: false,
                message: "Only active customer accounts can submit payments."
            });
        }

        // Only allow the owner of the reservation to submit payment.
        const reservation = await Reservation.findOne({
            _id: id,
            customer: customer._id
        });

        if (!reservation) {
            return res.status(404).json({
                success: false,
                message: "Reservation not found."
            });
        }

        if (reservation.status === "Cancelled") {
            return res.status(400).json({
                success: false,
                message: "Payment cannot be submitted for a cancelled reservation."
            });
        }

        if (reservation.paymentStatus === "Paid") {
            return res.status(400).json({
                success: false,
                message: "This reservation has already been paid."
            });
        }

        if (reservation.paymentStatus === "Submitted") {
            return res.status(400).json({
                success: false,
                message: "Your payment is already awaiting verification."
            });
        }

        // Save submitted payment details.
        reservation.paymentMethod = paymentMethod;
        reservation.paymentReference = paymentReference.trim();
        reservation.paymentProof = paymentProof;
        reservation.paymentStatus = "Submitted";
        reservation.paymentSubmittedAt = new Date();
        reservation.paymentVerifiedAt = null;
        reservation.paymentVerifiedBy = null;
        reservation.paymentRejectionReason = "";

        await reservation.save();

        return res.status(200).json({
            success: true,
            message: "Payment submitted successfully. Please wait for verification.",
            reservation
        });

    } catch (error) {
        console.error("Customer payment submission error:", error);

        return res.status(500).json({
            success: false,
            message: error.message || "Unable to submit your payment."
        });
    }
};


// ==========================================
// EXPORT CONTROLLERS
// ==========================================


module.exports = {
    getCustomerAvailability,
    createCustomerReservation,
    submitCustomerPayment
};

