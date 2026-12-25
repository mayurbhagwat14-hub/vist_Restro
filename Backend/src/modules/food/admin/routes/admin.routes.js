import express from 'express';
import { upload } from '../../../../middleware/upload.js';
import { AuthError } from '../../../../core/auth/errors.js';
import * as adminController from '../controllers/admin.controller.js';
import * as businessSettingsController from '../controllers/businessSettings.controller.js';
import * as coinSettingsController from '../controllers/coinSettings.controller.js';
import * as coinRedemptionController from '../controllers/coinRedemption.controller.js';
import * as feedbackExperienceController from '../controllers/feedbackExperience.controller.js';
import * as notificationBroadcastController from '../controllers/notificationBroadcast.controller.js';
import * as adminNotificationController from '../controllers/adminNotification.controller.js';
import * as orderController from '../../orders/controllers/order.controller.js';
import { getAdminPageController, upsertAdminPageController } from '../controllers/pageContent.controller.js';
import * as adminWalletController from '../controllers/adminWallet.controller.js';
import * as deliveryAreaController from '../controllers/deliveryArea.controller.js';
import { FoodAdmin } from '../../../../core/admin/admin.model.js';
import { requireAdminPermission, requireAnyAdminPermission, resolveActionByMethod } from '../../../../core/roles/adminPermission.middleware.js';
import * as adminPromotionsController from '../controllers/adminPromotions.controller.js';
import * as adminGroceryController from '../controllers/adminGrocery.controller.js';
import * as adminGlobalOrdersController from '../controllers/adminGlobalOrders.controller.js';

const router = express.Router();

// ----- Public Business Settings (No Admin Required) -----
router.get('/business-settings/public', businessSettingsController.getBusinessSettings);
router.get('/power-scanning/public', businessSettingsController.getPowerScanningSettings);
router.get('/fee-settings/public', adminController.getFeeSettings);
router.get('/feature-settings/public', adminController.getFeatureSettings);
router.get('/complete-your-meal/public', adminController.getCompleteYourMealSettings);

const requireAdmin = (req, _res, next) => {
    const user = req.user;
    if (!user || user.role !== 'ADMIN') {
        return next(new AuthError('Admin access required'));
    }
    return next();
};

router.use(requireAdmin);
router.use(async (req, _res, next) => {
    try {
        const admin = await FoodAdmin.findById(req.user?.userId)
            .select('adminType permissions isActive isDeleted')
            .lean();
        if (!admin || admin.isDeleted || admin.isActive === false) {
            return next(new AuthError('Admin account is inactive'));
        }
        req.adminAccess = admin;
        return next();
    } catch (error) {
        return next(error);
    }
});

// First path segment -> permission section. Anything missing here is super-admin only.
const SECTION_BY_RESOURCE = {
    'sidebar-badges': 'dashboard',
    'dashboard-stats': 'dashboard',
    categories: 'food_management',
    foods: 'food_management',
    'complete-your-meal': 'food_management',
    restaurants: 'restaurant_management',
    'restaurant-commissions': 'restaurant_management',
    'restaurant-settings': 'restaurant_management',
    'restaurant-subscription-settings': 'restaurant_management',
    'restaurant-subscriptions': 'restaurant_management',
    zones: 'zone_management',
    'delivery-areas': 'zone_management',
    orders: 'order_management',
    offers: 'promotions_management',
    campaigns: 'promotions_management',
    cashbacks: 'promotions_management',
    advertisements: 'promotions_management',
    'referral-settings': 'referral_rewards',
    customers: 'customer_management',
    'support-tickets': 'customer_management',
    wallet: 'customer_management',
    delivery: 'delivery_management',
    'delivery-cash-limit': 'delivery_management',
    'delivery-emergency-help': 'delivery_management',
    'delivery-partners': 'delivery_management',
    'contact-messages': 'support_management',
    'safety-emergency-reports': 'support_management',
    reports: 'report_management',
    'feedback-experiences': 'report_management',
    'pages-social-media': 'pages_social_media',
    grocery: 'grocery_management',
    'fee-settings': 'system_settings',
    'feature-settings': 'system_settings',
    'business-settings': 'system_settings',
    'power-scanning': 'system_settings',
    notifications: 'system_settings',
    'coin-settings': 'system_settings',
    'coin-requests': 'system_settings',
};

