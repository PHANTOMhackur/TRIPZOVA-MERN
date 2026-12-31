const mongoose = require("mongoose");

const bookingSchema = new mongoose.Schema(
    {
        bookingNumber: {
            type: String,
            required: true,
            unique: true,
            trim: true
        },

        customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        partner: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },

        vehicle: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Vehicle",
            default: null
        },

        serviceType: {
            type: String,
            enum: ["tour", "ride"],
            required: true
        },

        serviceName: {
            type: String,
            required: true,
            trim: true
        },

        tripType: {
            type: String,
            enum: ["one_way", "round_trip"],
            default: "one_way"
        },

        pickup: {
            type: String,
            trim: true,
            default: ""
        },

        drop: {
            type: String,
            trim: true,
            default: ""
        },

        travelDate: {
            type: Date,
            required: true
        },

        returnDate: {
            type: Date,
            default: null
        },

        pickupTime: {
            type: String,
            trim: true,
            default: ""
        },

        flightNumber: {
            type: String,
            trim: true,
            default: ""
        },

        guests: {
            type: Number,
            default: 1,
            min: 1
        },

        distanceKm: {
            type: Number,
            min: 0,
            default: 0
        },

        amount: {
            type: Number,
            default: 0,
            min: 0
        },

        pricing: {
            pricePerKm: {
                type: Number,
                min: 0,
                default: 0
            },

            minimumKm: {
                type: Number,
                min: 0,
                default: 0
            },

            billableKm: {
                type: Number,
                min: 0,
                default: 0
            },

            driverAllowance: {
                type: Number,
                min: 0,
                default: 0
            },

            extraCharges: {
                type: Number,
                min: 0,
                default: 0
            }
        },

        // Whether this booking's amount came from a partner's
        // fixed route price or the per-km fallback rate.
        pricingType: {
            type: String,
            enum: ["fixed_route", "per_km"],
            default: "per_km"
        },

        fixedRouteMatched: {
            fromCity: { type: String, default: "" },
            toCity: { type: String, default: "" },
            price: { type: Number, default: 0 }
        },

        // Driver assigned by the partner when confirming the booking
        driver: {
            name: { type: String, default: "", trim: true },
            phone: { type: String, default: "", trim: true },
            assignedAt: { type: Date, default: null }
        },

        // Customer can modify pickup/drop/date/time/guests up until
        // this timestamp (5 minutes after booking creation), as long
        // as the booking is still pending.
        editableUntil: {
            type: Date,
            default: null
        },

        paymentMethod: {
            type: String,
            default: "pending",
            trim: true
        },

        paymentStatus: {
            type: String,
            enum: [
                "pending",
                "unpaid",
                "partially_paid",
                "paid",
                "failed",
                "refunded"
            ],
            default: "pending"
        },

        bookingStatus: {
            type: String,
            enum: [
                "pending",
                "confirmed",
                "rejected",
                "cancelled",
                "completed"
            ],
            default: "pending"
        },

        notes: {
            type: String,
            default: "",
            trim: true
        },

        rejectedReason: {
            type: String,
            default: "",
            trim: true
        },

        cancelledReason: {
            type: String,
            default: "",
            trim: true
        },

        completedAt: {
            type: Date,
            default: null
        }
    },
    {
        timestamps: true
    }
);

bookingSchema.add({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' },
    quoteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Quote' },
    pickupAt: Date, serviceZone: String, dispatchDue: Date, version: {type:Number,default:0},
    state: {type:String,enum:['requested','rejected','held','matching','confirmed','assigned','arrived','in_progress','dropped','completed','cancelled','expired']},
    activeQuote:{type:mongoose.Schema.Types.ObjectId,ref:'Quote'},holdId:mongoose.Schema.Types.ObjectId,
    assignmentId:mongoose.Schema.Types.ObjectId,startedAt:Date,reportedCash:Number,collectedPaise:{type:Number,default:0},
    duePaise:Number, onlinePaidPaise:{type:Number,default:0}, advancePaidPaise:{type:Number,default:0}, reason:String, arrivedAt:Date, dropEvidence:String,
    passengerConsentAt: Date, quoteSnapshot: { type: Object, immutable: true },
    policySnapshot: { type: Object, immutable: true }
});
bookingSchema.index({ quoteId: 1 }, { unique: true, partialFilterExpression: {quoteId:{$type:'objectId'}} });
bookingSchema.index({ customer:1, createdAt:-1, _id:1 });
bookingSchema.index({ branch:1, state:1, pickupAt:1 });
bookingSchema.index({state:1,dispatchDue:1});
bookingSchema.index({ customer: 1 });
bookingSchema.index({ partner: 1 });
bookingSchema.index({partner:1,branch:1,_id:-1});
bookingSchema.index({branch:1,_id:-1});
bookingSchema.index({ vehicle: 1 });
bookingSchema.index({ bookingStatus: 1 });
bookingSchema.index({ travelDate: 1 });

module.exports = mongoose.model("Booking", bookingSchema);
