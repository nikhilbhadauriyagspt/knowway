import { useState, useEffect } from "react";

/**
 * Centralized API Client & Service
 * All frontend components must use this service instead of hardcoding API endpoints.
 */

// Smart API Base URL: Auto-switches between localhost and live Render backend
const isLocal =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname.startsWith("192.168."));

export const API_BASE_URL =
  import.meta.env.VITE_API_URL ||
  (isLocal
    ? "http://localhost:3000/api"
    : "/api");

const LEGACY_PREFIX = ["know", "way"].join("");
const ADMIN_TOKEN_KEY = "skillpreneur_admin_token";
const ADMIN_USER_KEY = "skillpreneur_admin_user";
const USER_TOKEN_KEY = "skillpreneur_user_token";
const USER_DATA_KEY = "skillpreneur_user_data";

// ============================================================
// TOKEN & SESSION HELPERS
// ============================================================

export const getAdminToken = () => {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY) || localStorage.getItem(`${LEGACY_PREFIX}_admin_token`) || "";
  } catch {
    return "";
  }
};

export const getAdminUser = () => {
  try {
    const raw = localStorage.getItem(ADMIN_USER_KEY) || localStorage.getItem(`${LEGACY_PREFIX}_admin_user`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const setAdminSession = (token, admin) => {
  try {
    if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
    if (admin) localStorage.setItem(ADMIN_USER_KEY, JSON.stringify(admin));
  } catch (err) {
    console.error("Failed to save admin session:", err);
  }
};

export const clearAdminSession = () => {
  try {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    localStorage.removeItem(ADMIN_USER_KEY);
    localStorage.removeItem(`${LEGACY_PREFIX}_admin_token`);
    localStorage.removeItem(`${LEGACY_PREFIX}_admin_user`);
  } catch (err) {
    console.error("Failed to clear admin session:", err);
  }
};

export const isAdminAuthenticated = () => {
  return Boolean(getAdminToken());
};

// Student / User Session
export const getUserToken = () => {
  try {
    return localStorage.getItem(USER_TOKEN_KEY) || localStorage.getItem(`${LEGACY_PREFIX}_user_token`) || "";
  } catch {
    return "";
  }
};

export const getUserData = () => {
  try {
    const raw = localStorage.getItem(USER_DATA_KEY) || localStorage.getItem(`${LEGACY_PREFIX}_user_data`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const setUserSession = (token, user) => {
  try {
    if (token) localStorage.setItem(USER_TOKEN_KEY, token);
    if (user) localStorage.setItem(USER_DATA_KEY, JSON.stringify(user));
    window.dispatchEvent(new Event("skillpreneur_auth_change"));
  } catch (err) {
    console.error("Failed to save user session:", err);
  }
};

export const clearUserSession = () => {
  try {
    localStorage.removeItem(USER_TOKEN_KEY);
    localStorage.removeItem(USER_DATA_KEY);
    localStorage.removeItem(`${LEGACY_PREFIX}_user_token`);
    localStorage.removeItem(`${LEGACY_PREFIX}_user_data`);
    sessionStorage.removeItem("skillpreneur_affiliate_active_tab");
    sessionStorage.removeItem("skillpreneur_affiliate_lb_period");
    sessionStorage.removeItem("skillpreneur_student_active_tab");
    window.dispatchEvent(new Event("skillpreneur_auth_change"));
  } catch (err) {
    console.error("Failed to clear user session:", err);
  }
};

export const isUserAuthenticated = () => {
  return Boolean(getUserToken());
};

export const isUserHasPurchasedPackage = () => {
  const user = getUserData();
  return Boolean(
    user?.has_purchased === true ||
    (user?.active_package_count && user.active_package_count > 0)
  );
};

export const openPackageRequiredModal = () => {
  window.dispatchEvent(new CustomEvent("skillpreneur_open_package_modal"));
};

// ============================================================
// CORE FETCH HANDLER
// ============================================================

async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint.startsWith("/") ? "" : "/"}${endpoint}`;

  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  // Attach token if available
  const adminToken = getAdminToken();
  const userToken = getUserToken();

  if (adminToken && !headers.Authorization) {
    headers.Authorization = `Bearer ${adminToken}`;
  } else if (userToken && !headers.Authorization) {
    headers.Authorization = `Bearer ${userToken}`;
  }

  try {
    const response = await fetch(url, {
      ...options,
      headers,
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.message || `Request failed with status ${response.status}`);
    }

    return data;
  } catch (error) {
    console.warn(`API Error [${endpoint}]:`, error.message);
    throw error;
  }
}

// ============================================================
// USER AUTHENTICATION APIS (WITH EMAIL OTP)
// ============================================================

export const sendSignupOtpApi = (payload) => {
  return apiRequest("/auth/send-signup-otp", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const registerUserApi = (userData) => {
  return apiRequest("/auth/register", {
    method: "POST",
    body: JSON.stringify(userData),
  });
};

export const loginUserApi = (credentials) => {
  return apiRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify(credentials),
  });
};

export const sendForgotPasswordOtpApi = (payload) => {
  return apiRequest("/auth/forgot-password-otp", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const resetPasswordApi = (payload) => {
  return apiRequest("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const getUserProfileApi = () => {
  return apiRequest("/auth/me");
};

export const updateUserProfileApi = (profileData) => {
  return apiRequest("/auth/profile", {
    method: "PUT",
    body: JSON.stringify(profileData),
  });
};

export const uploadUserAvatarApi = async (file) => {
  const formData = new FormData();
  formData.append("avatar", file);

  const token = getUserToken();
  const headers = {};
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}/auth/upload-avatar`, {
    method: "POST",
    headers,
    body: formData,
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || "Failed to upload avatar");
  }
  return data;
};

// ============================================================
// SUPER ADMIN AUTH & DASHBOARD APIS
// ============================================================

export const adminLoginApi = (credentials) => {
  return apiRequest("/admin/login", {
    method: "POST",
    body: JSON.stringify(credentials),
  });
};

export const getAdminProfileApi = () => {
  return apiRequest("/admin/me");
};

export const changeAdminPasswordApi = (passwordData) => {
  return apiRequest("/admin/change-password", {
    method: "POST",
    body: JSON.stringify(passwordData),
  });
};

export const getAdminStatsApi = () => {
  return apiRequest("/admin/stats");
};

export const getAllUsersApi = () => {
  return apiRequest("/admin/users");
};

export const getUserPurchasesApi = (userId) => {
  return apiRequest(`/admin/users/${userId}/purchases`);
};

export const getAllPaymentsApi = () => {
  return apiRequest("/admin/payments");
};

export const deleteUserApi = (id) => {
  return apiRequest(`/admin/users/${id}`, {
    method: "DELETE",
  });
};

// ============================================================
// MENTORS APIS
// ============================================================

export const getMentorsApi = () => {
  return apiRequest("/admin/mentors");
};

export const createMentorApi = (mentorData) => {
  return apiRequest("/admin/mentors", {
    method: "POST",
    body: JSON.stringify(mentorData),
  });
};

export const deleteMentorApi = (id) => {
  return apiRequest(`/admin/mentors/${id}`, {
    method: "DELETE",
  });
};

// ============================================================
// COURSES APIS
// ============================================================

export const getCoursesApi = () => {
  return apiRequest("/admin/courses");
};

export const getCourseByIdApi = (id) => {
  return apiRequest(`/admin/courses/${id}`);
};

export const createCourseApi = (courseData) => {
  return apiRequest("/admin/courses", {
    method: "POST",
    body: JSON.stringify(courseData),
  });
};

export const updateCourseApi = (id, courseData) => {
  return apiRequest(`/admin/courses/${id}`, {
    method: "PUT",
    body: JSON.stringify(courseData),
  });
};

export const deleteCourseApi = (id) => {
  return apiRequest(`/admin/courses/${id}`, {
    method: "DELETE",
  });
};

// ============================================================
// SYSTEM SETTINGS & NODEMAILER / CLOUDINARY
// ============================================================

export const getSystemSettingsApi = () => {
  return apiRequest("/admin/settings");
};

export const saveSystemSettingsApi = async (settingsPayload) => {
  const settings =
    settingsPayload &&
    typeof settingsPayload === "object" &&
    settingsPayload.settings &&
    typeof settingsPayload.settings === "object"
      ? settingsPayload.settings
      : settingsPayload;
  const res = await apiRequest("/admin/settings", {
    method: "POST",
    body: JSON.stringify({ settings }),
  });
  invalidatePublicSettingsCache();
  return res;
};

export const testSmtpApi = (smtpData) => {
  return apiRequest("/admin/settings/test-smtp", {
    method: "POST",
    body: JSON.stringify(smtpData),
  });
};

// ============================================================
// DIRECT CLOUDINARY FILE UPLOADS
// ============================================================

export const uploadImageApi = async (file, folder = "skillpreneur_images") => {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", folder);

  const token = getAdminToken();
  const headers = {};
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}/admin/upload/image`, {
    method: "POST",
    headers,
    body: formData,
  });

  const data = await response.json();
      if (!response.ok) {
      if (response.status === 401 && data.code === "SESSION_EXPIRED_ANOTHER_DEVICE") {
        clearUserSession();
        window.dispatchEvent(
          new CustomEvent("skillpreneur_session_terminated", {
            detail: {
              message:
                data.message ||
                "Your account was logged in from another browser or device. This session has been terminated.",
            },
          })
        );
      }
      const err = new Error(data.message || `Request failed with status ${response.status}`);
      err.code = data.code;
      err.status = response.status;
      throw err;
    }
  if (data && !data.url && data.data?.url) {
    data.url = data.data.url;
  }
  return data;
};

export const uploadVideoApi = (file, folder = "skillpreneur_courses/lectures", onProgress = null) => {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("folder", folder);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}/admin/upload/video`);

    const token = getAdminToken();
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === "function") {
        // Reserve 90-100% for backend -> Cloudinary streaming phase
        const pct = Math.min(90, Math.round((event.loaded / event.total) * 90));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      let data = null;
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        return reject(
          new Error(
            xhr.status === 413
              ? "Video file is too large for upload."
              : `Server returned an unexpected response (HTTP ${xhr.status}).`
          )
        );
      }

      if (xhr.status < 200 || xhr.status >= 300 || !data?.success) {
        return reject(new Error(data?.message || `Failed to upload video (HTTP ${xhr.status})`));
      }

      const resolvedUrl = data?.data?.url || data?.url || "";
      if (!resolvedUrl) {
        return reject(new Error("Upload completed but no video URL was returned."));
      }

      if (!data.data) data.data = {};
      data.data.url = resolvedUrl;
      data.url = resolvedUrl;
      if (typeof onProgress === "function") onProgress(100);
      resolve(data);
    };

    xhr.onerror = () => {
      reject(new Error("Network error while uploading video. Please check backend connection and try again."));
    };

    xhr.ontimeout = () => {
      reject(new Error("Video upload timed out. Try a smaller/compressed MP4 file."));
    };

    xhr.timeout = 10 * 60 * 1000; // 10 minutes
    xhr.send(formData);
  });
};