// Lists that other sections' pages need for dropdowns and filters.
const SHARED_READS = {
    '/restaurants': ['restaurant_management', 'food_management', 'promotions_management', 'report_management', 'banner_management', 'point_of_sale'],
    '/categories': ['food_management', 'promotions_management'],
};

// These have their own permission rules on the route itself.
const ROUTE_GUARDED = [
    ['GET', /^\/customers$/],
    ['GET', /^\/zones(\/[^/]+)?$/],
    ['GET', /^\/orders$/],
    ['GET', /^\/sidebar-badges$/],
    ['GET', /^\/notifications\/history$/],
    ['PATCH', /^\/notifications\/(read-all|[^/]+\/read)$/],
    ['GET', /^\/global-orders$/],
    ['GET', /^\/global-service-setting$/],
    ['PATCH', /^\/global-service-setting$/],
    // Same data is already served publicly; the sidebar needs it for every admin.
    ['GET', /^\/(feature|business)-settings$/],
];

router.use((req, res, next) => {
    // Express matches routes case-insensitively, so compare in lower case.
    const path = req.path.toLowerCase().replace(/\/+$/, '');
    const method = req.method === 'HEAD' ? 'GET' : req.method;

    if (ROUTE_GUARDED.some(([m, pattern]) => m === method && pattern.test(path))) return next();
    if (method === 'GET' && SHARED_READS[path]) {
        return requireAnyAdminPermission(SHARED_READS[path].map((section) => ({ section, action: 'view' })))(req, res, next);
    }

    const resource = path.split('/')[1] || '';
    const section = path.startsWith('/wallet/withdraw-methods')
        ? 'transaction_management'
        : Object.hasOwn(SECTION_BY_RESOURCE, resource) ? SECTION_BY_RESOURCE[resource] : 'super_admin_only';

    let action = resolveActionByMethod(method);
    // POST on an existing order (refund, assign) or bulk approval changes a record, it does not create one.
    if (method === 'POST' && (resource === 'orders' || path === '/foods/bulk-approve')) action = 'edit';
    return requireAdminPermission(section, action)(req, res, next);
});

router.post('/sub-admins', requireAdminPermission('sub_admin_management', 'create'), adminController.createSubAdmin);
router.get('/sub-admins', adminController.listSubAdmins);
router.get('/sub-admins/permission-catalog', adminController.getAdminPermissionCatalog);
router.get('/sub-admins/:id', adminController.getSubAdminDetails);
router.patch('/sub-admins/:id', requireAdminPermission('sub_admin_management', 'edit'), adminController.updateSubAdminProfile);
router.patch('/sub-admins/:id/permissions', requireAdminPermission('sub_admin_management', 'edit'), adminController.updateSubAdminPermissions);
router.patch('/sub-admins/:id/status', requireAdminPermission('sub_admin_management', 'edit'), adminController.updateSubAdminStatus);
router.patch('/sub-admins/:id/password', requireAdminPermission('sub_admin_management', 'edit'), adminController.resetSubAdminPassword);
router.delete('/sub-admins/:id', requireAdminPermission('sub_admin_management', 'delete'), adminController.deleteSubAdmin);

// ----- Admin Real-time Notifications -----
// Sub-admins with order access see order notifications only (scoped in the controller).
const requireOrderView = requireAdminPermission('order_management', 'view');
router.get('/notifications/history', requireOrderView, adminNotificationController.getAdminNotificationsController);
router.patch('/notifications/read-all', requireOrderView, adminNotificationController.markAllNotificationsAsReadController);
router.patch('/notifications/:id/read', requireOrderView, adminNotificationController.markNotificationAsReadController);
router.delete('/notifications/clear-all', adminNotificationController.clearAllNotificationsController);

// ----- Broadcast Notifications -----
router.post('/notifications/broadcast', notificationBroadcastController.createBroadcastNotificationController);
router.get('/notifications/broadcast', notificationBroadcastController.getBroadcastNotificationsController);
router.get('/notifications/broadcast/occasion-recipients', notificationBroadcastController.getOccasionRecipientsController);
router.delete('/notifications/broadcast/:id', notificationBroadcastController.deleteBroadcastNotificationController);

