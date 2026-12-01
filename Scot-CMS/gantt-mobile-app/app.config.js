// app.config.js
// Extends app.json and automatically injects Android google-services.json for Firebase Cloud Messaging (FCM)
// closed-app & lock-screen push notifications from either EAS File Env (GOOGLE_SERVICES_JSON) or local file.
const fs = require('fs');
const path = require('path');
const appJson = require('./app.json');

module.exports = () => {
  const base = appJson.expo || {};
  const localGoogleServices = path.join(__dirname, 'google-services.json');
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ||
    (fs.existsSync(localGoogleServices) ? './google-services.json' : undefined);

  return {
    ...base,
    android: {
      ...(base.android || {}),
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
  };
};
