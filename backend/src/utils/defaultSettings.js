/**
 * Clean Non-Static Initial Admin Settings Object
 */
export const cleanNonStaticSettings = {
  invoiceSender: {
    companyName: "",
    companyTagline: "",
    status: "",
    companyContactPerson: "",
    companyEmail: "",
    companyPhone: "",
    companyGst: "",
    companyPan: "",
    companyLogo: "",
    companyAddress: "",
    signatoryName: "",
    signatoryDesignation: "",
    signatorySeal: ""
  },
  bankDetails: {
    bankName: "",
    accountName: "",
    accountType: "",
    accountNumber: "",
    ifsc: "",
    swiftCode: "",
    status: "",
    branch: "",
    upiId: "",
    qrCode: "",
    bankAddress: ""
  },
  gstSettings: {
    defaultHsn: "",
    defaultGstRate: null,
    defaultTaxType: "",
    enableGst: false,
    lutNumber: ""
  },
  theme: {
    primaryColor: "#7627c4",
    secondaryColor: "#4d33b6",
    mode: "Day",
    type: "Lite",
    showThemeToggle: false,
    headerFont: "Plus Jakarta Sans",
    paragraphFont: "Inter"
  },
  smtp: {
    smtpHost: "",
    smtpPort: "",
    smtpUser: "",
    smtpPass: "",
    smtpFromEmail: "",
    smtpFromName: "",
    smtpEncryption: ""
  },
  msg91: {
    msg91AuthKey: "",
    msg91SenderId: "",
    msg91AppRoute: "",
    msg91TemplateId: "",
    msg91TemplateVariable: "",
    msg91Status: false
  },
  otp: {
    otpLength: "",
    expiryMinutes: null,
    maxResendAttempts: null
  },
  firebase: {
    firebaseApiKey: "",
    firebaseProjectId: "",
    vapidKey: "",
    firebaseAppId: "",
    serviceAccountJson: ""
  },
  mobileapp: {
    mobileAppName: "",
    mobileAppIcon: "",
    mobileBuildVersion: "",
    apkDownloadUrl: "",
    updateEnforcement: false
  },
  navigation: {
    home: false,
    courses: false,
    gallery: false,
    videos: false,
    blogs: false,
    about: false,
    contact: false
  },
  general: {
    logo: "",
    siteName: "",
    siteEmail: "",
    sitePhone: "",
    country: "",
    currency: "",
    timeFormat: "",
    dateFormat: "",
    timezone: "",
    language: "",
    showContactForm: false,
    androidAppUrl: "",
    iosAppUrl: "",
    macAppUrl: "",
    windowsAppUrl: ""
  },
  social: {
    instagramUrl: "",
    facebookUrl: "",
    linkedinUrl: "",
    twitterUrl: "",
    whatsappNumber: "",
    youtubeUrl: ""
  },
  razorpay: {
    razorpayKeyId: "",
    razorpayKeySecret: "",
    razorpayStatus: false,
    enableIosInAppPayment: false,
    enableAndroidInAppPayment: false
  },
  security: {
    devModeProtection: false,
    screenshotProtection: false,
    recaptchaEnabled: false,
    recaptchaSiteKey: "",
    recaptchaSecretKey: ""
  },
  preferences: {
    country: "IN",
    activeBranch: "All Branches",
    themeMode: "light",
    formMode: "all",
    dateRange: {
      mode: "all",
      from: "",
      to: ""
    },
    templateDefault: {
      kind: "invoice",
      selected: "classic",
      byKind: {}
    },
    templateColors: {},
    offerLetterTemplateColors: {}
  }
};

export const SETTING_SECTIONS = Object.keys(cleanNonStaticSettings);