// ----- Customers -----
router.get(
    '/customers',
    requireAnyAdminPermission([
        { section: 'customer_management', action: 'view' },
        { section: 'report_management', action: 'view' },
    ]),
    adminController.getCustomers
);
router.get('/customers/:id', adminController.getCustomerById);
router.patch('/customers/:id/status', adminController.updateCustomerStatus);

// ----- Safety / Emergency Reports -----
router.get('/safety-emergency-reports', adminController.getSafetyEmergencyReports);
router.put('/safety-emergency-reports/:id/status', adminController.updateSafetyEmergencyStatus);
router.put('/safety-emergency-reports/:id/priority', adminController.updateSafetyEmergencyPriority);
router.delete('/safety-emergency-reports/:id', adminController.deleteSafetyEmergencyReport);

// ----- Support Tickets (users) -----
router.get('/support-tickets', adminController.getSupportTicketsController);
router.patch('/support-tickets/:id', adminController.updateSupportTicketController);
router.delete('/support-tickets/:id', adminController.deleteSupportTicketController);
router.get('/global-search', adminController.globalSearch);

router.get('/dashboard-stats', adminController.getDashboardStats);
router.get('/reports/transactions', adminController.getTransactionReport);
router.get('/reports/restaurants', adminController.getRestaurantReport);
router.get('/reports/tax', adminController.getTaxReport);
router.get('/reports/tax/:id', adminController.getTaxReportDetail);
router.get('/feature-settings', adminController.getFeatureSettings);
router.patch('/feature-settings/:key', adminController.updateFeatureSetting);
router.get('/complete-your-meal', adminController.getCompleteYourMealSettings);
router.put('/complete-your-meal', adminController.updateCompleteYourMealSettings);

// ==========================
// GROCERY MANAGEMENT
// ==========================
router.get('/grocery/categories', adminGroceryController.getGroceryCategories);
router.post('/grocery/categories', adminGroceryController.createGroceryCategory);
router.put('/grocery/categories/:id', adminGroceryController.updateGroceryCategory);
router.delete('/grocery/categories/:id', adminGroceryController.deleteGroceryCategory);

router.get('/grocery/products', adminGroceryController.getGroceryProducts);
router.post('/grocery/products', adminGroceryController.createGroceryProduct);
router.delete('/grocery/products/bulk', adminGroceryController.bulkDeleteGroceryProducts);
router.put('/grocery/products/:id', adminGroceryController.updateGroceryProduct);
router.delete('/grocery/products/:id', adminGroceryController.deleteGroceryProduct);

router.get('/grocery/orders', adminGroceryController.getGroceryOrders);
router.post('/grocery/seed', adminGroceryController.seedGroceryData);

// ==========================
// PROMOTIONS & CAMPAIGNS
// ==========================
// Campaigns
router.post('/campaigns', adminPromotionsController.createCampaign);
router.get('/campaigns', adminPromotionsController.getCampaigns);
router.put('/campaigns/:id', adminPromotionsController.updateCampaign);
router.delete('/campaigns/:id', adminPromotionsController.deleteCampaign);
router.patch('/campaigns/:id/status', adminPromotionsController.toggleCampaignStatus);

// Cashback
router.post('/cashbacks', adminPromotionsController.createCashback);
router.get('/cashbacks', adminPromotionsController.getCashbacks);
router.put('/cashbacks/:id', adminPromotionsController.updateCashback);
router.delete('/cashbacks/:id', adminPromotionsController.deleteCashback);
router.patch('/cashbacks/:id/status', adminPromotionsController.toggleCashbackStatus);

// Advertisements
router.post('/advertisements', adminPromotionsController.createAdvertisement);
router.get('/advertisements', adminPromotionsController.getAdvertisements);
router.put('/advertisements/:id', adminPromotionsController.updateAdvertisement);
router.delete('/advertisements/:id', adminPromotionsController.deleteAdvertisement);
router.patch('/advertisements/:id/status', adminPromotionsController.updateAdvertisementStatus);

// ----- Categories -----
router.get('/categories', adminController.getCategories);
router.post('/categories', adminController.createCategory);
router.patch('/categories/:id', adminController.updateCategory);
router.delete('/categories/:id', adminController.deleteCategory);
router.patch('/categories/:id/toggle', adminController.toggleCategoryStatus);
router.patch('/categories/:id/approve', adminController.approveCategory);
router.patch('/categories/:id/reject', adminController.rejectCategory);
router.patch('/categories/:id/make-global', adminController.makeCategoryGlobal);

