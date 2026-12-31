'use strict';
/*
 * Owner business answers of 31 Dec 2026, for DEVELOPMENT AND STAGING ONLY.
 * Not live commercial terms: nothing here is loaded by the server, and
 * production values need separate owner approval. Prices are deliberately
 * absent, because partners set them and Admin approves them.
 * Commission, cancellation, cash and settlement answers already live in
 * v2/ownerPolicy.js as the defaults.
 *
 * Print the staging setting:  node config/ownerDraft.js
 */
const VEHICLE_CATEGORIES = [
  ['hatchback', 'Hatchback'], ['sedan', 'Sedan'], ['premium-sedan', 'Premium Sedan'],
  ['compact-suv', 'Compact SUV'], ['suv', 'SUV'], ['muv', 'MUV'], ['luxury', 'Luxury'],
  ['tempo-traveller', 'Tempo Traveller'], ['minibus', 'Minibus'],
].map(([key, label]) => ({ key, label, active: true }));

// `required` blocks approval until each type is approved or Admin records an
// exemption. `vocabulary` holds the "where applicable" documents: they can be
// uploaded, but the reviewer must decide whether they are needed.
const DOCUMENT_POLICY = {
  required: {
    commercial: ['identity-proof', 'business-registration-or-licence', 'pan'],
    driver: ['driving-licence', 'identity-proof', 'profile-photo'],
    vehicle: ['registration-certificate', 'commercial-insurance', 'puc', 'transport-permit'],
  },
  vocabulary: ['gst-registration', 'transport-authorisation', 'bank-verification',
    'commercial-driving-authorisation', 'police-verification', 'fitness-certificate'],
};

if (require.main === module) {
  console.log('# Development/staging only. Not approved for production.');
  console.log('TRIPZOVA_DOCUMENT_POLICY_JSON=' + JSON.stringify(DOCUMENT_POLICY));
}
module.exports = { VEHICLE_CATEGORIES, DOCUMENT_POLICY };
