import { sendError } from '../../utils/response.js';
import { FoodAdmin } from '../admin/admin.model.js';
import { SUB_ADMIN_SECTIONS } from '../../constants/permissions.js';

// Sub-admins also carry role ADMIN, so only adminType may decide this.
export const isSuperAdmin = (admin) => !admin?.adminType || admin.adminType === 'super_admin';

export const resolveActionByMethod = (method = '') => {
    const normalized = String(method).toUpperCase();
    if (normalized === 'POST') return 'create';
    if (normalized === 'DELETE') return 'delete';
    if (normalized === 'PATCH' || normalized === 'PUT') return 'edit';
    return 'view';
};

const hasAction = (permissions, section, action) => {
    if (!SUB_ADMIN_SECTIONS.includes(section)) return false;
    const actions = Array.isArray(permissions?.[section]) ? permissions[section] : [];
    return actions.includes(action);
};

const hydrateAdmin = async (req) => {
    if (req.adminAccess) return req.adminAccess;
    const admin = await FoodAdmin.findById(req.user?.userId)
        .select('adminType permissions isActive isDeleted')
        .lean();
    req.adminAccess = admin;
    return admin;
};

export const requireAdminPermission = (section, action = 'view') => async (req, res, next) => {
    try {
        if (!req.user?.userId || req.user?.role !== 'ADMIN') {
            return sendError(res, 401, 'Not authenticated');
        }

        const admin = await hydrateAdmin(req);
        if (!admin || admin.isDeleted || admin.isActive === false) {
            return sendError(res, 403, 'Admin account is inactive');
        }

        if (isSuperAdmin(admin)) {
            return next();
        }

        if (!hasAction(admin.permissions, section, action)) {
            return sendError(res, 403, 'Forbidden: insufficient permissions');
        }

        return next();
    } catch (_error) {
        return sendError(res, 500, 'Permission check failed');
    }
};

/** Guards a whole router: GET needs view, POST create, PUT/PATCH edit, DELETE delete. */
export const requireSectionByMethod = (section) => (req, res, next) =>
    requireAdminPermission(section, resolveActionByMethod(req.method))(req, res, next);

/** Blocks every sub-admin, whatever their permissions. */
export const requireSuperAdmin = requireAdminPermission('super_admin_only');

export const requireAnyAdminPermission = (rules = []) => async (req, res, next) => {
    try {
        if (!req.user?.userId || req.user?.role !== 'ADMIN') {
            return sendError(res, 401, 'Not authenticated');
        }

        const admin = await hydrateAdmin(req);
        if (!admin || admin.isDeleted || admin.isActive === false) {
            return sendError(res, 403, 'Admin account is inactive');
        }

        if (isSuperAdmin(admin)) {
            return next();
        }

        const allowed = Array.isArray(rules) && rules.some((rule) => {
            const section = rule?.section;
            const action = rule?.action || 'view';
            if (!section) return false;
            return hasAction(admin.permissions, section, action);
        });

        if (!allowed) {
            return sendError(res, 403, 'Forbidden: insufficient permissions');
        }

        return next();
    } catch (_error) {
        return sendError(res, 500, 'Permission check failed');
    }
};