// ----- Foods -----
router.get('/foods', adminController.getFoods);
router.post('/foods', adminController.createFood);
router.delete('/foods/bulk', adminController.bulkDeleteFoods);
router.patch('/foods/:id', adminController.updateFood);
router.delete('/foods/:id', adminController.deleteFood);
router.post('/foods/bulk-approve', adminController.bulkApproveFoodItems);

// ----- Offers & Coupons -----
router.get('/offers', adminController.getAllOffers);
router.post('/offers', adminController.createAdminOffer);
router.patch('/offers/:id/cart-visibility', adminController.updateAdminOfferCartVisibility);
router.delete('/offers/:id', adminController.deleteAdminOffer);

// ----- Feedback Experience (Admin) -----
router.get('/feedback-experiences', feedbackExperienceController.getFeedbackExperiences);
router.get('/contact-messages', feedbackExperienceController.getFeedbackExperiences);
router.delete('/feedback-experiences/:id', feedbackExperienceController.deleteFeedbackExperience);

// ----- Fee Settings -----
router.get('/fee-settings', adminController.getFeeSettings);
router.put('/fee-settings', adminController.createOrUpdateFeeSettings);

// ----- Referral Settings -----
router.get('/referral-settings', adminController.getReferralSettings);
router.put('/referral-settings', adminController.createOrUpdateReferralSettings);

// ----- Business Settings -----
router.get('/business-settings/public', businessSettingsController.getBusinessSettings); // Public endpoint
router.get('/business-settings', businessSettingsController.getBusinessSettings);
router.patch('/business-settings', upload.fields([
    { name: 'logo', maxCount: 1 },
    { name: 'favicon', maxCount: 1 }
]), businessSettingsController.updateBusinessSettings);
router.get('/power-scanning', businessSettingsController.getPowerScanningSettings);
router.patch('/power-scanning', businessSettingsController.updatePowerScanningSettings);

// ----- Coin Settings -----
router.get('/coin-settings', coinSettingsController.getCoinSettings);
router.patch('/coin-settings', coinSettingsController.updateCoinSettings);
router.get('/coin-requests', coinRedemptionController.getCoinRequests);
router.patch('/coin-requests/:id/verify', coinRedemptionController.verifyCoinRequest);

// ----- Global Service Setting -----
router.get(
    '/global-service-setting',
    requireAnyAdminPermission([
        { section: 'system_settings', action: 'view' },
        { section: 'zone_management', action: 'view' }
    ]),
    businessSettingsController.getGlobalServiceSetting
);
router.patch(
    '/global-service-setting',
    requireAnyAdminPermission([
        { section: 'system_settings', action: 'edit' },
        { section: 'zone_management', action: 'edit' }
    ]),
    businessSettingsController.updateGlobalServiceSetting
);

// ----- Zones -----
router.get(
    '/zones',
    requireAnyAdminPermission([
        { section: 'dashboard', action: 'view' },
        { section: 'zone_management', action: 'view' },
        { section: 'restaurant_management', action: 'view' },
        { section: 'point_of_sale', action: 'view' },
        { section: 'food_management', action: 'view' },
        { section: 'delivery_management', action: 'view' },
        { section: 'report_management', action: 'view' },
    ]),
    adminController.getZones
);
router.get(
    '/zones/:id',
    requireAnyAdminPermission([
        { section: 'dashboard', action: 'view' },
        { section: 'zone_management', action: 'view' },
        { section: 'restaurant_management', action: 'view' },
        { section: 'point_of_sale', action: 'view' },
        { section: 'food_management', action: 'view' },
        { section: 'delivery_management', action: 'view' },
        { section: 'report_management', action: 'view' },
    ]),
    adminController.getZoneById
);
router.post('/zones', adminController.createZone);
router.patch('/zones/:id', adminController.updateZone);
router.delete('/zones/:id', adminController.deleteZone);

// ----- Delivery Zones (polygons where delivery is available; separate from app zones) -----
router.get('/delivery-areas', deliveryAreaController.listDeliveryAreas);
router.get('/delivery-areas/:id', deliveryAreaController.getDeliveryArea);
router.post('/delivery-areas', deliveryAreaController.createDeliveryArea);
router.patch('/delivery-areas/:id', deliveryAreaController.updateDeliveryArea);
router.delete('/delivery-areas/:id', deliveryAreaController.deleteDeliveryArea);

