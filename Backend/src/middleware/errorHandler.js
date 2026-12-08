import { config } from '../config/env.js';
import { logger } from '../utils/logger.js';

const errorHandler = (err, req, res, next) => {
    const statusCode = err.statusCode || 500;
    const message = err.message || 'Server Error';
    const requestId = req.requestId || '-';

    logger.error(
        `[${requestId}] ${req.method} ${req.originalUrl} ${statusCode} - ${err.name || 'Error'} - ${message}`
    );
    if (config.nodeEnv === 'development' && err.stack) {
        logger.error(`[${requestId}] ${err.stack}`);
    }

    res.status(statusCode).json({
        success: false,
        error: message,
        // Optional machine-readable info (e.g. code: 'OUT_OF_DELIVERY_RADIUS') for clients.
        ...(err.code && typeof err.code === 'string' ? { code: err.code } : {}),
        ...(err.details && typeof err.details === 'object' ? { details: err.details } : {})
    });
};

export default errorHandler;
