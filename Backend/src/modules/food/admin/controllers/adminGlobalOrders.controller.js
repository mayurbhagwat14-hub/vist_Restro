import { FoodOrder } from '../../orders/models/order.model.js';

const PENDING_ORDER_STATUSES = ['created', 'confirmed', 'preparing', 'ready_for_pickup', 'picked_up'];

export async function getGlobalOrders(req, res, next) {
    try {
        const { status } = req.query;

        const validPaymentCondition = {
            $or: [
                { 'payment.method': 'cash' },
                { 'payment.status': { $in: ['paid', 'authorized', 'refunded'] } }
            ]
        };

        let foodFilter = { ...validPaymentCondition };

        if (status === 'pending') {
            foodFilter.orderStatus = { $in: PENDING_ORDER_STATUSES };
        } else if (status === 'completed') {
            foodFilter.orderStatus = 'delivered';
        }

        const foodOrders = await FoodOrder.find(foodFilter)
            .select('_id order_id orderId orderStatus customerName customerPhone pricing.total createdAt dispatch')
            .populate('userId', 'name phone email')
            .populate('dispatch.deliveryPartnerId', 'name phone')
            .sort({ createdAt: -1 })
            .lean();

        const allOrders = foodOrders.map(order => ({
            ...order,
            category: 'Food',
            detailsPath: `/admin/food/orders/all?orderId=${order._id}` 
        }));

        res.status(200).json({
            success: true,
            data: allOrders
        });
    } catch (error) {
        next(error);
    }
}