// ============================================================
// COURSE QUIZ & CERTIFICATES API
// ============================================================

export const getCourseQuizApi = (courseId) => {
  return apiRequest(`/auth/courses/${courseId}/quiz`);
};

export const submitCourseQuizApi = (courseId, answers, studentName) => {
  return apiRequest(`/auth/courses/${courseId}/quiz/submit`, {
    method: "POST",
    body: JSON.stringify({ answers, student_name: studentName }),
  });
};

export const getMyCertificatesApi = () => {
  return apiRequest("/auth/my-certificates");
};

export const getCertificateByNumberApi = (certificateNo) => {
  return apiRequest(`/auth/certificates/${certificateNo}`);
};

// ============================================================
// PACKAGES API (PUBLIC & ADMIN)
// ============================================================

export const getPackagesApi = () => {
  return apiRequest("/packages");
};

export const getPackageBySlugApi = (slugOrId) => {
  return apiRequest(`/packages/${slugOrId}`);
};

export const createPackageApi = (packageData) => {
  return apiRequest("/packages", {
    method: "POST",
    body: JSON.stringify(packageData),
  });
};

export const updatePackageApi = (id, packageData) => {
  return apiRequest(`/packages/${id}`, {
    method: "PUT",
    body: JSON.stringify(packageData),
  });
};

