
const mongoose = require("mongoose");

const reservationSchema = new mongoose.Schema(
    {
        // Customer who owns the reservation
        customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: [true, "Customer is required"]
        },

        // Court being reserved
        court: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Court",
            required: [true, "Court is required"]
        },

        // Reservation date
        reservationDate: {
            type: Date,
            required: [true, "Reservation date is required"]
        },

        // Reservation time using 24-hour format (HH:mm)
        startTime: {
            type: String,
            required: [true, "Start time is required"],
            match: [/^([01]\d|2[0-3]):([0-5]\d)$/, "Invalid start time"]
        },

        endTime: {
            type: String,
            required: [true, "End time is required"],
            match: [/^([01]\d|2[0-3]):([0-5]\d)$/, "Invalid end time"]
        },

        // Total reserved hours
        duration: {
            type: Number,
            required: true,
            min: [0.5, "Minimum reservation duration is 30 minutes"]
        },

        // Total reservation amount
        totalAmount: {
            type: Number,
            required: true,
            min: [0, "Total amount cannot be negative"]
        },

        // Reservation status
        status: {
            type: String,
            enum: ["Pending", "Confirmed", "Cancelled", "Completed"],
            default: "Pending"
        },

        // Payment status
        paymentStatus: {
            type: String,
            enum: [
                "Unpaid",
                "Submitted",
                "Paid",
                "Rejected",
                "Refunded"
            ],
            default: "Unpaid"
        },

        // Customer's selected payment method
        paymentMethod: {
            type: String,
            enum: ["GCash", "PNB", "BDO", null],
            default: null
        },

        // Transaction reference number
        paymentReference: {
            type: String,
            trim: true,
            maxlength: 100,
            default: ""
        },

        // Uploaded payment receipt image
        paymentProof: {
            type: String,
            default: ""
        },

        // Date customer submitted payment details
        paymentSubmittedAt: {
            type: Date,
            default: null
        },

        // Date payment was verified
        paymentVerifiedAt: {
            type: Date,
            default: null
        },

        // Administrator or staff member who verified payment
        paymentVerifiedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },

        // Reason payment was rejected
        paymentRejectionReason: {
            type: String,
            trim: true,
            maxlength: 500,
            default: ""
        },

        // Optional reservation notes
        notes: {
            type: String,
            trim: true,
            maxlength: 500,
            default: ""
        },

        // User who created the reservation
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        }
    },
    {
        timestamps: true
    }
);

// Indexes for faster reservation searches
reservationSchema.index({
    court: 1,
    reservationDate: 1,
    status: 1
});

reservationSchema.index({
    customer: 1,
    reservationDate: -1
});

reservationSchema.index({
    paymentStatus: 1,
    createdAt: -1
});

module.exports = mongoose.model("Reservation", reservationSchema);
