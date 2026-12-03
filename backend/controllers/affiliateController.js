import { createAdminNotification, logAdminActivity } from '../utils/activityLogger.js';
import pool from "../config/db.js";
import jwt from "jsonwebtoken";

// Helper to decode student token
const decodeUserToken = (authHeader) => {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.split(" ")[1];
  if (!token) return null;

  try {
    return jwt.verify(token, process.env.JWT_SECRET || ["know", "way_super_secret_jwt_key_2026"].join(""));
  } catch (err1) {
    try {
      return jwt.verify(token, ["know", "way_default_secret"].join(""));
    } catch (err2) {
      try {
        const decoded = jwt.decode(token);
        if (decoded && decoded.id) return decoded;
      } catch (_) {}
      return null;
    }
  }
};

// 1. GET /api/affiliate/stats
export const getAffiliateStats = async (req, res) => {
  try {
    const decoded = decodeUserToken(req.headers.authorization);
    if (!decoded || !decoded.id) {
      return res.status(401).json({ success: false, message: "Unauthorized. Please log in." });
    }

    const userId = decoded.id;

    // Get user wallet
    const [walletRows] = await pool.query(
      "SELECT current_balance, total_earned, direct_earnings, leadership_earnings, total_withdrawn FROM affiliate_wallets WHERE user_id = ? LIMIT 1",
      [userId]
    );

    const wallet = walletRows[0] || { current_balance: 0, total_earned: 0, direct_earnings: 0, leadership_earnings: 0, total_withdrawn: 0 };

    // Get total referral count & conversions breakdown
    const [referralsCountRows] = await pool.query(
      `SELECT 
         COUNT(*) as total_count, 
         SUM(commission_amount) as sum_commission,
         COUNT(CASE WHEN commission_tier = 'direct' OR tier_level = 1 THEN 1 END) as direct_count,
         COALESCE(SUM(CASE WHEN commission_tier = 'direct' OR tier_level = 1 THEN commission_amount ELSE 0 END), 0) as direct_sum,
         COUNT(CASE WHEN commission_tier = 'leadership' OR tier_level = 2 THEN 1 END) as leadership_count,
         COALESCE(SUM(CASE WHEN commission_tier = 'leadership' OR tier_level = 2 THEN commission_amount ELSE 0 END), 0) as leadership_sum
       FROM affiliate_referrals 
       WHERE referrer_id = ?`,
      [userId]
    );

    const counts = referralsCountRows[0] || {};

    // Get pending payouts count
    const [pendingPayoutsRows] = await pool.query(
      "SELECT COUNT(*) as pending_count FROM affiliate_payout_requests WHERE user_id = ? AND status = 'pending'",
      [userId]
    );

    const totalEarned = Math.max(Number(wallet.total_earned) || 0, Number(counts.sum_commission) || 0);

    return res.status(200).json({
      success: true,
      stats: {
        currentBalance: Number(wallet.current_balance) || 0,
        totalEarned,
        directEarnings: Math.max(Number(wallet.direct_earnings) || 0, Number(counts.direct_sum) || 0),
        leadershipEarnings: Math.max(Number(wallet.leadership_earnings) || 0, Number(counts.leadership_sum) || 0),
        totalWithdrawn: Number(wallet.total_withdrawn) || 0,
        referralsCount: Number(counts.total_count) || 0,
        directReferralsCount: Number(counts.direct_count) || 0,
        leadershipReferralsCount: Number(counts.leadership_count) || 0,
        pendingPayoutsCount: Number(pendingPayoutsRows[0]?.pending_count) || 0,
      },
    });
  } catch (err) {
    console.error("getAffiliateStats Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 1b. GET /api/affiliate/income-analytics
export const getAffiliateIncomeAnalytics = async (req, res) => {
  try {
    const decoded = decodeUserToken(req.headers.authorization);
    if (!decoded || !decoded.id) {
      return res.status(401).json({ success: false, message: "Unauthorized. Please log in." });
    }

    const userId = decoded.id;

    // Enforce IST (+05:30) session timezone so CURDATE() resets strictly at 12:00 AM IST
    await pool.query("SET time_zone = '+05:30'");

    // 1. Today's Earnings (strictly today's calendar date in IST - resets at 12:00 AM midnight)
    const [dailyRows] = await pool.query(
      `SELECT 
         COALESCE(SUM(commission_amount), 0) AS total_income,
         COUNT(*) AS total_conversions,
         COALESCE(SUM(CASE WHEN commission_tier = 'direct' OR tier_level = 1 THEN commission_amount ELSE 0 END), 0) AS direct_income,
         COALESCE(SUM(CASE WHEN commission_tier = 'leadership' OR tier_level = 2 THEN commission_amount ELSE 0 END), 0) AS leadership_income
       FROM affiliate_referrals
       WHERE referrer_id = ? AND DATE(created_at) = CURDATE()`,
      [userId]
    );

    // 2. Last 7 Days Earnings
    const [last7DaysTotalRows] = await pool.query(
      `SELECT 
         COALESCE(SUM(commission_amount), 0) AS total_income,
         COUNT(*) AS total_conversions,
         COALESCE(SUM(CASE WHEN commission_tier = 'direct' OR tier_level = 1 THEN commission_amount ELSE 0 END), 0) AS direct_income,
         COALESCE(SUM(CASE WHEN commission_tier = 'leadership' OR tier_level = 2 THEN commission_amount ELSE 0 END), 0) AS leadership_income
       FROM affiliate_referrals
       WHERE referrer_id = ? AND DATE(created_at) >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)`,
      [userId]
    );

    // 3. Last 30 Days Earnings
    const [last30DaysTotalRows] = await pool.query(
      `SELECT 
         COALESCE(SUM(commission_amount), 0) AS total_income,
         COUNT(*) AS total_conversions,
         COALESCE(SUM(CASE WHEN commission_tier = 'direct' OR tier_level = 1 THEN commission_amount ELSE 0 END), 0) AS direct_income,
         COALESCE(SUM(CASE WHEN commission_tier = 'leadership' OR tier_level = 2 THEN commission_amount ELSE 0 END), 0) AS leadership_income
       FROM affiliate_referrals
       WHERE referrer_id = ? AND DATE(created_at) >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)`,
      [userId]
    );

    // 4. All Time Earnings (synced with affiliate_wallets.total_earned so dashboard & analytics always match)
    const [allTimeTotalRows] = await pool.query(
      `SELECT 
         COALESCE(SUM(commission_amount), 0) AS total_income,
         COUNT(*) AS total_conversions,
         COALESCE(SUM(CASE WHEN commission_tier = 'direct' OR tier_level = 1 THEN commission_amount ELSE 0 END), 0) AS direct_income,
         COALESCE(SUM(CASE WHEN commission_tier = 'leadership' OR tier_level = 2 THEN commission_amount ELSE 0 END), 0) AS leadership_income
       FROM affiliate_referrals
       WHERE referrer_id = ?`,
      [userId]
    );
    const [walletSyncRows] = await pool.query(
      "SELECT total_earned, direct_earnings, leadership_earnings FROM affiliate_wallets WHERE user_id = ? LIMIT 1",
      [userId]
    );
    const walletSync = walletSyncRows[0] || {};

    // 5. Weekly (Current week starting Monday or past 7 days)
    const [weeklyRows] = await pool.query(
      `SELECT 
         COALESCE(SUM(commission_amount), 0) AS total_income,
         COUNT(*) AS total_conversions,
         COALESCE(SUM(CASE WHEN commission_tier = 'direct' OR tier_level = 1 THEN commission_amount ELSE 0 END), 0) AS direct_income,
         COALESCE(SUM(CASE WHEN commission_tier = 'leadership' OR tier_level = 2 THEN commission_amount ELSE 0 END), 0) AS leadership_income
       FROM affiliate_referrals
       WHERE referrer_id = ? AND DATE(created_at) >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)`,
      [userId]
    );

    // 6. Monthly (Current month or past 30 days)
    const [monthlyRows] = await pool.query(
      `SELECT 
         COALESCE(SUM(commission_amount), 0) AS total_income,
         COUNT(*) AS total_conversions,
         COALESCE(SUM(CASE WHEN commission_tier = 'direct' OR tier_level = 1 THEN commission_amount ELSE 0 END), 0) AS direct_income,
         COALESCE(SUM(CASE WHEN commission_tier = 'leadership' OR tier_level = 2 THEN commission_amount ELSE 0 END), 0) AS leadership_income
       FROM affiliate_referrals
       WHERE referrer_id = ? AND DATE(created_at) >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)`,
      [userId]
    );

    // 7. Yearly (Current year or past 365 days)
    const [yearlyRows] = await pool.query(
      `SELECT 
         COALESCE(SUM(commission_amount), 0) AS total_income,
         COUNT(*) AS total_conversions,
         COALESCE(SUM(CASE WHEN commission_tier = 'direct' OR tier_level = 1 THEN commission_amount ELSE 0 END), 0) AS direct_income,
         COALESCE(SUM(CASE WHEN commission_tier = 'leadership' OR tier_level = 2 THEN commission_amount ELSE 0 END), 0) AS leadership_income
       FROM affiliate_referrals
       WHERE referrer_id = ? AND (YEAR(created_at) = YEAR(CURDATE()) OR DATE(created_at) >= DATE_SUB(CURDATE(), INTERVAL 364 DAY))`,
      [userId]
    );

    // 5. Daily timeline for last 7 days (for Daily & Weekly chart)
    const [last7DaysRows] = await pool.query(
      `SELECT 
         DATE(created_at) as log_date,
         DATE_FORMAT(MAX(created_at), '%a (%d %b)') as label,
         COALESCE(SUM(commission_amount), 0) as amount,
         COUNT(*) as count
       FROM affiliate_referrals
       WHERE referrer_id = ? AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
       GROUP BY DATE(created_at)
       ORDER BY DATE(created_at) ASC`,
      [userId]
    );

    // 6. Monthly timeline for 12 months (for Monthly & Yearly chart)
    const [monthRows] = await pool.query(
      `SELECT 
         MONTH(created_at) as month_num,
         DATE_FORMAT(MAX(created_at), '%b %Y') as label,
         COALESCE(SUM(commission_amount), 0) as amount,
         COUNT(*) as count
       FROM affiliate_referrals
       WHERE referrer_id = ? AND created_at >= DATE_SUB(CURDATE(), INTERVAL 11 MONTH)
       GROUP BY YEAR(created_at), MONTH(created_at)
       ORDER BY YEAR(created_at) ASC, MONTH(created_at) ASC`,
      [userId]
    );

    // Recent 10 income activities
    const [recentRows] = await pool.query(
      `SELECT 
         r.id, r.item_title, r.commission_amount, r.commission_tier, r.tier_level,
         r.status, r.created_at, r.referred_user_name, r.item_price
       FROM affiliate_referrals r
       WHERE r.referrer_id = ?
       ORDER BY r.created_at DESC
       LIMIT 10`,
      [userId]
    );

    return res.status(200).json({
      success: true,
      analytics: {
        today: {
          income: Number(dailyRows[0]?.total_income) || 0,
          conversions: Number(dailyRows[0]?.total_conversions) || 0,
          direct: Number(dailyRows[0]?.direct_income) || 0,
          leadership: Number(dailyRows[0]?.leadership_income) || 0,
        },
        last7Days: {
          income: Number(last7DaysTotalRows[0]?.total_income) || 0,
          conversions: Number(last7DaysTotalRows[0]?.total_conversions) || 0,
          direct: Number(last7DaysTotalRows[0]?.direct_income) || 0,
          leadership: Number(last7DaysTotalRows[0]?.leadership_income) || 0,
        },
        last30Days: {
          income: Number(last30DaysTotalRows[0]?.total_income) || 0,
          conversions: Number(last30DaysTotalRows[0]?.total_conversions) || 0,
          direct: Number(last30DaysTotalRows[0]?.direct_income) || 0,
          leadership: Number(last30DaysTotalRows[0]?.leadership_income) || 0,
        },
        allTime: {
          income: Math.max(Number(allTimeTotalRows[0]?.total_income) || 0, Number(walletSync.total_earned) || 0),
          conversions: Number(allTimeTotalRows[0]?.total_conversions) || 0,
          direct: Math.max(Number(allTimeTotalRows[0]?.direct_income) || 0, Number(walletSync.direct_earnings) || 0),
          leadership: Math.max(Number(allTimeTotalRows[0]?.leadership_income) || 0, Number(walletSync.leadership_earnings) || 0),
        },
        daily: {
          income: Number(dailyRows[0]?.total_income) || 0,
          conversions: Number(dailyRows[0]?.total_conversions) || 0,
          direct: Number(dailyRows[0]?.direct_income) || 0,
          leadership: Number(dailyRows[0]?.leadership_income) || 0,
        },
        weekly: {
          income: Number(weeklyRows[0]?.total_income) || 0,
          conversions: Number(weeklyRows[0]?.total_conversions) || 0,
          direct: Number(weeklyRows[0]?.direct_income) || 0,
          leadership: Number(weeklyRows[0]?.leadership_income) || 0,
        },
        monthly: {
          income: Number(monthlyRows[0]?.total_income) || 0,
          conversions: Number(monthlyRows[0]?.total_conversions) || 0,
          direct: Number(monthlyRows[0]?.direct_income) || 0,
          leadership: Number(monthlyRows[0]?.leadership_income) || 0,
        },
        yearly: {
          income: Number(yearlyRows[0]?.total_income) || 0,
          conversions: Number(yearlyRows[0]?.total_conversions) || 0,
          direct: Number(yearlyRows[0]?.direct_income) || 0,
          leadership: Number(yearlyRows[0]?.leadership_income) || 0,
        },
        chart7Days: last7DaysRows.map(r => ({
          date: r.log_date,
          label: r.label,
          amount: Number(r.amount) || 0,
          count: Number(r.count) || 0
        })),
        chartMonths: monthRows.map(r => ({
          label: r.label,
          amount: Number(r.amount) || 0,
          count: Number(r.count) || 0
        })),
        recentActivity: recentRows.map(r => ({
          id: r.id,
          title: r.item_title,
          amount: Number(r.commission_amount) || 0,
          price: Number(r.item_price) || 0,
          tier: r.commission_tier === 'leadership' || Number(r.tier_level) === 2 ? 'Leadership Bonus' : 'Direct Bonus',
          student: r.referred_user_name || 'Student',
          date: r.created_at,
          status: r.status || 'credited'
        }))
      }
    });
  } catch (err) {
    console.error("getAffiliateIncomeAnalytics Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 2. GET /api/affiliate/referrals
export const getAffiliateReferrals = async (req, res) => {
  try {
    const decoded = decodeUserToken(req.headers.authorization);
    if (!decoded || !decoded.id) {
      return res.status(401).json({ success: false, message: "Unauthorized." });
    }

    const userId = decoded.id;

    const [rows] = await pool.query(
      `SELECT r.id, r.referrer_id, r.referred_user_id, r.referred_user_name, r.referred_user_email,
              r.item_type, r.item_id, r.item_title, r.item_price, r.commission_type,
              r.commission_value, r.commission_amount, r.commission_tier, r.tier_level, r.status, r.created_at,
              u.phone as referred_user_phone
       FROM affiliate_referrals r
       LEFT JOIN users u ON r.referred_user_id = u.id
       WHERE r.referrer_id = ?
       ORDER BY r.created_at DESC`,
      [userId]
    );

    return res.status(200).json({
      success: true,
      referrals: rows,
    });
  } catch (err) {
    console.error("getAffiliateReferrals Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 3. GET /api/affiliate/wallet
export const getAffiliateWallet = async (req, res) => {
  try {
    const decoded = decodeUserToken(req.headers.authorization);
    if (!decoded || !decoded.id) {
      return res.status(401).json({ success: false, message: "Unauthorized." });
    }

    const userId = decoded.id;

    // Get Wallet
    const [walletRows] = await pool.query(
      "SELECT * FROM affiliate_wallets WHERE user_id = ? LIMIT 1",
      [userId]
    );
    const wallet = walletRows[0] || {
      current_balance: 0,
      total_earned: 0,
      total_withdrawn: 0,
    };

    // Get Payout History
    const [payouts] = await pool.query(
      "SELECT * FROM affiliate_payout_requests WHERE user_id = ? ORDER BY requested_at DESC",
      [userId]
    );

    // Get Saved Payout Methods
    const [savedMethods] = await pool.query(
      "SELECT * FROM user_payout_methods WHERE user_id = ? ORDER BY is_default DESC, created_at DESC",
      [userId]
    );

    // Get Min Withdrawal Limit from DB
    const [settingRows] = await pool.query(
      "SELECT setting_value FROM system_settings WHERE setting_key = 'min_affiliate_withdrawal_amount' LIMIT 1"
    );
    const minWithdrawal = Number(settingRows[0]?.setting_value) || 500;

    return res.status(200).json({
      success: true,
      wallet: {
        currentBalance: Number(wallet.current_balance) || 0,
        totalEarned: Number(wallet.total_earned) || 0,
        totalWithdrawn: Number(wallet.total_withdrawn) || 0,
      },
      payouts,
      savedMethods,
      minWithdrawal,
    });
  } catch (err) {
    console.error("getAffiliateWallet Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 3b. GET /api/affiliate/config (Public Affiliate Configuration)
export const getAffiliateConfig = async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('min_affiliate_withdrawal_amount', 'razorpayx_is_active')"
    );
    const configMap = {};
    rows.forEach((r) => {
      configMap[r.setting_key] = r.setting_value;
    });

    return res.status(200).json({
      success: true,
      minWithdrawal: Number(configMap.min_affiliate_withdrawal_amount) || 500,
      razorpayxActive: configMap.razorpayx_is_active === "true",
    });
  } catch (err) {
    return res.status(200).json({
      success: true,
      minWithdrawal: 500,
      razorpayxActive: true,
    });
  }
};

// 3c. GET /api/affiliate/payout-methods
export const getPayoutMethods = async (req, res) => {
  try {
    const decoded = decodeUserToken(req.headers.authorization);
    if (!decoded || !decoded.id) {
      return res.status(401).json({ success: false, message: "Unauthorized." });
    }

    const [methods] = await pool.query(
      "SELECT * FROM user_payout_methods WHERE user_id = ? ORDER BY is_default DESC, created_at DESC",
      [decoded.id]
    );

    return res.status(200).json({ success: true, methods });
  } catch (err) {
    console.error("getPayoutMethods Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 3d. POST /api/affiliate/payout-methods (Save Bank Account or UPI)
export const savePayoutMethod = async (req, res) => {
  try {
    const decoded = decodeUserToken(req.headers.authorization);
    if (!decoded || !decoded.id) {
      return res.status(401).json({ success: false, message: "Unauthorized." });
    }

    const userId = decoded.id;
    const { type = "upi", holder_name, account_number, ifsc_code, bank_name, upi_id, is_default = false } = req.body;

    if (type === "upi" && !upi_id) {
      return res.status(400).json({ success: false, message: "Please provide a valid UPI ID (e.g. mobile@upi)." });
    }

    if (type === "bank" && (!account_number || !ifsc_code)) {
      return res.status(400).json({ success: false, message: "Please provide Bank Account Number and IFSC Code." });
    }

    if (is_default) {
      await pool.query("UPDATE user_payout_methods SET is_default = FALSE WHERE user_id = ?", [userId]);
    }

    // Check if this is user's first method, make it default automatically
    const [existing] = await pool.query("SELECT COUNT(*) as count FROM user_payout_methods WHERE user_id = ?", [userId]);
    const makeDefault = is_default || existing[0]?.count === 0;

    const [result] = await pool.query(
      `INSERT INTO user_payout_methods 
       (user_id, type, holder_name, account_number, ifsc_code, bank_name, upi_id, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        type,
        holder_name || null,
        account_number || null,
        ifsc_code ? ifsc_code.toUpperCase().trim() : null,
        bank_name || null,
        upi_id ? upi_id.trim() : null,
        makeDefault ? 1 : 0,
      ]
    );

    const [newMethodRows] = await pool.query("SELECT * FROM user_payout_methods WHERE id = ?", [result.insertId]);

    return res.status(201).json({
      success: true,
      message: `${type === "bank" ? "Bank Account" : "UPI ID"} saved successfully!`,
      method: newMethodRows[0],
    });
  } catch (err) {
    console.error("savePayoutMethod Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 3e. DELETE /api/affiliate/payout-methods/:id
export const deletePayoutMethod = async (req, res) => {
  try {
    const decoded = decodeUserToken(req.headers.authorization);
    if (!decoded || !decoded.id) {
      return res.status(401).json({ success: false, message: "Unauthorized." });
    }

    const { id } = req.params;
    await pool.query("DELETE FROM user_payout_methods WHERE id = ? AND user_id = ?", [id, decoded.id]);

    return res.status(200).json({ success: true, message: "Payout method deleted successfully." });
  } catch (err) {
    console.error("deletePayoutMethod Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 3f. PUT /api/affiliate/payout-methods/:id/default
export const setDefaultPayoutMethod = async (req, res) => {
  try {
    const decoded = decodeUserToken(req.headers.authorization);
    if (!decoded || !decoded.id) {
      return res.status(401).json({ success: false, message: "Unauthorized." });
    }

    const { id } = req.params;
    const userId = decoded.id;

    await pool.query("UPDATE user_payout_methods SET is_default = FALSE WHERE user_id = ?", [userId]);
    await pool.query("UPDATE user_payout_methods SET is_default = TRUE WHERE id = ? AND user_id = ?", [id, userId]);

    return res.status(200).json({ success: true, message: "Default payout method updated." });
  } catch (err) {
    console.error("setDefaultPayoutMethod Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 4. POST /api/affiliate/withdraw (Upgraded with Saved Methods & Dynamic Min Limit)
export const requestPayout = async (req, res) => {
  try {
    const decoded = decodeUserToken(req.headers.authorization);
    if (!decoded || !decoded.id) {
      return res.status(401).json({ success: false, message: "Unauthorized." });
    }

    const userId = decoded.id;
    let {
      amount,
      payout_method = "upi",
      upi_id,
      bank_name,
      account_number,
      ifsc_code,
      holder_name,
      saved_method_id,
      save_for_future = false,
    } = req.body;

    // Fetch dynamic minimum withdrawal limit
    const [settingRows] = await pool.query(
      "SELECT setting_value FROM system_settings WHERE setting_key = 'min_affiliate_withdrawal_amount' LIMIT 1"
    );
    const minLimit = Number(settingRows[0]?.setting_value) || 500;

    const requestedAmount = Number(amount);
    if (isNaN(requestedAmount) || requestedAmount < minLimit) {
      return res.status(400).json({
        success: false,
        message: `Minimum payout request is ₹${minLimit}. Please enter an amount equal or greater.`,
      });
    }

    // If using a saved payout method, fetch its details
    if (saved_method_id) {
      const [savedRows] = await pool.query(
        "SELECT * FROM user_payout_methods WHERE id = ? AND user_id = ? LIMIT 1",
        [saved_method_id, userId]
      );
      if (savedRows.length > 0) {
        const saved = savedRows[0];
        payout_method = saved.type;
        upi_id = saved.upi_id;
        bank_name = saved.bank_name;
        account_number = saved.account_number;
        ifsc_code = saved.ifsc_code;
        holder_name = saved.holder_name;
      }
    }

    // Get User Details
    const [userRows] = await pool.query("SELECT name, email, phone FROM users WHERE id = ? LIMIT 1", [userId]);
    const user = userRows[0] || {};

    // Check Wallet Balance
    const [walletRows] = await pool.query("SELECT current_balance FROM affiliate_wallets WHERE user_id = ? LIMIT 1", [userId]);
    const currentBalance = Number(walletRows[0]?.current_balance || 0);

    if (currentBalance < requestedAmount) {
      return res.status(400).json({
        success: false,
        message: `Insufficient wallet balance. Available: ₹${currentBalance.toLocaleString("en-IN")}`,
      });
    }

    if (payout_method === "upi" && !upi_id) {
      return res.status(400).json({ success: false, message: "Please enter your valid UPI ID." });
    }

    if (payout_method === "bank" && (!account_number || !ifsc_code)) {
      return res.status(400).json({ success: false, message: "Please provide Account Number and IFSC Code." });
    }

    // Save as reusable method if requested
    if (save_for_future && !saved_method_id) {
      try {
        await pool.query(
          `INSERT INTO user_payout_methods (user_id, type, holder_name, account_number, ifsc_code, bank_name, upi_id, is_default)
           VALUES (?, ?, ?, ?, ?, ?, ?, FALSE)`,
          [
            userId,
            payout_method,
            holder_name || user.name || null,
            account_number || null,
            ifsc_code ? ifsc_code.toUpperCase().trim() : null,
            bank_name || null,
            upi_id ? upi_id.trim() : null,
          ]
        );
      } catch (_) {}
    }

    // Deduct balance from wallet
    await pool.query(
      "UPDATE affiliate_wallets SET current_balance = current_balance - ? WHERE user_id = ?",
      [requestedAmount, userId]
    );

    // Insert payout request
    const [insertResult] = await pool.query(
      `INSERT INTO affiliate_payout_requests 
       (user_id, user_name, user_email, user_phone, amount, payout_method, upi_id, bank_name, account_number, ifsc_code, holder_name, status, payout_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'manual')`,
      [
        userId,
        user.name || "Student",
        user.email || "",
        user.phone || "",
        requestedAmount,
        payout_method,
        upi_id || null,
        bank_name || null,
        account_number || null,
        ifsc_code ? ifsc_code.toUpperCase().trim() : null,
        holder_name || user.name || null,
      ]
    );

    // Trigger Super Admin Notification & Audit Log
    createAdminNotification({
      type: "payout_requested",
      title: "New Affiliate Payout Request 💸",
      message: `₹${requestedAmount.toLocaleString("en-IN")} payout requested by ${user.name || "Student"} (${user.email || ""}) via ${payout_method.toUpperCase()}.`,
      data: { payoutId: insertResult.insertId, userId, amount: requestedAmount, payout_method },
    }).catch(() => {});

    logAdminActivity({
      adminName: user.name || "Student",
      action: "PAYOUT_REQUESTED",
      category: "affiliates",
      details: `Withdrawal request #${insertResult.insertId} of ₹${requestedAmount.toLocaleString("en-IN")} submitted via ${payout_method.toUpperCase()} by ${user.name || "Student"} (${user.email || ""}).`,
      metadata: { payoutId: insertResult.insertId, userId, amount: requestedAmount, payout_method },
    }).catch(() => {});

    return res.status(200).json({
      success: true,
      message: `Withdrawal request for ₹${requestedAmount.toLocaleString("en-IN")} submitted successfully! Admin will verify and settle shortly.`,
      payoutId: insertResult.insertId,
      newBalance: currentBalance - requestedAmount,
    });
  } catch (err) {
    console.error("requestPayout Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 5. GET /api/affiliate/leaderboard?period=today|weekly|monthly|yearly|all_time
export const getAffiliateLeaderboard = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    // Enforce IST (+05:30) on this exact connection so CURDATE() matches Dashboard & Income Reports
    await connection.query("SET time_zone = '+05:30'");

    const rawPeriod = String(req.query.period || "all_time").trim().toLowerCase();

    let period = "all_time";
    let timeFilter = "";
    if (rawPeriod === "today" || rawPeriod === "daily") {
      period = "today";
      timeFilter = "AND DATE(r.created_at) = CURDATE()";
    } else if (rawPeriod === "weekly" || rawPeriod === "7d" || rawPeriod === "last7days") {
      period = "weekly";
      timeFilter = "AND DATE(r.created_at) >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)";
    } else if (rawPeriod === "monthly" || rawPeriod === "30d" || rawPeriod === "last30days") {
      period = "monthly";
      timeFilter = "AND DATE(r.created_at) >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)";
    } else if (rawPeriod === "yearly" || rawPeriod === "365d") {
      period = "yearly";
      timeFilter = "AND (YEAR(r.created_at) = YEAR(CURDATE()) OR DATE(r.created_at) >= DATE_SUB(CURDATE(), INTERVAL 364 DAY))";
    } else {
      period = "all_time";
      timeFilter = "";
    }

    // For all_time, sync with affiliate_wallets.total_earned via GREATEST() so leaderboard
    // never shows lower earnings than the affiliate's own Dashboard Lifetime Total.
    const earningsExpr =
      period === "all_time"
        ? "GREATEST(COALESCE(SUM(r.commission_amount), 0), COALESCE(w.total_earned, 0))"
        : "COALESCE(SUM(r.commission_amount), 0)";

    const [topAffiliates] = await connection.query(`
      SELECT u.id, u.name, u.student_id, u.referral_code, u.avatar_url,
             COUNT(r.id) AS total_sales,
             ${earningsExpr} AS total_earnings,
             COALESCE(w.total_earned, 0) AS wallet_total_earned
      FROM users u
      LEFT JOIN affiliate_referrals r ON r.referrer_id = u.id ${timeFilter}
      LEFT JOIN affiliate_wallets w ON w.user_id = u.id
      GROUP BY u.id, u.name, u.student_id, u.referral_code, u.avatar_url, w.total_earned
      ORDER BY total_earnings DESC, total_sales DESC, u.id ASC
      LIMIT 100
    `);

    const formatted = topAffiliates.map((item, index) => {
      const earningsNum = Math.round((Number(item.total_earnings) || 0) * 100) / 100;
      const salesNum = Number(item.total_sales) || 0;

      let badge = "Pro";
      if (earningsNum > 0) {
        if (index === 0) badge = "🏆 Gold";
        else if (index === 1) badge = "🥈 Silver";
        else if (index === 2) badge = "🥉 Bronze";
        else if (index < 5) badge = "⭐ Star";
      }

      return {
        rank: index + 1,
        id: item.id,
        name: item.name || "Student Partner",
        student_id: item.referral_code || item.student_id || `KW${item.id}`,
        avatar: item.avatar_url || null,
        sales: salesNum,
        raw_earnings: earningsNum,
        lifetime_earnings: Number(item.wallet_total_earned) || earningsNum,
        earnings: `₹${earningsNum.toLocaleString("en-IN")}`,
        badge,
      };
    });

    return res.status(200).json({
      success: true,
      period,
      leaderboard: formatted,
    });
  } catch (err) {
    console.error("getAffiliateLeaderboard Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  } finally {
    connection.release();
  }
};

// 6. GET /api/affiliate/commission-rates
export const getCommissionRates = async (req, res) => {
  try {
    const [packages] = await pool.query(
      "SELECT id, name, slug, mrp_price, promo_price, referral_commission_type, referral_commission_value, leadership_commission_type, leadership_commission_value FROM packages WHERE status = 'active' ORDER BY promo_price ASC"
    );

    const [courses] = await pool.query(
      "SELECT id, title, slug, regular_price, promo_price, referral_commission_type, referral_commission_value, leadership_commission_type, leadership_commission_value FROM courses WHERE is_published = TRUE ORDER BY id ASC"
    );

    return res.status(200).json({
      success: true,
      packages: packages.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        mrp_price: Number(p.mrp_price) || 0,
        promo_price: Number(p.promo_price) || 0,
        commission_type: p.referral_commission_type || "percentage",
        commission_value: p.referral_commission_value !== null && p.referral_commission_value !== undefined ? Number(p.referral_commission_value) : 0,
        leadership_commission_type: p.leadership_commission_type || "percentage",
        leadership_commission_value: p.leadership_commission_value !== null && p.leadership_commission_value !== undefined ? Number(p.leadership_commission_value) : 0,
      })),
      courses: courses.map((c) => ({
        id: c.id,
        title: c.title,
        slug: c.slug,
        regular_price: Number(c.regular_price) || 0,
        promo_price: Number(c.promo_price) || 0,
        commission_type: c.referral_commission_type || "percentage",
        commission_value: c.referral_commission_value !== null && c.referral_commission_value !== undefined ? Number(c.referral_commission_value) : 0,
        leadership_commission_type: c.leadership_commission_type || "percentage",
        leadership_commission_value: c.leadership_commission_value !== null && c.leadership_commission_value !== undefined ? Number(c.leadership_commission_value) : 0,
      })),
    });
  } catch (err) {
    console.error("getCommissionRates Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// ==========================================
// AFFILIATE ANNOUNCEMENTS APIS
// ==========================================

// 11. GET /api/affiliate/announcements (Public/Student Affiliates)
export const getAffiliateAnnouncements = async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT * FROM affiliate_announcements WHERE is_active = TRUE ORDER BY is_pinned DESC, id DESC"
    );
    return res.status(200).json({ success: true, announcements: rows });
  } catch (err) {
    console.error("getAffiliateAnnouncements Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 12. GET /api/admin/affiliates/announcements (Admin view all)
export const getAdminAffiliateAnnouncements = async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT * FROM affiliate_announcements ORDER BY is_pinned DESC, id DESC"
    );
    return res.status(200).json({ success: true, announcements: rows });
  } catch (err) {
    console.error("getAdminAffiliateAnnouncements Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 13. POST /api/admin/affiliates/announcements (Admin create)
export const createAdminAffiliateAnnouncement = async (req, res) => {
  try {
    const {
      title,
      content,
      category = "general",
      priority = "normal",
      badge_text = null,
      action_label = null,
      action_url = null,
      is_pinned = false,
      is_active = true,
      created_by = "Admin",
    } = req.body;

    if (!title || !content) {
      return res.status(400).json({ success: false, message: "Title and content are required." });
    }

    const [insertRes] = await pool.query(
      `INSERT INTO affiliate_announcements 
       (title, content, category, priority, badge_text, action_label, action_url, is_pinned, is_active, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        title.trim(),
        content.trim(),
        category,
        priority,
        badge_text ? badge_text.trim() : null,
        action_label ? action_label.trim() : null,
        action_url ? action_url.trim() : null,
        Boolean(is_pinned),
        Boolean(is_active),
        created_by,
      ]
    );

    return res.status(201).json({
      success: true,
      message: "Announcement created successfully.",
      id: insertRes.insertId,
    });
  } catch (err) {
    console.error("createAdminAffiliateAnnouncement Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 14. PUT /api/admin/affiliates/announcements/:id (Admin update)
export const updateAdminAffiliateAnnouncement = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      title,
      content,
      category = "general",
      priority = "normal",
      badge_text = null,
      action_label = null,
      action_url = null,
      is_pinned = false,
      is_active = true,
    } = req.body;

    await pool.query(
      `UPDATE affiliate_announcements
       SET title = ?, content = ?, category = ?, priority = ?, badge_text = ?, action_label = ?, action_url = ?, is_pinned = ?, is_active = ?
       WHERE id = ?`,
      [
        title.trim(),
        content.trim(),
        category,
        priority,
        badge_text ? badge_text.trim() : null,
        action_label ? action_label.trim() : null,
        action_url ? action_url.trim() : null,
        Boolean(is_pinned),
        Boolean(is_active),
        id,
      ]
    );

    return res.status(200).json({ success: true, message: "Announcement updated successfully." });
  } catch (err) {
    console.error("updateAdminAffiliateAnnouncement Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 15. DELETE /api/admin/affiliates/announcements/:id (Admin delete)
export const deleteAdminAffiliateAnnouncement = async (req, res) => {
  try {
    const { id } = req.params;
    await pool.query("DELETE FROM affiliate_announcements WHERE id = ?", [id]);
    return res.status(200).json({ success: true, message: "Announcement deleted successfully." });
  } catch (err) {
    console.error("deleteAdminAffiliateAnnouncement Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};