// ----- Global Orders -----
router.get(
    '/global-orders',
    requireAnyAdminPermission([
        { section: 'order_management', action: 'view' },
        { section: 'dashboard', action: 'view' },
    ]),
    adminGlobalOrdersController.getGlobalOrders
);

// ----- Orders -----
router.get(
    '/orders',
    requireAnyAdminPermission([
        { section: 'order_management', action: 'view' },
        { section: 'report_management', action: 'view' },
    ]),
    orderController.listOrdersAdminController
);
router.get('/orders/:orderId', orderController.getOrderByIdAdminController);
router.patch('/orders/:orderId/accept', orderController.acceptOrderAdminController);
router.patch('/orders/:orderId/reject', orderController.rejectOrderAdminController);
router.put('/orders/:orderId/status', orderController.updateOrderStatusAdminController);
router.post('/orders/:orderId/refund', orderController.processRefundAdminController);
router.delete('/orders/:orderId', orderController.deleteOrderAdminController);

// ----- Delivery partner assignment (admin manual assign) -----
router.patch('/orders/:orderId/assign-delivery', orderController.assignDeliveryPartnerController);
router.post('/orders/:orderId/assign-delivery', orderController.assignDeliveryPartnerController);
router.get('/orders/:orderId/delivery-partners', orderController.getDeliveryPartnersWorkloadController);
router.get('/delivery-partners/workload', orderController.getDeliveryPartnersWorkloadController);

// ----- Delivery Cash Limit -----
router.get('/delivery-cash-limit', adminController.getDeliveryCashLimit);
router.patch('/delivery-cash-limit', adminController.updateDeliveryCashLimit);

// ----- Delivery Emergency Help -----
router.get('/delivery-emergency-help', adminController.getEmergencyHelp);
router.put('/delivery-emergency-help', adminController.createOrUpdateEmergencyHelp);

// ----- Delivery partners: withdrawals, cash settlements, earnings, bonus -----
router.get('/delivery/withdrawals', adminController.getDeliveryWithdrawals);
router.patch('/delivery/withdrawals/:id', adminController.updateDeliveryWithdrawalStatus);
router.get('/delivery/cash-limit-settlements', adminController.getCashLimitSettlements);
router.get('/delivery/cash-confirmations', adminController.getCashConfirmations);
router.patch('/delivery/cash-limit-settlements/:id', adminController.updateCashLimitSettlement);
router.get('/delivery/join-requests', adminController.getDeliveryJoinRequests);
router.get('/delivery/wallets', adminController.getDeliveryWallets);
router.patch('/delivery/wallets', adminController.updateDeliveryBoyWallet);
router.get('/delivery/bonus-transactions', adminController.getDeliveryPartnerBonusTransactions);
router.get('/delivery/earnings', adminController.getDeliveryEarnings);
router.post('/delivery/bonus', adminController.addDeliveryPartnerBonus);
router.get('/delivery/commission-rules', adminController.getDeliveryCommissionRules);
router.post('/delivery/commission-rules', adminController.createDeliveryCommissionRule);
router.patch('/delivery/commission-rules/:id', adminController.updateDeliveryCommissionRule);
router.delete('/delivery/commission-rules/:id', adminController.deleteDeliveryCommissionRule);
router.patch('/delivery/commission-rules/:id/status', adminController.toggleDeliveryCommissionRuleStatus);
router.get('/delivery/reviews', adminController.getDeliverymanReviews);
router.get('/delivery/earning-addons', adminController.getEarningAddons);
router.post('/delivery/earning-addons', adminController.createEarningAddon);
router.patch('/delivery/earning-addons/:id', adminController.updateEarningAddon);
router.delete('/delivery/earning-addons/:id', adminController.deleteEarningAddon);
router.patch('/delivery/earning-addons/:id/status', adminController.toggleEarningAddonStatus);
router.get('/delivery/earning-addon-history', adminController.getEarningAddonHistory);
router.post('/delivery/earning-addon-history/:id/credit', adminController.creditEarningToWallet);
router.post('/delivery/earning-addon-history/:id/cancel', adminController.cancelEarningAddonHistory);
router.post('/delivery/earning-addon-completions/check', adminController.checkEarningAddonCompletions);
router.get('/delivery/support-tickets/stats', adminController.getSupportTicketStats);
router.get('/delivery/support-tickets', adminController.getSupportTickets);
router.patch('/delivery/support-tickets/:id', adminController.updateSupportTicket);
router.get('/delivery/partners', adminController.getDeliveryPartners);
// NOTE: '/delivery/:id' routes must stay after all static '/delivery/*' routes.
router.get('/delivery/:id', adminController.getDeliveryPartnerById);
router.patch('/delivery/:id/zone', adminController.updateDeliveryPartnerZone);
router.patch('/delivery/:id/approve', adminController.approveDeliveryPartner);
router.patch('/delivery/:id/reject', adminController.rejectDeliveryPartner);
router.delete('/delivery/:id', adminController.deleteDeliveryPartner);

