const { v2: cloudinary } = require('cloudinary');

function hasCloudinaryConfig(e = process.env) {
  return Boolean(
    e.CLOUDINARY_CLOUD_NAME &&
    e.CLOUDINARY_API_KEY &&
    e.CLOUDINARY_API_SECRET
  );
}

function configureCloudinary(e = process.env) {
  if (!hasCloudinaryConfig(e)) {
    return false;
  }

  cloudinary.config({
    cloud_name: e.CLOUDINARY_CLOUD_NAME,
    api_key: e.CLOUDINARY_API_KEY,
    api_secret: e.CLOUDINARY_API_SECRET,
    secure: true
  });

  return true;
}

module.exports = {
  cloudinary,
  configureCloudinary,
  hasCloudinaryConfig
};