export const deletePackageApi = (id) => {
  return apiRequest(`/packages/${id}`, {
    method: "DELETE",
  });
};

// ============================================================
// RAZORPAY PAYMENT & ENROLLMENT APIs
// ============================================================

export const getRazorpayKeyApi = () => {
  return apiRequest("/payment/razorpay-key");
};

export const createPaymentOrderApi = (payload) => {
  return apiRequest("/payment/create-order", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const verifyPaymentApi = (payload) => {
  return apiRequest("/payment/verify-payment", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const getMyPackagesApi = () => {
  return apiRequest("/payment/my-packages");
};

export const getMyCoursesApi = () => {
  return apiRequest("/payment/my-courses");
};

// ============================================================
// STUDENT AFFILIATE & COMMISSIONS APIs
// ============================================================

export const getAffiliateStatsApi = () => {
  return apiRequest("/affiliate/stats");
};

export const getAffiliateIncomeAnalyticsApi = () => {
  return apiRequest("/affiliate/income-analytics");
};

export const getAffiliateReferralsApi = () => {
  return apiRequest("/affiliate/referrals");
};

export const getAffiliateWalletApi = () => {
  return apiRequest("/affiliate/wallet");
};

export const requestAffiliatePayoutApi = (payoutData) => {
  return apiRequest("/affiliate/withdraw", {
    method: "POST",
    body: JSON.stringify(payoutData),
  });
};

export const getAffiliateLeaderboardApi = (period = "all_time") => {
  const query = period ? `?period=${encodeURIComponent(period)}` : "";
  return apiRequest(`/affiliate/leaderboard${query}`);
};

export const getAffiliateConfigApi = () => {
  return apiRequest("/affiliate/config");
};

export const getPayoutMethodsApi = () => {
  return apiRequest("/affiliate/payout-methods");
};

export const savePayoutMethodApi = (data) => {
  return apiRequest("/affiliate/payout-methods", {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export const deletePayoutMethodApi = (id) => {
  return apiRequest(`/affiliate/payout-methods/${id}`, {
    method: "DELETE",
  });
};

export const setDefaultPayoutMethodApi = (id) => {
  return apiRequest(`/affiliate/payout-methods/${id}/default`, {
    method: "PUT",
  });
};

export const executeAdminRazorpayxPayoutApi = (payoutId) => {
  return apiRequest(`/admin/affiliate/payouts/${payoutId}/razorpayx`, {
    method: "POST",
  });
};

export const getAdminAffiliateUsersApi = () => {
  return apiRequest("/admin/affiliate/users");
};

export const getAffiliateCommissionRatesApi = () => {
  return apiRequest("/affiliate/commission-rates");
};

// ============================================================
// SUPER ADMIN AFFILIATE & PAYOUTS MANAGEMENT APIs
// ============================================================

export const getAdminAffiliateStatsApi = () => {
  return apiRequest("/admin/affiliate/stats");
};

export const getAdminAffiliatePayoutsApi = () => {
  return apiRequest("/admin/affiliate/payouts");
};

export const updateAdminAffiliatePayoutStatusApi = (payoutId, payload) => {
  return apiRequest(`/admin/affiliate/payouts/${payoutId}/status`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
};

export const getAdminAffiliateReferralsApi = () => {
  return apiRequest("/admin/affiliate/referrals");
};

export const updatePackageCommissionApi = (packageId, payload) => {
  return apiRequest(`/admin/commission/package/${packageId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
};

export const updateCourseCommissionApi = (courseId, payload) => {
  return apiRequest(`/admin/commission/course/${courseId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
};

export const updateBulkCommissionsApi = (payload) => {
  return apiRequest("/admin/commission/bulk", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
};

// ============================================================
// VIDEO SECURITY & ANTI-PIRACY DRM APIs
// ============================================================

export const getVideoSecurityConfigApi = () => {
  return apiRequest("/auth/video-security-config");
};

export const getAdminVideoSecurityApi = () => {
  return apiRequest("/admin/video-security");
};

export const saveAdminVideoSecurityApi = (settings) => {
  return apiRequest("/admin/video-security", {
    method: "POST",
    body: JSON.stringify({ settings }),
  });
};

// ============================================================
// ADMIN NOTIFICATIONS APIs
// ============================================================

export const getAdminNotificationsApi = () => {
  return apiRequest("/admin/notifications");
};

export const markAllAdminNotificationsReadApi = () => {
  return apiRequest("/admin/notifications/read-all", {
    method: "PUT",
  });
};

export const markAdminNotificationReadApi = (id) => {
  return apiRequest(`/admin/notifications/${id}/read`, {
    method: "PUT",
  });
};

export const clearAdminNotificationsApi = () => {
  return apiRequest("/admin/notifications/clear", {
    method: "DELETE",
  });
};

// ============================================================
// CONTACT US & INQUIRIES APIs
// ============================================================

export const submitContactInquiryApi = (data) => {
  return apiRequest("/admin/contact/submit", {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export const getAdminContactInquiriesApi = (params = {}) => {
  const query = new URLSearchParams(params).toString();
  return apiRequest(`/admin/contact/inquiries${query ? `?${query}` : ""}`);
};

export const updateAdminContactInquiryStatusApi = (id, data) => {
  return apiRequest(`/admin/contact/inquiries/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
};

export const deleteAdminContactInquiryApi = (id) => {
  return apiRequest(`/admin/contact/inquiries/${id}`, {
    method: "DELETE",
  });
};

// ============================================================
// ADMIN ACTIVITY LOGS & AUDIT HISTORY APIs
// ============================================================

export const getAdminActivityLogsApi = (params = {}) => {
  const query = new URLSearchParams(params).toString();
  return apiRequest(`/admin/activity-logs${query ? `?${query}` : ""}`);
};

// ============================================================
// SUB-ADMIN & RBAC ROLES APIs
// ============================================================

export const getAvailableModulesApi = () => {
  return apiRequest("/admin/permissions-modules");
};

export const getSubAdminsApi = () => {
  return apiRequest("/admin/subadmins");
};

export const createSubAdminApi = (payload) => {
  return apiRequest("/admin/subadmins", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const updateSubAdminApi = (id, payload) => {
  return apiRequest(`/admin/subadmins/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
};

export const deleteSubAdminApi = (id) => {
  return apiRequest(`/admin/subadmins/${id}`, {
    method: "DELETE",
  });
};

// ============================================================
// MENTORS UPDATE API
// ============================================================

export const updateMentorApi = (id, payload) => {
  return apiRequest(`/admin/mentors/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
};

// ============================================================
// PUBLIC WEBSITE SETTINGS & BRANDING APIs
// ============================================================

let _cachedPublicSettings = null;

export const getPublicSettingsApi = async (forceRefresh = false) => {
  if (_cachedPublicSettings && !forceRefresh) {
    return { success: true, settings: _cachedPublicSettings };
  }
  const res = await apiRequest("/admin/public-settings");
  if (res?.success && res.settings) {
    _cachedPublicSettings = res.settings;
  }
  return res;
};

export const invalidatePublicSettingsCache = () => {
  _cachedPublicSettings = null;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("skillpreneur_brand_updated"));
  }
};

export const usePublicBrand = () => {
  const [brand, setBrand] = useState(() => ({
    siteName: (_cachedPublicSettings?.site_name || "The Skillpreneur").trim(),
    siteLogo: _cachedPublicSettings?.site_logo || "/images/logo/logo.png",
    contactEmail: _cachedPublicSettings?.contact_email || "support@theskillpreneur.com",
    copyrightText: _cachedPublicSettings?.copyright_text || "",
  }));

  useEffect(() => {
    let isMounted = true;
    const syncBrand = (force = false) => {
      getPublicSettingsApi(force)
        .then((res) => {
          if (!isMounted || !res?.settings) return;
          setBrand({
            siteName: (res.settings.site_name || "The Skillpreneur").trim(),
            siteLogo: res.settings.site_logo || "/images/logo/logo.png",
            contactEmail: res.settings.contact_email || "support@theskillpreneur.com",
            copyrightText: res.settings.copyright_text || "",
          });
        })
        .catch(() => {});
    };

    syncBrand(false);
    const onUpdate = () => syncBrand(true);
    window.addEventListener("skillpreneur_brand_updated", onUpdate);
    return () => {
      isMounted = false;
      window.removeEventListener("skillpreneur_brand_updated", onUpdate);
    };
  }, []);

  return brand;
};

// ============================================================
// CUSTOM / LEGAL POLICY PAGES APIs (CMS)
// ============================================================

export const getPublicPagesApi = () => {
  return apiRequest("/admin/public-pages");
};

export const getPublicPageBySlugApi = (slug) => {
  return apiRequest(`/admin/public-pages/${slug}`);
};

export const getAdminPagesApi = () => {
  return apiRequest("/admin/pages");
};

export const createAdminPageApi = (payload) => {
  return apiRequest("/admin/pages", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const updateAdminPageApi = (id, payload) => {
  return apiRequest(`/admin/pages/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
};

export const deleteAdminPageApi = (id) => {
  return apiRequest(`/admin/pages/${id}`, {
    method: "DELETE",
  });
};



// ============================================================
// FREELANCE HUB APIs
// ============================================================

export const getFreelanceModulesApi = (language = "Hindi") => {
  return apiRequest("/freelance/modules?language=" + encodeURIComponent(language));
};

export const submitFreelanceApplicationApi = (payload) => {
  return apiRequest("/freelance/apply", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const getAdminFreelanceModulesApi = () => {
  return apiRequest("/freelance/admin/modules");
};

export const createFreelanceModuleApi = (payload) => {
  return apiRequest("/freelance/admin/modules", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const updateFreelanceModuleApi = (id, payload) => {
  return apiRequest("/freelance/admin/modules/" + id, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
};

export const deleteFreelanceModuleApi = (id) => {
  return apiRequest("/freelance/admin/modules/" + id, {
    method: "DELETE",
  });
};

export const createFreelanceLessonApi = (payload) => {
  return apiRequest("/freelance/admin/lessons", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const updateFreelanceLessonApi = (id, payload) => {
  return apiRequest("/freelance/admin/lessons/" + id, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
};

export const deleteFreelanceLessonApi = (id) => {
  return apiRequest("/freelance/admin/lessons/" + id, {
    method: "DELETE",
  });
};

export const getAdminFreelanceApplicationsApi = () => {
  return apiRequest("/freelance/admin/applications");
};

export const updateFreelanceApplicationStatusApi = (id, status) => {
  return apiRequest("/freelance/admin/applications/" + id + "/status", {
    method: "PUT",
    body: JSON.stringify({ status }),
  });
};

// ============================================================
// FREELANCE TESTIMONIALS APIS
// ============================================================

export const getFreelanceTestimonialsApi = () => {
  return apiRequest("/freelance/testimonials");
};

export const submitFreelanceTestimonialApi = (payload) => {
  return apiRequest("/freelance/testimonials", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const getAdminFreelanceTestimonialsApi = () => {
  return apiRequest("/freelance/admin/testimonials");
};

export const createAdminFreelanceTestimonialApi = (payload) => {
  return apiRequest("/freelance/admin/testimonials", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const updateAdminFreelanceTestimonialApi = (id, payload) => {
  return apiRequest("/freelance/admin/testimonials/" + id, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
};

export const deleteAdminFreelanceTestimonialApi = (id) => {
  return apiRequest("/freelance/admin/testimonials/" + id, {
    method: "DELETE",
  });
};

// ============================================================
// AFFILIATE ANNOUNCEMENTS APIS
// ============================================================

export const getAffiliateAnnouncementsApi = () => {
  return apiRequest("/affiliate/announcements");
};

export const getAdminAffiliateAnnouncementsApi = () => {
  return apiRequest("/admin/affiliate/announcements");
};

export const createAdminAffiliateAnnouncementApi = (payload) => {
  return apiRequest("/admin/affiliate/announcements", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const updateAdminAffiliateAnnouncementApi = (id, payload) => {
  return apiRequest("/admin/affiliate/announcements/" + id, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
};

export const deleteAdminAffiliateAnnouncementApi = (id) => {
  return apiRequest("/admin/affiliate/announcements/" + id, {
    method: "DELETE",
  });
};

// ============================================================
// DIGITAL MARKETING SERVICES & SERVICES STUDIO APIs
// ============================================================

export const getPublicServicesApi = () => {
  return apiRequest("/services");
};

export const submitServiceInquiryApi = (payload) => {
  return apiRequest("/services/inquire", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const getAdminServicesApi = () => {
  return apiRequest("/services/admin/all");
};

export const createAdminServiceApi = (payload) => {
  return apiRequest("/services/admin", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const updateAdminServiceApi = (id, payload) => {
  return apiRequest("/services/admin/" + id, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
};

export const deleteAdminServiceApi = (id) => {
  return apiRequest("/services/admin/" + id, {
    method: "DELETE",
  });
};

export const getAdminServiceInquiriesApi = () => {
  return apiRequest("/services/admin/inquiries");
};

export const updateAdminServiceInquiryStatusApi = (id, payload) => {
  return apiRequest("/services/admin/inquiries/" + id, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
};

export const deleteAdminServiceInquiryApi = (id) => {
  return apiRequest("/services/admin/inquiries/" + id, {
    method: "DELETE",
  });
};