// ----- CMS Pages (About + legal) -----
router.get('/pages-social-media/:key', getAdminPageController);
router.put('/pages-social-media/:key', upsertAdminPageController);

// ----- Wallet & Transactions -----
router.post('/wallet/add-fund', adminWalletController.addFundToCustomer);
router.get('/wallet/bonuses', adminWalletController.getWalletBonuses);
router.post('/wallet/bonuses', adminWalletController.createWalletBonus);
router.patch('/wallet/bonuses/:id', adminWalletController.updateWalletBonus);
router.delete('/wallet/bonuses/:id', adminWalletController.deleteWalletBonus);
router.patch('/wallet/bonuses/:id/status', adminWalletController.toggleWalletBonusStatus);
router.get('/wallet/withdraw-methods', adminWalletController.getWithdrawMethods);
router.post('/wallet/withdraw-methods', adminWalletController.createWithdrawMethod);
router.patch('/wallet/withdraw-methods/:id', adminWalletController.updateWithdrawMethod);
router.delete('/wallet/withdraw-methods/:id', adminWalletController.deleteWithdrawMethod);
router.patch('/wallet/withdraw-methods/:id/status', adminWalletController.toggleWithdrawMethodStatus);

// ----- Restaurant Management (Admin) -----
router.get('/restaurants/pending', adminController.getPendingRestaurants);
router.get('/restaurants/unregistered', adminController.getUnregisteredRestaurants);
router.delete('/restaurants/unregistered/:id', adminController.deleteUnregisteredRestaurant);
router.get('/restaurants/complaints', adminController.getRestaurantComplaints);
router.patch('/restaurants/complaints/:id', adminController.updateRestaurantComplaint);
router.patch('/restaurants/:id/approve', adminController.approveRestaurant);
router.patch('/restaurants/:id/reject', adminController.rejectRestaurant);
router.get('/restaurant-subscription-settings', adminController.getRestaurantSubscriptionSettings);
router.patch('/restaurant-subscription-settings', adminController.updateRestaurantSubscriptionSettings);
router.get('/restaurant-subscriptions/history', adminController.getRestaurantSubscriptionHistory);
router.post('/restaurants', adminController.createRestaurant);
router.get('/restaurants', adminController.getRestaurants);
router.get('/restaurants/reviews', adminController.getRestaurantReviews);
router.get('/restaurants/:id', adminController.getRestaurantById);
router.patch('/restaurants/:id', adminController.updateRestaurantById);
router.patch('/restaurants/:id/location', adminController.updateRestaurantLocation);
router.delete('/restaurants/:id', adminController.deleteRestaurant);

// ----- Restaurant Commissions -----
router.get('/restaurant-commissions', adminController.getRestaurantCommissions);
router.get('/restaurant-commissions/bootstrap', adminController.getRestaurantCommissionBootstrap);
router.get('/restaurant-commissions/:id', adminController.getRestaurantCommissionById);
router.post('/restaurant-commissions', adminController.createRestaurantCommission);
router.patch('/restaurant-commissions/:id', adminController.updateRestaurantCommission);
router.delete('/restaurant-commissions/:id', adminController.deleteRestaurantCommission);
router.patch('/restaurant-commissions/:id/status', adminController.toggleRestaurantCommissionStatus);
router.patch('/restaurant-commissions/:id/toggle', adminController.toggleRestaurantCommissionStatus);

router.get('/sidebar-badges', requireOrderView, adminController.getSidebarBadges);

export default router;
